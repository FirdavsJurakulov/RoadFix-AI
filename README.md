# RoadFix AI

RoadFix AI helps transport engineers choose which street segments to inspect first. It combines traffic video, road photographs, a trained road-safety model and transparent priority weights. The Central London preset contains ten DfT traffic examples. The Tashkent preset uses OpenStreetMap locations with illustrative engineering and traffic inputs.

## Run locally

Install Node.js 22 or newer. From the repository root run:

```sh
npm ci
npm start
```

Open **http://127.0.0.1:8080**. The app runs directly from the checkout. Its server, map library, model weights, browser inference runtime and report are served locally. The optional satellite layer needs an internet connection for [Esri World Imagery](https://doc.arcgis.com/en/data-appliance/latest/imagery-elevation/world-imagery.htm). The Streets layer uses the included OpenStreetMap extract.

- **Network**. Drag the map to pan. Use the controls to zoom and fit the survey points. Switch between Streets and Satellite without losing your position. Click a highlighted street, numbered marker or ranked row to open its score breakdown, evidence and estimated cost. Road highlights show the vicinity of each survey point.
- **Street footage**. Every preset has a linked publisher clip, labelled by geographic coverage. Play available TfL traffic cameras in the panel or open the publisher footage. Attach original survey footage for local counting. Your clips stay in the current browser tab.
- **Reconstruction**. Compare evidence-backed safety concepts with a schematic before/after layout and interactive measures. Change site conditions, geometry, speeds, treatment coverage and optional local crash counts to test a scenario.
- **Evidence**. Analyse the attached clip, choose another local video, or process a road photo. Review and apply the survey results to update the ranking. Raw imagery stays in the browser.
- **Study**. Read the methodology and download the academic report.

Run `npm test` to verify the local API, video seeking, risk-model output and tracker.

## Research and reproduction

- [Academic report](report/RoadFix-AI.pdf)
- [Collision risk](risk/README.md) includes source hashes, road-link matching, spatial validation, the 2025 test, and PyTorch training and model export.
- [Traffic counting](traffic/README.md) includes reproduction of the UA-DETRAC counts and the YOLO26n and tracker setup.
- [Pavement inspection](pavement/README.md) includes RDD2022 acquisition, train/validation/test splits, fine-tuning and the confidence audit.
- [Footage and reconstruction evidence](reconstruction/README.md) documents publisher links, spatial matching, feasibility screens and scenario calculations.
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
