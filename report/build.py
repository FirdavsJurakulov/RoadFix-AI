"""Generate the RoadFix-AI research report from the committed experiment results."""
import json
from pathlib import Path
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
INK = colors.HexColor("#182925")
MUTED = colors.HexColor("#50625B")
ACCENT = colors.HexColor("#AD492C")
PALE = colors.HexColor("#EFF4F1")
RULE = colors.HexColor("#CDD8D2")

def data(path):
    return json.loads((ROOT / path).read_text(encoding="utf-8-sig"))

styles = {
    "title": ParagraphStyle("title", fontName="Times-Bold", fontSize=39, leading=41, textColor=INK, spaceAfter=16),
    "deck": ParagraphStyle("deck", fontSize=15, leading=20, textColor=MUTED, spaceAfter=19),
    "label": ParagraphStyle("label", fontName="Helvetica-Bold", fontSize=9, leading=12, textColor=ACCENT, spaceAfter=11),
    "section": ParagraphStyle("section", fontName="Times-Bold", fontSize=28, leading=31, textColor=INK, spaceAfter=12),
    "sub": ParagraphStyle("sub", fontName="Helvetica-Bold", fontSize=12, leading=16, textColor=INK, spaceBefore=10, spaceAfter=4),
    "body": ParagraphStyle("body", fontSize=10.4, leading=15, textColor=INK, spaceAfter=8),
    "small": ParagraphStyle("small", fontSize=9, leading=12, textColor=MUTED, spaceAfter=6),
    "cell": ParagraphStyle("cell", fontSize=9, leading=12, textColor=INK, alignment=TA_LEFT),
    "header": ParagraphStyle("header", fontName="Helvetica-Bold", fontSize=8.7, leading=11, textColor=colors.white),
}

story = []
def p(text, style="body"):
    story.append(Paragraph(text, styles[style]))

def section(label, title):
    story.append(PageBreak())
    p(label, "label")
    p(title, "section")

def table(headers, rows, widths):
    cells = [[Paragraph(escape(str(v)), styles[style]) for v in row]
             for style, row in [("header",headers), *(("cell", row) for row in rows)]]
    result = Table(cells, colWidths=widths, hAlign="LEFT", repeatRows=1)
    result.setStyle(TableStyle([
        ("BACKGROUND", (0,0), (-1,0), INK), ("ROWBACKGROUNDS",(0,1),(-1,-1),[PALE, colors.white]),
        ("VALIGN",(0,0),(-1,-1),"TOP"), ("TOPPADDING",(0,0),(-1,-1),6),
        ("BOTTOMPADDING",(0,0),(-1,-1),6), ("LINEBELOW",(0,-1),(-1,-1),.55,RULE)
    ]))
    story.extend([result,Spacer(1,9)])

def footer(c, doc):
    w, _ = A4
    c.setStrokeColor(RULE)
    c.line(54, 48, w-54, 48)
    c.setFont("Helvetica", 8)
    c.setFillColor(MUTED)
    c.drawString(54, 34, "ROADFIX AI  /  CSAI-3210 RESEARCH REPORT")
    c.drawRightString(w-54, 34, f"{doc.page:02d}")

join = data("risk/join.json")
risk = data("risk/metrics.json")
forward = data("risk/forward.json")
pavement = data("pavement/metrics.json")
operating = data("pavement/operating_point.json")
traffic = data("traffic/metrics.json")

