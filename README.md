# RoadFix AI

RoadFix AI helps transport engineers choose which street segments to inspect first. It combines traffic video, road photographs, a trained road-safety model and transparent priority weights. The Central London preset contains ten DfT traffic examples. The Tashkent preset uses OpenStreetMap locations with illustrative engineering and traffic inputs.

[Open the hosted RoadFix AI website](https://roadfix-ai-webster.amusedarmadillo16.chatgpt.site)

## Run the website locally

Install Node.js 22+ and Git, clone the repository, then run these commands from its root.

```sh
node site/build.mjs
node site/serve.mjs
```

Open http://127.0.0.1:8080. Use **Network** to inspect or edit segments, tune the five priority weights and export CSV. Use **Evidence** to analyse a local traffic clip or road photo, or try the included examples. The camera counter needs a stationary view and a screen line spanning observed lanes. Review the outputs before applying them to the selected segment. The browser loads ONNX Runtime Web from a version-pinned CDN on first use. Neither the video nor photo is uploaded. **Study** links to the academic PDF.

## Research and reproduction

- [Academic report](report/RoadFix-AI.pdf)
- [Collision risk](risk/README.md) includes source hashes, road-link matching, spatial validation, the 2025 test, and PyTorch training and model export.
- [Traffic counting](traffic/README.md) includes reproduction of the UA-DETRAC counts and the YOLO26n and tracker setup.
- [Pavement inspection](pavement/README.md) includes RDD2022 acquisition, train/validation/test splits, fine-tuning and the confidence audit.
- [Study areas and amenities](geo/README.md) documents OpenStreetMap sources and the geographic extracts.

The risk model estimates *matched* serious or fatal collisions per 100 million motor vehicle-km on the basis of British data. Its authority-level validation covers 4,440 links. The grade shown for congestion uses a capacity heuristic. The pavement model is an experimental candidate detector with 16.67% recall at the shipped threshold. Tashkent requires local validation before decisions on investment.

Run the lightweight model and tracker checks with:

```sh
node risk/test-inference.mjs
node --test traffic/tracker.test.mjs
```

To regenerate the PDF from committed measurements:

```sh
python -m pip install -r report/requirements.txt
python report/build.py
```

## Data and AI assistance

DfT and STATS19 data contain public sector information under OGL v3.0. OpenStreetMap layers are ODbL 1.0. The example images and video retain their source attribution and share-alike terms. See each experiment's README for exact notices. The Ultralytics YOLO weights and software are distributed under AGPL-3.0. The [upstream licence text](traffic/LICENSE.ultralytics) accompanies those components. Dataset and example media terms are documented in their respective directories.

The proposal records Claude assistance with preliminary background research and structure. OpenAI Codex assisted with source research, implementation, experiments, tests, deployment and the report draft.
