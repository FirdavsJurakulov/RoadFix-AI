"""Prepare a blocked, deterministic subset of the annotated RDD2022 release."""
import csv
import hashlib
import json
import random
import zipfile
from collections import Counter
from pathlib import Path
from xml.etree import ElementTree

import yaml

ROOT = Path(__file__).resolve().parent
WORK = ROOT / "work"
CODES = ("D00", "D10", "D20", "D40")
SEED = 3210


def extract_boxes(xml):
    width, height = (int(xml.findtext(f"size/{dim}")) for dim in ("width", "height"))
    boxes = []
    for obj in xml.findall("object"):
        code = obj.findtext("name")
        if code not in CODES:
            continue
        box = obj.find("bndbox")
        x1, y1, x2, y2 = (float(box.findtext(k)) for k in ("xmin", "ymin", "xmax", "ymax"))
        x1, x2 = max(0, x1 - 1), min(width, x2)
        y1, y2 = max(0, y1 - 1), min(height, y2)
        if x2 > x1 and y2 > y1:
            boxes.append([CODES.index(code), (x1+x2)/(2*width), (y1+y2)/(2*height),
                          (x2-x1)/width, (y2-y1)/height])
    return boxes


def prepare():
    manifest = []
    seen = set()
    stats = {}
    for country in ("Czech", "India"):
        rng = random.Random(f"{SEED}-{country}")
        with zipfile.ZipFile(WORK / f"{country}.zip") as archive:
            images = {}
            for path in sorted(archive.namelist()):
                if "/train/annotations/" in path and path.lower().endswith(".xml"):
                    stem = Path(path).stem
                    images[stem] = extract_boxes(ElementTree.fromstring(archive.read(path)))
            group = {stem: int(stem.split("_")[-1]) // 50 for stem in images}
            blocks = sorted(set(group.values()))
            rng.shuffle(blocks)
            val_end = round(len(blocks)*0.15)
            test_end = val_end + round(len(blocks)*0.20)
            splits = {"val": blocks[:val_end], "test": blocks[val_end:test_end], "train": blocks[test_end:]}
            for split, groups in splits.items():
                pool = [stem for stem, g in group.items() if g in groups]
                rng.shuffle(pool)
                if split == "train":
                    positive = [stem for stem in pool if images[stem]]
                    negative = [stem for stem in pool if not images[stem]]
                    selected = positive[:400] + negative[:80]
                else:
                    selected = pool[:120 if split == "val" else 240]
                stats[f"{country}/{split}"] = {"candidate_images": len(pool), "images": 0, "boxes": Counter()}
                for stem in selected:
                    content = archive.read(f"{country}/train/images/{stem}.jpg")
                    digest = hashlib.sha256(content).hexdigest()
                    if digest in seen:
                        continue
                    seen.add(digest)
                    img = WORK / "dataset" / "images" / split / f"{stem}.jpg"
                    label = WORK / "dataset" / "labels" / split / f"{stem}.txt"
                    for file in (img, label):
                        file.parent.mkdir(parents=True, exist_ok=True)
                    img.write_bytes(content)
                    boxes = images[stem]
                    label.write_text("".join(f"{i} {x:.7f} {y:.7f} {w:.7f} {h:.7f}\n" for i,x,y,w,h in boxes))
                    stats[f"{country}/{split}"]["images"] += 1
                    stats[f"{country}/{split}"]["boxes"].update(CODES[box[0]] for box in boxes)
                    manifest.append((stem, split, group[stem], digest))
    with (ROOT / "manifest.csv").open("w", newline="", encoding="utf-8") as file:
        writer = csv.writer(file)
        writer.writerow(["source_image", "split", "country_numeric_id_block", "jpeg_sha256"])
        writer.writerows(manifest)
    config = {"path": str((WORK / "dataset").resolve()), "train": "images/train", "val": "images/val",
              "test": "images/test", "names": list(CODES)}
    (WORK / "dataset.yaml").write_text(yaml.safe_dump(config))
    (ROOT / "sample.json").write_text(json.dumps(stats, indent=2))
    print(json.dumps(stats, indent=2))


if __name__ == "__main__":
    prepare()