p("CSAI-3210  /  INTRODUCTION TO AI  /  FALL 2026", "label")
p("RoadFix AI", "title")
p("From traffic-camera observations to road inspection priorities", "deck")
p("Firdavs Jo'raqulov<br/>Webster University in Tashkent<br/>17 December 2026", "small")
p("Abstract", "sub")
p("RoadFix AI estimates police-recorded fatal or serious injury collisions (KSI) per 100 million motor vehicle-kilometres, combines the estimate with field evidence, and ranks segments for inspection. The system couples a pretrained traffic detector with a PyTorch exposure-offset model trained on British road data. A separate fine-tuned detector proposes pavement defects from road photographs. The application processes imagery on the user's device and sends aggregate engineering inputs to a ranking service.")
p(f"The collision model learned from {join['cohort_links']:,} major-road links and {join['ksi']:,} matched KSI collisions over 2022–24. In five authority-grouped folds the multilayer perceptron (MLP) achieved 0.529 precision and 0.601 NDCG among the top 10% ranked by rate. A frozen 2025 check found 0.432 precision on unchanged links. Across eight test video windows the traffic counter returned 51 of 53 annotated crossings in aggregate. The held-out pavement mAP@0.5 was {pavement['trained']['map50']*100:.2f}%, which supports only experimental candidate review.")
p("Decision and study setting", "sub")
p("A municipal road engineer uses the queue to choose which locations merit field work. Frequency reflects expected burden, while exposure-normalised rate helps surface segments whose risk could be missed by traffic volume alone. FHWA network-screening guidance describes both perspectives and the instability of raw rates at low exposure [1]. RoadFix displays rate and expected annual count together. The London case uses observed DfT inputs. The Tashkent case uses mapped streets with illustrative engineering and traffic values.")
p("Study questions", "sub")
p("Does vehicle mix improve ranking across held-out authorities? How accurately does a small detector count vehicles crossing a screen line? How much confidence can engineers place in the proposed damage boxes? The experiments answer each question separately. The combined queue is a transparent decision rule.")
p("Keywords  •  road safety  •  spatial evaluation  •  Poisson exposure offset  •  computer vision", "small")

section("01  /  DATA", "Sources and cohort construction")
table(["Source", "Study use", "Rights and scope"], [
    ["DfT AADF + Major Roads Database [2]", "Two-way flow by class, road category, length, count point and junction endpoints, 2022–24.", "Open Government Licence v3.0. Published link flows can be estimated."],
    ["STATS19 [3]", "2022–24 fatal and serious collision labels. Final 2025 file for temporal validation.", "OGL v3.0. Police-reported events with coded severity."],
    ["UA-DETRAC [4]", "Eight preselected 20-second test windows and their annotated tracks.", "Research benchmark. Source frames stay in the local cache."],
    ["RDD2022 [5]", "960 train, 240 validation and 480 test photos from Czechia and India.", "Image attribution and share-alike terms per publisher."],
    ["OpenStreetMap / Geofabrik [7]", "Road geometry and facility locations in two study windows.", "ODbL 1.0. Coverage depends on mapped features."],
], [128, 189, 158])
p("Link-to-collision matching", "sub")
p("Each STATS19 collision contributes one event, regardless of the number of people injured. In each year, a candidate needs the same numbered road and class. The closest junction-to-junction chord must lie within 50 m, and an alternative within 100 m must be at least 5 m farther away. Screened links had positive flow, length 0.1–2.0 km, chord-to-length ratio 0.90–1.12 and count points within 50 m of the chord. IDs, categories, authorities, lengths and rounded endpoints had to stay stable across all three years.")
p(f"This retained {join['cohort_links']:,} links in {join['authorities']} local authorities, {join['positive_links']:,} links with at least one matched event, and {join['motor_vehicle_km']/1e9:.2f} billion motor vehicle-km. The 25/50/100 m sensitivity check yielded {join['ksi_radius_25m']:,}/{join['ksi']:,}/{join['ksi_radius_100m']:,} labels. In 2024, 4,561 of 11,665 eligible numbered-major-road KSI events matched at 50 m before cohort screening. Approximate chords and junction attribution limit coverage. A zero records zero matched events under this join.")
p("Training inputs and geographic transfer", "sub")
p("The model uses log motor flow, log length, road category, and four shares of all vehicles including cycles. DfT light and heavy goods combine into one share. The camera's truck count approximates goods, with vans sometimes counted as cars. The full study uses real measured or publisher-estimated data. Synthetic values are confined to the Tashkent demo and illustrative engineering inputs.")

section("02  /  RISK MODEL", "Exposure and spatial validation")
p("For a link, exposure E is the sum of days × two-way motor AADF × kilometres over the study window, divided by 100 million. The network emits log rate f(x). Its Poisson mean is exp(f(x) + log E). At inference the rate is exp(f(x)) and its annual expected count multiplies this by 365 × motor AADF × length / 100 million.")
p("The PyTorch network uses a three-dimensional road-category embedding, 16- and 8-unit ReLU layers, and a scalar output. Fold-specific scaling clips inputs to the central 98% of each training distribution. Five GroupKFold splits keep entire authorities together. Metrics pool out-of-fold predictions. Precision@10% measures overlap with the top observed rate decile, and NDCG@10% rewards placing higher observed rates nearer the top. Deviance and MAE use three-year collision counts.")
def evaluation(m):
    return [f"{m[k]:.3f}" for k in ("poisson_deviance","count_mae","precision_at_10pct_rate","ndcg_at_10pct_rate")]
