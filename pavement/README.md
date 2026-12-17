# RDD2022 pavement inspection

RoadFix-AI fine-tunes the COCO-pretrained YOLO26n detector on four RDD2022 pavement categories. The browser feeds its predictions to the segment-ranking workflow. A road photograph is useful evidence of visible defects. Confirm findings with a field survey before specifying repairs.

## Data and permission

Arya, Maeda and colleagues released RDD2022 for the IEEE Big Data CRDDC 2022 challenge. Its full release has 47,420 images from six countries. The authors' repository marks dataset images CC BY-SA 4.0. RoadFix-AI uses the Czech and Indian annotated training archives from Figshare version 1, file 38030910. The publisher's hidden-label challenge test split remains independent of this project. [Dataset](https://doi.org/10.6084/m9.figshare.21431547.v1) · [Data paper](https://doi.org/10.1002/gdj3.260) · [Publisher licence](https://github.com/sekilab/RoadDamageDetector#license) · [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)

| Retrieved member | Bytes | SHA-256 |
|---|---:|---|
| Czech.zip | 257117218 | 94c65a4e6cfed187b193ba967f0a2b16bd4287dfe313d0962f3711afce75bf1d |
| India.zip | 526709145 | 28eab0aa85638855e1907e63b175be2305a0accd018c54603037d3fb8cab963a |

Within each country, groups of 50 consecutive numeric IDs are shuffled with a fixed seed and allocated to validation (15% of blocks), test (20%) or training (65%). This reduces the chance that adjacent frames cross splits. The release does not identify independent journeys, so recurring views of a road may persist across blocks. Training samples at most 400 annotated and 80 background images per country to give rare defects enough updates. Validation and test draw from all images in their blocks without positive oversampling. Source XML boxes are clipped to image bounds, converted to normalized YOLO coordinates and restricted to D00 (longitudinal crack), D10 (transverse crack), D20 (alligator crack) and D40 (pothole). Empty label files indicate no boxes in these categories. Exact image-byte duplicates are omitted. The manifest gives each selected source stem, block, split and JPEG hash.

The split contains 960 training images (1,483 boxes), 240 validation images (165 boxes) and 480 held-out test images (426 boxes). The balanced country sample estimates performance on these sampled frames. The prevalence of damage among these frames need not reflect a city or country.

## Training and reproduction

Use Python 3.11 with PyTorch 2.11.0, Ultralytics 8.4.190, NumPy 2.2.0, ONNX 1.23.2 and ONNX Runtime 1.32.0. The measured run used CUDA 12.6 on a GTX 1650. Install a PyTorch build suitable for your hardware. From the repository root run the following commands.

```sh
python -m pip install -r pavement/requirements.txt
python pavement/download.py
python pavement/prepare.py
python pavement/train.py
python pavement/audit.py
```

The downloader range-requests only the selected country archives from the publisher and checks ZIP member CRCs and lengths. It needs network access. The dataset builder and trainer keep intermediate files in ignored pavement/work. Reproduce using a clean work folder. The trainer automatically downloads the official COCO starting weights. PyTorch deterministic training settings and seed 3210 reduce run-to-run variation. Differences across hardware and package versions can affect results.

Training freezes the first ten backbone modules, resizes via letterboxing to 320 pixels, and uses batch size 12, AdamW, a starting learning rate of 0.0015, one warm-up epoch and twelve training epochs. Augmentation uses YOLO defaults with mosaic probability 0.5, disabled during the final two epochs. The checkpoint with the best validation fitness is evaluated once on the held-out test set. The reference network is saved immediately before its first gradient update. Both share the COCO initialization and replacement four-class output head. Raw COCO classes do not define pavement damage.

## Deployment and interpretation

The browser constructs one RGB float32 tensor (1 × 3 × 320 × 320). The end-to-end ONNX model returns rows of corner coordinates, score and class. At the validation-selected confidence of 0.05, the application maps boxes back into image coordinates and suppresses same-class duplicates above IoU 0.5. It counts each class and computes the union of the remaining box areas as a percentage of the *entire image*. Overlapping boxes count once. Perspective, crop and background all affect this number. A box around a long crack can include substantial undamaged asphalt. The app leaves pavement unsurveyed when no boxes meet the threshold. The operator can review candidates before applying an estimate and can enter a field-survey value. The index has no engineering calibration to pavement condition index (PCI), road-surface area or defects per kilometre.

Held-out mAP@0.5 was 5.47% after fine-tuning and 0.016% at initialization. At 0.05 confidence, 71 of 426 ground-truth boxes matched, 316 candidate boxes were false alarms and 90 of 280 background frames showed a candidate. Box precision was 18.35%, recall was 16.67% and F1 was 17.47%. At 0.25 confidence the test had zero true positives. See metrics.json and operating_point.json for the full breakdown.

For comparable screening, use similar camera position, angle, lighting and field of view, and inspect uncertain cases in person. A defensible next study would reserve entire local routes, photograph a measured area with consistent geometry and compare image evidence with a blinded surveyor's condition ratings. Greater input resolution and more labels for underrepresented classes are candidates for another validation experiment.

The application returns a schematic of detection locations and discards image pixels. The provided field-sample.jpg adapts Czech_000612 from the validation split, cropped to 600 × 337 pixels with the distant vehicle region blurred. Credit Arya et al., RDD2022, under CC BY-SA 4.0. The example is released under the same licence. Weights and inference use the Ultralytics AGPL-3.0 distribution. [Ultralytics licensing](https://www.ultralytics.com/license)

The official challenge's winning ensemble achieved 76.9% F1 across all six countries. The challenge used different images, more countries and another metric, so it provides background rather than a numerical benchmark for the project's own AP estimates. [Challenge report](https://arxiv.org/abs/2211.11362) · [RDD2022 data paper](https://doi.org/10.1002/gdj3.260)
