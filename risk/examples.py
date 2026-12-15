"""Export identified real inner-London DfT links for the application."""
import json
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent
EXAMPLE_IDS = (6120, 6426, 6751, 7603, 16108, 16841, 17691, 17917, 18468, 26114)
if __name__ == "__main__":
    records = []
    cohort = pd.read_csv(ROOT / "cohort.csv.gz").set_index("count_point_id")
    for cp in EXAMPLE_IDS:
        row = cohort.loc[cp]
        cols = ["road", "authority", "lat", "lon", "aadf", "lengthKm", "category",
                "goodsShare", "busShare", "motorcycleShare", "cycleShare", "estimationMethod"]
        fields = row[cols].to_dict()
        records.append({"id": f"dft-{cp}", "name": f"{row.road} · {row.start} to {row.end}", **fields})
    (ROOT / "examples.json").write_text(json.dumps(records, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