names=[("volume","Traffic volume"),("constant_rate","Constant rate × exposure"),("glm","Poisson GLM"),
       ("lightgbm","LightGBM Poisson"),("mlp","Exposure-offset MLP"),("mlp_no_mix","MLP without mix")]
table(["Spatial validation", "Deviance", "MAE", "Precision@10%", "NDCG@10%"],
      [[name,*evaluation(risk["pooled"][key])] for key,name in names], [171,66,59,88,91])
p("The MLP improves on the volume and GLM baselines across these four metrics. LightGBM leads on top-decile overlap by about 0.2 percentage points, and the MLP leads on NDCG, deviance and MAE. Removing vehicle mix drops rate NDCG from 0.601 to 0.229. Fleet mix may also represent urban context omitted from the model. This ablation does not establish causality.")
p("Out-of-time check", "sub")
p("A frozen 2022–24 model predicted 2025 from earlier features on 4,348 unchanged links. It predicted 1,581.9 matched collisions, compared with 1,647 observed. Rate precision and NDCG were 0.432 and 0.526. Smoothed site history reached 0.391 and 0.411, with a slightly lower count MAE (0.417 versus 0.425). Volume reached 0.005 and 0.014. This check tests another year at known locations. Geographic transfer has separate requirements.")
p("Reporting model-fit variation", "sub")
p("The app shows 10th and 90th percentiles from 32 refits that resample authorities as clusters. The range captures variation of fitted rates under this resampling scheme. It excludes collision randomness, link-match error, camera error, daily-flow expansion and cross-country calibration. Reference bands follow fitted GB rate tertiles at 4.384 and 8.005.")

section("03  /  COMPUTER VISION", "Crossings and surface damage")
p("Traffic volume and class mix", "sub")
p("The browser samples five frames per second from a stationary camera clip and letterboxes each frame to 480 pixels for COCO-pretrained YOLO26n. A two-stage ByteTrack-style association joins high- then low-confidence detections to existing tracks. A track is counted once when its stable centre crosses the selected horizontal or vertical screen line. Hourly flow divides the observed count by the clip duration and scales to 3,600 seconds. Daily motor AADF applies an operator-supplied equivalent-hours multiplier. Bicycle counts contribute to shares only.")
table(["Traffic category", "Annotated", "Predicted", "MAE / clip", "WAPE"],
      [["Total",53,51,"0.50","7.55%"],["Light vehicle group",47,46,"0.375","6.38%"],
       ["Bus",5,4,"0.125","20.00%"],["Other vehicle",1,1,"0.00","0.00%"]], [155,78,78,86,78])
p("Eight UA-DETRAC windows contribute 4,000 ground-truth frames and 800 inference frames. WAPE divides the sum of absolute clip errors by the total annotated crossings. The test cannot establish separate bicycle, motorcycle or van accuracy. Sparse buses and other vehicles leave large classwise uncertainty. The licensed FHWA NGSIM clip is a functional example [6].")
p("Four-class pavement detector", "sub")
p("The RDD2022 split groups blocks of 50 consecutive image IDs to reduce near-neighbour leakage. Route identities are unavailable. Exact duplicates are omitted. YOLO26n starts from COCO with a new four-class head, freezes ten backbone modules, and trains for 12 epochs at 320 pixels on a GTX 1650. The strongest validation checkpoint is evaluated against its pre-update initialization on 480 reserved photos.")
table(["Detector / measure", "mAP@0.5", "mAP@0.5:0.95"],
      [["COCO initialization + replacement head",f"{pavement['initial']['map50']*100:.3f}%","0.003%"],
       ["Fine-tuned YOLO26n",f"{pavement['trained']['map50']*100:.2f}%",f"{pavement['trained']['map50_95']*100:.2f}%"]], [267,104,104])
