# Traffic video counting

A traffic engineer selects a fixed-camera clip and places a horizontal or vertical screen line across the lanes to count. A vehicle counts once when its tracked box centre changes sides. Both directions count. Use a camera that covers the full carriageway, or describe the lanes and direction represented. Keep crossing movements and parallel streets out of the field of view. The output diagram contains the model's boxes and counting line. Source pixels and audio stay in the browser.

## Detector and exposure

The shipped 480 × 480 ONNX detector is a COCO-pretrained Ultralytics YOLO26n. The export retains the end-to-end detection head. Its input is a float32 NCHW RGB tensor, letterboxed with 114 grey padding and scaled to [0,1]. Its 300 output rows contain x1, y1, x2, y2, confidence and COCO class ID. We use classes 1, 2, 3, 5 and 7 for bicycle, car, motorcycle, bus and truck. The published checkpoint is AGPL-3.0 and its SHA-256 is checked during export. The project performed no additional detector training on UA-DETRAC. [Model documentation](https://docs.ultralytics.com/models/yolo26/) · [Release checkpoint](https://github.com/ultralytics/assets/releases/download/v8.4.0/yolo26n.pt) · [Ultralytics licence](https://www.ultralytics.com/license)

At 5 frames/s, the tracker predicts box centres and sizes with independent constant-velocity Kalman filters. It uses minimum-cost assignment on IoU for high-confidence boxes (score ≥0.35), then matches unmatched active tracks with lower-confidence boxes (score ≥0.10). New tracks require confidence ≥0.45. A 0.5%-of-frame dead band limits counts from detector jitter. The label with the greatest summed confidence when a track crosses supplies its class. This JavaScript implementation adapts ByteTrack's two-pass association for browser use. It uses width and height as state variables and project-specific thresholds. [Zhang et al., ECCV 2022](https://arxiv.org/abs/2110.06864)

Hourly class flow is the observed crossings × 3,600 / observation seconds. Motor flow excludes cycles. A short clip gives a rate for that observation period. Estimating annual average daily flow requires an explicit ratio of representative daily traffic to observed hourly flow, ideally measured at that location. Signal cycles, lane coverage, rush hours, season, occlusion and camera shake all affect this estimate. COCO has no distinct van label. Some vans will enter the car count, so COCO trucks systematically underrepresent light goods traffic when used as an input to a combined goods share.

## Evaluation

The held-out research data are UA-DETRAC test sequences. Wen et al. provide annotated vehicle boxes with consistent IDs and types in real traffic video. We used a version-pinned mirror of the original JPEG and XML files, CRC-verified each selected ZIP member, and retained source frames only in an ignored local cache. The sample is the first sequence then every fifth of 40 test sequence names in lexicographic order. Each contributes its first 500 original frames at 25 fps. The detector sees every fifth frame (800 in total), and the reference counts use the complete 4,000 annotated frames. Both use the same horizontal midpoint and hysteresis. The test labels were used only for evaluation. [Dataset authors and official downloads](https://sites.google.com/view/daweidu/projects/ua-detrac) · [Pinned download mirror](https://huggingface.co/datasets/ShantyCam/ua-detrac/tree/d73c8a241fd43fde0225e8080491d4b7e2b8ade8) · [Dataset paper](https://www.albany.edu/faculty/mchang2/files/2020_01_CVIU_DETRAC.pdf)

| UA-DETRAC reference / model | Reference crossings | Predicted | Mean absolute count error per 20 s | Weighted absolute percentage error |
|---|---:|---:|---:|---:|
| Car + van / car | 47 | 46 | 0.375 | 6.38% |
| Bus / bus | 5 | 4 | 0.125 | 20.00% |
| Other / truck + motorcycle + bicycle | 1 | 1 | 0.000 | 0.00% |
| All vehicles | 53 | 51 | 0.500 | 7.55% |

The aggregate percentage is the sum of clip-level absolute errors divided by the sum of true crossings. Four clips had one total-count error each. The night clip MVI_40743 had one extra light-vehicle count. MVI_40701 missed its sole bus. Aggregate counts can hide opposing false positives and misses within a clip. Five bus crossings and one residual crossing give little evidence for those groups. The annotations do not identify motorcycles and bicycles separately. The 160 s sample from China cannot establish city-wide or Tashkent accuracy. Benchmarks used OpenCV image resize, ONNX Runtime CPU and the deployed JavaScript tracker. Browser video decoding and Canvas interpolation can vary slightly. The fixed line counts all directions within the image, including any crossing in an unlabelled region. For field validation, collect local multi-camera manual crossing counts over representative times, stratify by class, direction and visibility, and compare the daily expansion with a permanent counter.

## Reproduce

From the repository root with Python 3.11 and Node available:

```sh
python -m pip install requests numpy==2.2.0 opencv-python==5.0.0.93 onnxruntime==1.32.0
python traffic/fetch_eval.py
python traffic/evaluate.py
node --test traffic/tracker.test.mjs
```

The published models can be used directly. To re-export, install Ultralytics 8.4.190, PyTorch 2.11.0 and ONNX 1.23.2 in an environment with NumPy and run `python traffic/export.py`. Export metadata timestamps can change the resulting file digest. The committed model SHA-256 is `f198ad9186fac59a3b580ca01175c1eadebbc8521b944b5c1c3430db1387b16b`. [Per-sequence observations and metrics](metrics.json)

For integration, import `countTraffic` from `browser.mjs` and pass a File, ONNX Runtime Web instance, counting axis, and line fraction. Supply a model URL when assets are served from a different directory. The return value includes observed counts, duration, sample frame count, hourly motor and class rates, and a schematic preview image. An AbortSignal cancels between frames.

