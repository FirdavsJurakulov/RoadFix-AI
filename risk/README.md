# Road-link collision risk

This model estimates the number of police-recorded fatal or serious injury **collisions** matched to a road link per 100 million motor vehicle-kilometres. An expected annual count is available alongside the rate. Engineers can use the estimates to select links for inspection. Predicting the change in collisions after a proposed intervention would require a separate treatment-effect study. Transport agencies use safety performance functions based on traffic and segment length for network screening. [FHWA network-screening case study](https://highways.dot.gov/safety/learn-safety/highway-safety-manual-case-study-4-development-safety-performance-functions)

## Sources and attribution

Contains public sector information from the UK Department for Transport, licensed under the Open Government Licence v3.0. Source snapshots were retrieved in December 2026. The seven training inputs and two subsequent-year inputs have SHA-256 hashes in `sources.sha256`. The committed cohort contains real records and derived counts. [Licence](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/)

- DfT annual average daily flows include two-way vehicle counts, link lengths, coordinates, road class, road name and estimation method. The companion annual Major Roads Database supplies the count-point ID and end-to-end chord geometry. PA and TA identify principal and trunk A-roads. PM and TM identify principal and trunk motorways. [Downloads](https://roadtraffic.dft.gov.uk/downloads) · [Metadata](https://storage.googleapis.com/dft-statistics/road-traffic/all-traffic-data-metadata.pdf) · [Definitions](https://roadtraffic.dft.gov.uk/about)
- Final STATS19 collision files supply first road class/number, British National Grid coordinates and recorded severity. Severity codes 1 and 2 identify fatal and serious collisions. Under-reporting and changes in injury-based reporting can alter measured severity. [Open data and data guide](https://www.gov.uk/government/statistical-data-sets/road-safety-open-data)
- An example source record can be checked using the number in its `dft-` ID. Per-link AADF in the dashboard is the 2022–24 weighted mean and `estimationMethod` refers to 2024. [Count point 6120](https://roadtraffic.dft.gov.uk/count-points/6120)

## Joining and screening

1. For each year, treat each unique STATS19 collision as one event irrespective of the number injured. Use the coded first numbered major road and grid coordinates. Query chords of the same route in the same year's map, including links subsequently excluded during screening. A route match requires the same class and number, with A(M) and M roads distinct.
2. Assign at most one link if the closest eligible chord is within 50 m and any runner-up found within 100 m is at least 5 m farther away. Ties often occur at junctions. Record 25 m and 100 m sensitivity counts from the same candidate set. Chords are straight lines between junctions, so winding links can lose collisions even when the count point lies near the road. Width and distance use metres in British National Grid.
3. Keep positive-flow links 0.1–2.0 km long with chord-to-reported-length ratio 0.90–1.12 and count point within 50 m of the chord. DfT lengths are rounded to 0.1 km. Require the same ID, route, authority, road class, published length and endpoints rounded to the nearest metre throughout 2022–24. Every retained zero represents zero **matched** KSI collisions.
4. Sum collision counts over the three years. For each year, multiply motor AADF by days (including the 2024 leap day) and length. Sum then divide by 100 million to form exposure. Aggregate vehicle counts with day weighting. Divide each class by motor vehicles plus cycles to obtain mixture shares. Goods combines LGVs and HGVs. Cars/taxis form the remainder, up to DfT rounding.

The cohort covers 4,440 links, 203 authorities, 85.39 billion motor vehicle-km and 4,826 matched KSI collisions. Of the 4,440 links, 2,036 have a positive count. Applying the 25 m or 100 m cutoff to the same cohort yields 3,642 or 5,427 collisions. In 2024, 11,665 recorded KSI collisions had a usable numbered major road and grid location. Of these, 4,561 matched a chord within 50 m across all map links before screening. These coverage figures quantify a source of bias in the labels. The OGL dataset is a screened subset of Great Britain's major roads. Only 2,595 of its 13,320 link-years carried the DfT “Counted” flag. [Annual diagnostics](join.json)

## Models and evaluation

The PyTorch network concatenates six transformed numeric inputs with a learned 3-dimensional category embedding. The numeric features are natural-log daily motor flow, natural-log length and four vehicle shares. Each input is winsorised to the training fold's 1st and 99th percentiles, then standardised. The 16- and 8-unit hidden layers use ReLU. The output is log rate. The training objective for observed counts `y` and exposure `E` is the mean of `exp(log_rate + log(E)) - y * (log_rate + log(E))`. Fit details are recorded in `train.py` (AdamW, 45 fixed epochs, seed 3210).

Five shuffled group folds hold entire local authorities out. Each link is scored by a model that never trained on its authority. Neighbouring authorities may still share corridors. The fitted scaler uses training observations in each fold. The comparative table pools held-out predictions over all 4,440 links. Count errors refer to three-year totals. Rate columns compare the highest-scoring 10% against observed count/exposure. Precision uses fractional membership for ties at the cutoff. NDCG uses linear observed relevance, log-discounted rank and tie averaging. Count-ranking results and fold-specific results are also provided. [Metrics](metrics.json) · [Held-out predictions](oof.csv.gz)

| Model | Count deviance ↓ | Count MAE ↓ | Rate precision@10% ↑ | Rate NDCG@10% ↑ |
|---|---:|---:|---:|---:|
| Raw motor-flow ranking | 2.815 | 1.358 | .002 | .018 |
| Constant rate × exposure | 2.800 | 1.352 | .080 | .112 |
| Penalised Poisson GLM | 1.380 | .932 | .507 | .568 |
| LightGBM Poisson | 1.385 | .924 | .532 | .592 |
| Offset MLP | 1.317 | .895 | .529 | .601 |
| Offset MLP without vehicle mix | 2.049 | 1.140 | .230 | .229 |

The volume baseline predicts a count proportional to motor AADF using the training count sum, and ranks directly on AADF as proposed. The constant-rate baseline multiplies the training-wide rate by each segment's exposure. GLM and LightGBM fit count/exposure with exposure weights, equivalent to a Poisson mean model with a fixed log-exposure offset up to constants. MLP deviance varies from 1.269 to 1.410 across the folds. LightGBM has the highest top-decile rate precision. The MLP has the best rate NDCG, count MAE and deviance of the tested models. Omitting vehicle mix reduces ranking performance, though fleet mix can also be a proxy for unobserved urban conditions. This experiment cannot establish an effect of individual vehicle classes on safety.

### Subsequent-year check

A frozen model trained through 2024 predicted 2025 using only historical flow, shares and length. We kept 4,348 training-cohort locations still passing the 2025 geometry and coverage checks. Observed rates use actual 2025 exposures. The MLP predicted 1,581.9 matched KSI collisions, and 1,647 were observed. The comparison with past crash history uses one global-rate pseudo-year to smooth each three-year observed rate. This is a temporal test on known locations. Rank precision declines with shorter and noisier observation. [Temporal metrics](forward.json) · [Prediction records](forward.csv.gz)

| Frozen predictor | One-year deviance ↓ | One-year MAE ↓ | Rate precision@10% ↑ | Rate NDCG@10% ↑ |
|---|---:|---:|---:|---:|
| Raw motor flow | 1.315 | .568 | .005 | .014 |
| Smoothed site history | .922 | .417 | .391 | .411 |
| Offset MLP | .789 | .425 | .432 | .526 |

## Inference and uncertainty

`predictRisk(model, segment)` consumes daily **two-way motor vehicles**, link length in km, category and class shares as fractions of total flows including cycles. The annual count uses `rate × aadf × lengthKm × 365 / 1e8`. Short videos require a locally justified expansion to daily flow and representative mix. The high/medium/low labels use full-fit predicted-rate tertiles (4.384 and 8.005). These cutoffs indicate relative position in the GB training cohort.

The 10th and 90th percentiles from 32 whole-authority bootstrap refits show sensitivity of fitted rates to sampling authorities. Each refit recomputes its preprocessing, samples authorities with replacement, and keeps their links together. Outcome variation, camera classification error, uncertain daily expansion, unrecorded crashes and GB-to-Tashkent transfer are outside this interval. The app can inspect `clippedFeatures` for values outside the central 98% of the training range.

Calibration and rank scores here pertain to short, relatively straight British major-road links. Just 13 principal motorway links were available. The model lacks geometry, speeds, crossings, direct pedestrian exposure and interventions. Changes in police reporting, junction ambiguity and estimated traffic can produce regional bias. Before local deployment, match true road centrelines, verify samples of accepted and rejected events manually, collect representative multi-day local counts, test against local injury records and recalibrate. A negative-binomial or hierarchical model could address excess variability and borrow strength across sparse sites. Audit results by district and vulnerable road-user group.

## Reproduction

Use Python 3.11 or later in an environment with the pinned packages. CPU execution suffices. From the repository root:

```sh
python -m pip install -r risk/requirements.txt
python risk/train.py
node risk/test-inference.mjs
```

The committed `cohort.csv.gz` is sufficient for training. To rebuild the join, run `python risk/prepare.py` before training. To regenerate traces and run the out-of-time test, use `python risk/examples.py` and `python risk/forward.py`. Raw downloads are cached in `risk/raw`. DfT can revise public data, so the acquisition step checks hashes and identifies source changes. The training export contains ordinary JSON affine weights, embeddings, feature scaling, bootstrap members and band thresholds. The Node parity check evaluates fixed PyTorch reference rates and input validation.