p("AP50 by class was 7.44% longitudinal, 0.90% transverse, 9.20% alligator and 4.35% pothole. The validation-selected confidence of 0.05, with classwise duplicate suppression, gave 71 true positives, 316 false positives and 355 misses on test at IoU 0.5. Precision was 18.35%, recall 16.67%. At confidence 0.25 the detector found zero correct boxes. The published challenge uses broader data and a different measure, so its 76.9% winning F1 is contextual [5].")

section("04  /  IMPLEMENTATION", "From survey to inspection queue")
p("A local Node.js server serves the site and computes ranking via a JSON endpoint. It loads the PyTorch-exported affine weights, category embeddings and preprocessing from JSON. The browser performs traffic and pavement inference with ONNX Runtime Web. Selecting a surveyed street opens its weighted score and permits playback of a locally attached clip in the current tab. Operators explicitly apply summaries to a segment. Browser storage persists engineering inputs. CSV carries the ranked inputs and outputs.")
table(["Criterion", "Score input", "Interpretation"], [
    ["Safety", "100 × rate / (rate + 8.005)", "Matched KSI rate relative to the upper fitted GB tertile."],
    ["Congestion", "min(100, 100 × peak flow / capacity)", "Two-way peak fraction × AADF over estimated capacity. LOS is a heuristic."],
    ["Pavement", "Union of box area as % of image", "Candidate cue. Review boxes. Unmeasured when no boxes are found."],
    ["Connectivity", "20 points per school/hospital, up to 100", "Mapped reference points within 500 m straight-line."],
    ["Demand", "5 points per complaint, up to 100", "Comparable reporting periods are needed."],
], [94,188,193])
p("The score is the weighted mean of observed criteria. The largest weighted contribution becomes the displayed reason. A missing-evidence range substitutes 0 and 100 for unknown criteria and is separate from the risk model's bootstrap spread. Users can compare estimated works cost (length × unit cost) and priority per million in the local currency. Speed is survey context. The map locates count or scenario points and links to OpenStreetMap attribution.")
p("Limitations and next experiments", "sub")
p("<b>Collision attribution.</b> Replace chords with true centrelines, review competing junction matches, and stratify by road type and recorded severity regime. Obtain multi-day local counts and local injury records. Recalibrate with neighbourhood-held-out tests before using Tashkent estimates for prioritisation. A hierarchical count model could share evidence across sparse and underrepresented links.")
p("<b>Camera and pavement.</b> Validate traffic against manual local counts across light, weather, occlusion and local vehicle types. Quantify duration and daily-factor error. Increase pavement resolution and sample whole local routes, with more transverse cracks, independent road surveys and calibrated surface area. Audit the observed detector's false alarms before allowing pavement to influence decisions.")
p("<b>Engineering and equity.</b> Estimate capacity and costs from local surveys. Replace straight-line facility tallies with network access measures. Test whether complaint collection and label coverage favour well-surveyed districts. Use inspection findings and intervention evidence before recommending capital work.")

section("05  /  REPRODUCTION", "Artifacts and references")
p("The repository includes source acquisition scripts, data hashes, a 4,440-link cohort, out-of-fold and 2025 predictions, pavement split and operating-point measurements, traffic clip results, model weights, a runnable website and this report source. Start with the repository README. Each experiment README gives the exact commands and conditions used.")
p("AI assistance", "sub")
p("The proposal records Claude assistance for preliminary research and structure. OpenAI Codex assisted with source research, implementation, experiments, deployment and drafting this report. The source files, test artifacts and Git history preserve the work for inspection and independent reproduction.")
refs=[
 ("[1] Federal Highway Administration. Road Safety Fundamentals, Unit 4. Network screening, exposure and regression to the mean.","https://highways.dot.gov/safety/learn-safety/road-safety-fundamentals-html-version/unit-4-solving-safety-problems"),
 ("[2] UK Department for Transport. Road traffic statistics downloads, annual average daily flow and Major Roads Database.","https://roadtraffic.dft.gov.uk/downloads"),
 ("[3] UK Department for Transport. Road safety open data and STATS19 guidance.","https://www.gov.uk/government/statistical-data-sets/road-safety-open-data"),
 ("[4] Wen et al. UA-DETRAC: A New Benchmark and Protocol for Multi-Object Detection and Tracking. Computer Vision and Image Understanding, 2020.","https://doi.org/10.1016/j.cviu.2020.102907"),
 ("[5] Arya et al. RDD2022: A multi-national image dataset for automatic road damage detection. Geoscience Data Journal.","https://doi.org/10.1002/gdj3.260"),
 ("[6] US Federal Highway Administration. Next Generation Simulation US-101 Videos, June 2005. Adapted example under CC BY-SA 4.0.","https://catalog.data.gov/dataset/next-generation-simulation-ngsim-program-us-101-videos"),
 ("[7] OpenStreetMap contributors. Open Database Licence and attribution. Data extracts supplied by Geofabrik.","https://www.openstreetmap.org/copyright"),
 ("[8] Zhang et al. ByteTrack: Multi-Object Tracking by Associating Every Detection Box. ECCV 2022.","https://arxiv.org/abs/2110.06864"),
 ("[9] Ultralytics. YOLO26 detection models. AGPL-3.0 distribution.","https://docs.ultralytics.com/models/yolo26/"),
 ("[10] Arya et al. RDD2022 dataset archive, version 1.","https://doi.org/10.6084/m9.figshare.21431547.v1"),
]
for label, url in refs:
    p(f'<link href="{url}" color="#295E51">{escape(label)}</link>', "small")
