"""Export the release checkpoint used by the browser and by evaluate.py."""
import hashlib
from pathlib import Path
import shutil

import requests
from ultralytics import YOLO

ROOT = Path(__file__).resolve().parent
URL = "https://github.com/ultralytics/assets/releases/download/v8.4.0/yolo26n.pt"
DIGEST = "9b09cc8bf347f0fc8a5f7657480587f25db09b34bf33b0652110fb03a8ad4fef"

if __name__ == "__main__":
    source = ROOT / "cache" / "yolo26n.pt"
    source.parent.mkdir(exist_ok=True)
    if not source.exists():
        response = requests.get(URL, timeout=60)
        response.raise_for_status()
        source.write_bytes(response.content)
    if hashlib.sha256(source.read_bytes()).hexdigest() != DIGEST:
        raise ValueError("Unexpected COCO checkpoint hash")
    output = YOLO(source).export(format="onnx", imgsz=480, opset=17, simplify=False,
                                 device="cpu", end2end=True)
    (ROOT / "models").mkdir(exist_ok=True)
    shutil.copyfile(output, ROOT / "models" / "traffic.onnx")

