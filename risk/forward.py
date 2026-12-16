"""Evaluate frozen 2022–24 predictions on same-link final 2025 STATS19 outcomes."""
import json

import numpy as np
import pandas as pd

from prepare import RAW, ROOT, fetch_sources, prepare_year, read_links
from train import CATEGORIES, dump, metrics, raw_features, transform


def main():
    fetch_sources((2024, 2025))
    flow = pd.read_csv(RAW/"flow.zip", low_memory=False)
    outcomes, join_summary = prepare_year(flow,2025)
    hist = pd.read_csv(ROOT/"cohort.csv.gz").set_index("count_point_id")
    outcomes = outcomes.set_index("count_point_id")
    cp = hist.index.intersection(outcomes.index)
    links_2024 = read_links(2024).set_index("count_point_id").loc[cp]
    new = outcomes.loc[cp]
    coord = ["x1", "y1", "x2", "y2"]
    stable = (links_2024[coord].round().eq(new[coord].round()).all(axis=1)
              & hist.loc[cp].lengthKm.eq(new.link_length_km)
              & hist.loc[cp].road.eq(new.route) & hist.loc[cp].category.eq(new.road_category))
    prior = hist.loc[cp[stable]]
    new = outcomes.loc[prior.index]
    # Inputs and exposure forecast for the predictions are frozen before 2025.
    model = json.loads((ROOT/"model.json").read_text())
    ix = prior.category.map({c:i for i,c in enumerate(CATEGORIES)}).to_numpy()
    v = np.column_stack([transform(raw_features(prior), model["scale"]), np.array(model["embedding"])[ix]])
    for layer in model["layers"][:-1]:
        v = np.maximum(0, v @ np.array(layer["weight"]).T + layer["bias"])
    last = model["layers"][-1]
    rate = np.exp(np.clip((v @ np.array(last["weight"]).T + last["bias"]).ravel(), -8, 8))
    expected_exposure = (prior.aadf*prior.lengthKm*365/1e8).to_numpy()
    actual_exposure = (new.motorVkm/1e8).to_numpy()
    count = rate*expected_exposure
    y = new.ksi50.to_numpy()
    global_rate = hist.ksi.sum()/hist.exposure.sum()
    # One global-rate pseudo-year smooths the observed three-year history.
    prior_rate = ((prior.ksi + global_rate*prior.exposure/3)/(prior.exposure*4/3)).to_numpy()
    baseline = prior_rate*expected_exposure
    volume = prior.aadf.to_numpy()
    volume_counts = volume * hist.ksi.sum() / hist.aadf.sum() * 365 / 1096
    result = {"test_year":2025, "stable_links":len(prior),"observed":y.sum(),"predicted":count.sum(),
              "join":join_summary, "mlp":metrics(y,actual_exposure,count,rate,count),
              "historical_smoothed":metrics(y,actual_exposure,baseline,prior_rate,baseline),
              "volume":metrics(y,actual_exposure,volume_counts,volume,volume)}
    out = pd.DataFrame({"count_point_id":prior.index, "ksi":y, "exposure":actual_exposure,
                        "forecast_exposure":expected_exposure, "mlp_count":count, "history_count":baseline})
    out.to_csv(ROOT/"forward.csv.gz",index=False,float_format="%.9g",lineterminator="\n",
               compression={"method":"gzip","mtime":0})
    dump(ROOT/"forward.json",result)
    print((ROOT/"forward.json").read_text())


if __name__ == "__main__":
    main()
