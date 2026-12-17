"""Audit the exported ONNX detector and calibrate its deployment threshold on the validation partition."""
import json
from collections import Counter, defaultdict
from pathlib import Path

import cv2
import numpy as np
import onnxruntime as ort

from prepare import CODES, ROOT, WORK

SIZE = 320


def inputs(path):
    image = cv2.imread(str(path))
    h, w = image.shape[:2]
    gain = SIZE / max(h, w)
    rw, rh = max(1, round(w*gain)), max(1, round(h*gain))
    left, top = round((SIZE-rw)/2-.1), round((SIZE-rh)/2-.1)
    data = np.full((SIZE, SIZE, 3), 114, dtype=np.uint8)
    data[top:top+rh,left:left+rw] = cv2.resize(image, (rw, rh))[:,:,::-1]
    data = np.ascontiguousarray(data.transpose(2,0,1)[None], dtype=np.float32) / 255.
    return data, np.array([left,top,left,top]), np.array([rw,rh,rw,rh])


def predict(session, path, threshold):
    data, offset, scale = inputs(path)
    output, = session.run(None, {session.get_inputs()[0].name: data})
    assert output.shape[0] == 1 and output.shape[2] == 6
    boxes = []
    for *xyxy, score, cls in output[0]:
        if score >= threshold:
            bbox = np.clip((np.array(xyxy)-offset)/scale, 0, 1)
            boxes.append((int(cls), bbox, float(score)))
    kept = []
    for box in sorted(boxes, key=lambda row: -row[2]):
        if not any(box[0] == a[0] and intersection_over_union(box[1], a[1]) > .5 for a in kept):
            kept.append(box)
    return kept


def intersection_over_union(a, b):
    intersection = np.maximum(0., np.minimum(a[2:], b[2:]) - np.maximum(a[:2], b[:2])).prod()
    union = (a[2:]-a[:2]).prod() + (b[2:]-b[:2]).prod() - intersection
    return intersection/union if union else 0.


def load_predictions(session, split, min_score):
    observations = []
    for path in sorted((WORK / "dataset/images" / split).glob("*.jpg")):
        country = path.stem.split("_")[0]
        boxes = predict(session, path, min_score)
        label_file = WORK / "dataset/labels" / split / path.with_suffix(".txt").name
        targets = []
        for line in label_file.read_text().splitlines():
            cls, x, y, w, h = map(float, line.split())
            targets.append((int(cls), np.array([x-w/2, y-h/2, x+w/2, y+h/2])))
        observations.append((country, boxes, targets))
    return observations


def evaluate(observations, threshold):
    totals = defaultdict(Counter)
    classes = defaultdict(Counter)
    for country, all_predictions, truth in observations:
        target = list(truth)
        predicted = [p for p in all_predictions if p[2] >= threshold]
        totals[country]["images"] += 1
        totals[country]["negative_images"] += int(not target)
        totals[country]["flagged_negative_images"] += int(not target and bool(predicted))
        for cls, bbox, _ in predicted:
            choices = [(intersection_over_union(bbox,tbox),i) for i,(kind,tbox) in enumerate(target) if kind==cls]
            overlap, best = max(choices, default=(0.,-1))
            bucket = "tp" if overlap >= .5 else "fp"
            totals[country][bucket] += 1
            classes[CODES[cls]][bucket] += 1
            if bucket == "tp":
                target.pop(best)
        for cls, _ in target:
            totals[country]["fn"] += 1
            classes[CODES[cls]]["fn"] += 1
    return totals, classes


def audit():
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 2
    session = ort.InferenceSession(str(ROOT / "damage.onnx"), opts, providers=["CPUExecutionProvider"])
    grid = [0.01, 0.02, 0.035, 0.05, 0.075, 0.1, 0.15, 0.25]
    observations = load_predictions(session, "val", min(grid))
    validation = []
    for threshold in grid:
        totals, _ = evaluate(observations, threshold)
        tp, fp, fn = (sum(row[key] for row in totals.values()) for key in ("tp", "fp", "fn"))
        validation.append({"threshold": threshold, "tp": tp, "fp": fp, "fn": fn, "micro_f1": 2*tp/(2*tp+fp+fn)})
    selected = max(validation, key=lambda row: (row["micro_f1"],row["threshold"]))["threshold"]
    test = load_predictions(session, "test", selected)
    default, _ = evaluate(test, .25)
    totals, classes = evaluate(test, selected)
    sample = predict(session, ROOT / "field-sample.jpg",selected)
    payload = {"confidence": selected, "validation_grid": validation, "iou": .5, "default_0.25": default, "country": totals, "damage_class": classes,
               "example": [{"box_xyxy": box.round(5).tolist(), "code": CODES[cls], "score": round(score,5)}
                           for cls,box,score in sample]}
    (ROOT / "operating_point.json").write_text(json.dumps(payload, indent=2))
    print(json.dumps(payload, indent=2))


if __name__ == "__main__":
    audit()
