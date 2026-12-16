"""Fine-tune YOLO26n and measure the selected checkpoint on the reserved test split."""
import copy
import json
import shutil
from pathlib import Path

import requests
import torch
from ultralytics import YOLO
from ultralytics.utils.torch_utils import unwrap_model

from prepare import CODES, ROOT, SEED, WORK

SIZE = 320
BASE_URL = "https://github.com/ultralytics/assets/releases/download/v8.4.0/yolo26n.pt"


def save_reference(trainer):
    """Keep the COCO-initialized network and freshly allocated four-class heads at step zero."""
    initial = copy.deepcopy(unwrap_model(trainer.model)).half().cpu()
    torch.save({"model": initial, "train_args": {"task": "detect"}}, WORK / "initial.pt")


def evaluate(path, name):
    model = YOLO(path)
    metrics = model.val(data=str(WORK / "dataset.yaml"), split="test", imgsz=SIZE, batch=12,
                        device=0 if torch.cuda.is_available() else "cpu", workers=0, end2end=True, rect=False, plots=False,
                        project=str(WORK), name=name, exist_ok=True, verbose=False)
    return {"map50": metrics.box.map50, "map50_95": metrics.box.map, "precision": metrics.box.mp,
            "recall": metrics.box.mr, "ap50_by_class": dict(zip(CODES, metrics.box.ap50.tolist()))}


def finish():
    best = WORK / "fit" / "weights" / "best.pt"
    results = {"initial": evaluate(WORK / "initial.pt", "eval_initial"), "trained": evaluate(best, "eval_trained")}
    (ROOT / "metrics.json").write_text(json.dumps(results, indent=2))
    shutil.copyfile(best, ROOT / "damage.pt")
    model = YOLO(best)
    exported = model.export(format="onnx", imgsz=SIZE, batch=1, simplify=False, opset=17, device="cpu",
                            end2end=True)
    shutil.copyfile(exported, ROOT / "damage.onnx")


def train():
    base = WORK / "yolo26n.pt"
    if not base.exists():
        resp = requests.get(BASE_URL, timeout=60)
        resp.raise_for_status()
        base.write_bytes(resp.content)
    model = YOLO(base)
    model.add_callback("on_train_start", save_reference)
    model.train(data=str(WORK / "dataset.yaml"), imgsz=SIZE, epochs=12, batch=12, workers=0,
                device=0 if torch.cuda.is_available() else "cpu", freeze=10, amp=False, end2end=True,
                seed=SEED, deterministic=True, optimizer="AdamW", lr0=0.0015, lrf=0.12,
                warmup_epochs=1, close_mosaic=2, mosaic=0.5, plots=False, cache=False,
                project=str(WORK), name="fit", exist_ok=True, verbose=False)
    finish()


if __name__ == "__main__":
    train()

