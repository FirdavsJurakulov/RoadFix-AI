"""Measure end-to-end crossing error on pre-specified 20-second test windows."""
import json
from pathlib import Path
import subprocess
import xml.etree.ElementTree as ET
from collections import Counter

import cv2
import numpy as np
import onnxruntime as ort

from fetch_eval import CACHE, ROOT, MAX_FRAMES, STRIDE

CLASSES = {1: "bicycle", 2: "car", 3: "motorcycle", 5: "bus", 7: "truck"}
SIZE = 480


def infer(frame, session):
    height, width = frame.shape[:2]
    scale = SIZE / max(width, height)
    w, h = round(width * scale), round(height * scale)
    left, top = (SIZE-w)//2, (SIZE-h)//2
    image = np.full((SIZE, SIZE, 3), 114, np.uint8)
    image[top:top+h, left:left+w] = cv2.resize(frame, (w, h))
    tensor = image[:, :, ::-1].transpose(2, 0, 1)[None].astype(np.float32) / 255
    output = session.run(None, {"images": tensor})[0][0]
    boxes = []
    for x1, y1, x2, y2, score, cls in output:
        if score < 0.1 or int(cls) not in CLASSES:
            continue
        box = np.clip([(x1-left)/w, (y1-top)/h, (x2-left)/w, (y2-top)/h], 0, 1)
        if box[0] < box[2] and box[1] < box[3]:
            boxes.append({"box": box.tolist(), "label": CLASSES[int(cls)], "score": float(score)})
    return boxes


def ground_truth(xml_file):
    root = ET.parse(xml_file)
    sides, counted, counts = {}, set(), Counter()
    for frame in root.findall("frame"):
        if int(frame.get("num")) > MAX_FRAMES:
            break
        for target in frame.findall("target_list/target"):
            track = target.get("id")
            box = target.find("box")
            y = (float(box.get("top")) + float(box.get("height")) / 2) / 540
            if abs(y - 0.5) <= 0.005:
                continue
            side = 1 if y > 0.5 else -1
            if track in sides and sides[track] != side and track not in counted:
                counts[target.find("attribute").get("vehicle_type")] += 1
                counted.add(track)
            sides[track] = side
    return dict(counts), root.find("sequence_attribute").attrib


def main():
    options = ort.SessionOptions()
    options.intra_op_num_threads = 3
    options.inter_op_num_threads = 1
    session = ort.InferenceSession(str(ROOT/"models/traffic.onnx"), options, providers=["CPUExecutionProvider"])
    detections, results = {}, {}
    for xml in sorted(CACHE.glob("MVI_*/*.xml")):
        sequence = xml.stem
        frames = sorted(xml.parent.glob("img*.jpg"))
        if len(frames) != MAX_FRAMES // STRIDE:
            raise ValueError(f"{sequence}: incomplete evaluation window")
        detections[sequence] = [infer(cv2.imread(str(path)), session) for path in frames]
        truth, conditions = ground_truth(xml)
        results[sequence] = {"ground_truth": truth, "conditions": conditions}
        print(sequence, truth, flush=True)
    if len(results) != 8:
        raise ValueError("Expected eight test sequences. Run fetch_eval.py first.")
    raw = subprocess.check_output(["node", str(ROOT/"count_eval.mjs")], input=json.dumps(detections).encode())
    for key, counts in json.loads(raw).items():
        results[key]["predicted"] = counts
    metrics = {}
    for group in ("light", "bus", "other", "total"):
        gt, pred = [], []
        for clip in results.values():
            y, p = clip["ground_truth"], clip["predicted"]
            if group == "total":
                gt.append(sum(y.values()))
                pred.append(sum(p.values()))
            elif group == "light":
                gt.append(y.get("car", 0) + y.get("van", 0))
                pred.append(p["car"])
            elif group == "bus":
                gt.append(y.get("bus", 0))
                pred.append(p["bus"])
            else:
                gt.append(y.get("others", 0) + y.get("other", 0))
                pred.append(p["truck"] + p["motorcycle"] + p["bicycle"])
        absolute_error = int(np.abs(np.subtract(gt, pred)).sum())
        metrics[group] = {"annotated": sum(gt), "predicted": sum(pred),
                          "mae_per_clip": absolute_error/len(gt),
                          "weighted_absolute_percentage_error": absolute_error/sum(gt) if sum(gt) else None}
    output = {"subset":"test ordinal 1,6,11,16,21,26,31,36 in sequence-name order",
              "clips":len(results), "annotated_frames_per_clip":MAX_FRAMES,
              "inferred_frames_per_clip":MAX_FRAMES//STRIDE, "source_fps":25,
              "metrics":metrics, "sequences":results}
    (ROOT/"metrics.json").write_text(json.dumps(output,indent=2)+"\n", encoding="utf-8")
    print(json.dumps(metrics,indent=2))


if __name__ == "__main__":
    main()