p('<link href="https://github.com/FirdavsJurakulov/RoadFix-AI" color="#295E51">Project repository and experiment artifacts</link>', "small")

section("06  /  DESIGN SCREENING", "Street reconstruction scenarios")
p("The reconstruction explorer links publisher footage to all sixteen preset locations. Twelve entries document the named street, two show a junction and two show a nearby corridor. Six Transport for London records have a checked traffic-camera video endpoint. Publisher footage documents conditions at the time of capture. The scoring model uses the original DfT, STATS19 and engineering inputs.")
p("The street profile uses a nearby same-name or same-reference OpenStreetMap way, traffic signals mapped within 120 m and matched 2022–24 London incidents. Tags describe the mapped carriageway and may omit adjacent carriageways. Tashkent flow remains illustrative. A signal tag cannot establish a pedestrian phase. The interface asks operators to confirm site eligibility before applying study reductions.")
table(["Concept", "Comparison", "Study context"], [
    ["Pedestrian refuge", "Longest motor crossing stage and pedestrian crashes of the selected type.", "FHWA CMF 175. A marked uncontrolled crossing with no raised median."],
    ["Pedestrian signal head start", "Seconds of lead time and pedestrian–vehicle crashes.", "FHWA CMF 9918. Signalised sites starting without a head start."],
    ["Four-to-three road diet", "Through lanes, all-crash benchmark and capacity sensitivity.", "FHWA 19–47% literature range. Comparable undivided four-lane roads."],
    ["Speed management", "Operating speed scenario, fixed-mass energy and free-flow time.", "WHO speed management principles. Verify operating speeds in the field."],
    ["Protected cycling", "Length with physical separation in one direction.", "DfT LTN 1/20. Check junction continuity, loading and accessible bus stops."],
], [124,178,173])
p("The conditional scenario multiplies the entered baseline by one minus the product of the published relative reduction and the share of target crashes in treated locations. It requires a local annual count of the matching crash type for an absolute prediction. The risk model's KSI count remains a separate baseline. A user-entered capacity supports a constant-demand volume-to-capacity comparison.")
p("Evaluate installations with repeat observations at comparable times and exposure. Record operating speed, crossing delay and usable refuge length, transit and vehicle queues, and crash types. Use comparison locations and account for longer-term trends and regression to the mean. Confirm site geometry, accessibility and legal requirements before construction.")
p('<link href="https://github.com/FirdavsJurakulov/RoadFix-AI/tree/main/reconstruction" color="#295E51">Footage catalog, profile extraction, study references and scenario equations</link>', "small")

doc = SimpleDocTemplate(str(HERE/"RoadFix-AI.pdf"), pagesize=A4, topMargin=49, bottomMargin=63,
                        leftMargin=54,rightMargin=54,title="RoadFix AI: From traffic-camera observations to road inspection priorities",
                        author="Firdavs Jo'raqulov",subject="CSAI-3210 RoadFix-AI project report",invariant=True)
doc.build(story,onFirstPage=footer,onLaterPages=footer)

