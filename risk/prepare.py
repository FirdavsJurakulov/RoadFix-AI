"""Build the screened major-road cohort using British National Grid metres."""
import calendar
import hashlib
import json
import zipfile
from pathlib import Path

import numpy as np
import pandas as pd
import requests
import shapefile
import shapely

ROOT = Path(__file__).resolve().parent
RAW = ROOT / "raw"
YEARS = (2022, 2023, 2024)
AADF = "https://storage.googleapis.com/dft-statistics/road-traffic/downloads/data-gov-uk/dft_traffic_counts_aadf.zip"
LINKS = "https://storage.googleapis.com/dft-statistics/road-traffic/mrdb-{year}.zip"
COLLISIONS = "https://data.dft.gov.uk/road-accidents-safety-data/dft-road-casualty-statistics-collision-{year}.csv"
CLASSES = {1: "M", 2: "A(M)", 3: "A"}
COUNTS = ["all_motor_vehicles", "LGVs", "all_HGVs", "buses_and_coaches", "pedal_cycles", "two_wheeled_motor_vehicles"]


def fetch_sources(years=YEARS):
    RAW.mkdir(exist_ok=True)
    urls = {"flow.zip": AADF}
    for y in years:
        urls[f"links-{y}.zip"] = LINKS.format(year=y)
        urls[f"collisions-{y}.csv"] = COLLISIONS.format(year=y)
    for line in (ROOT / "sources.sha256").read_text().splitlines():
        expected, name = line.split()
        if name not in urls:
            continue
        path = RAW / name
        if not path.exists():
            with requests.get(urls[name], stream=True, timeout=(15, 90)) as response:
                response.raise_for_status()
                with path.with_suffix(".part").open("wb") as stream:
                    for chunk in response.iter_content(1024 * 1024):
                        stream.write(chunk)
            path.with_suffix(".part").replace(path)
        with path.open("rb") as stream:
            if hashlib.file_digest(stream, "sha256").hexdigest() != expected:
                raise ValueError(f"Source changed since this experiment: {name}. Use the committed cohort to reproduce the training run.")


def read_links(year):
    with zipfile.ZipFile(RAW / f"links-{year}.zip") as archive:
        files = {ext: archive.open(next(n for n in archive.namelist() if n.lower().endswith("." + ext)))
                 for ext in ["dbf", "shp", "shx"]}
        records = []
        with shapefile.Reader(**files) as reader:
            for row in reader.iterShapeRecords():
                cp, road = row.record
                a, b = sorted(row.shape.points)
                records.append((int(cp), road.replace("(T)", ""), *a, *b))
    return pd.DataFrame(records, columns=["count_point_id", "route", "x1", "y1", "x2", "y2"])


def prepare_year(flow, year):
    # Assign collisions against *all* same-route links first. Removing curved or
    # low-quality neighbours before matching could reassign their crashes.
    links = read_links(year)
    geometry = shapely.linestrings(links[["x1", "y1", "x2", "y2"]].to_numpy().reshape(-1, 2, 2))
    link_rows = links.merge(flow[flow.year.eq(year)], on="count_point_id", how="left", validate="one_to_one")
    width = shapely.length(geometry)
    offset = shapely.distance(geometry, shapely.points(link_rows.easting, link_rows.northing))
    ratio = width / (1000 * link_rows.link_length_km)
    keep = (link_rows.link_length_km.between(.1, 2) & ratio.between(.90, 1.12) & (offset <= 50)
            & link_rows.all_motor_vehicles.gt(0) & link_rows[COUNTS].ge(0).all(axis=1))
    collisions = pd.read_csv(RAW / f"collisions-{year}.csv", low_memory=False)
    ksi = collisions.loc[collisions.collision_severity.isin([1, 2])].copy()
    eligible = ksi.loc[ksi.first_road_class.isin(CLASSES) & ksi.first_road_number.gt(0)
                       & ksi.location_easting_osgr.gt(0) & ksi.location_northing_osgr.gt(0)].copy()
    eligible["route"] = eligible.first_road_class.map(CLASSES) + eligible.first_road_number.astype(str)
    eligible["route"] = eligible.route.str.replace(r"^A\(M\)(\d+)$", r"A\1(M)", regex=True)
    grouped = links.groupby("route").groups
    assignments = []
    for road, events in eligible.groupby("route"):
        if road not in grouped:
            continue
        indices = np.asarray(grouped[road])
        segments = geometry[indices]
        tree = shapely.STRtree(segments)
        points = shapely.points(events.location_easting_osgr, events.location_northing_osgr)
        point_idx, seg_idx = tree.query(points, predicate="dwithin", distance=100)
        distances = shapely.distance(points[point_idx], segments[seg_idx])
        assignments.append(pd.DataFrame({"id":events.collision_index.to_numpy()[point_idx],
                                         "link":indices[seg_idx], "distance":distances}))
    candidates = pd.concat(assignments).sort_values(["id", "distance", "link"])
    # At junctions several chords can meet. Skip indistinguishable assignments.
    first = candidates.drop_duplicates("id").set_index("id")
    second = candidates[candidates.duplicated("id")].drop_duplicates("id").set_index("id")
    unambiguous = second.distance.reindex(first.index).fillna(np.inf).sub(first.distance).ge(5)
    accepted = first[unambiguous]
    for radius in (25, 50, 100):
        counts = accepted[accepted.distance.le(radius)].link.value_counts()
        link_rows[f"ksi{radius}"] = counts.reindex(link_rows.index, fill_value=0)
    rows = link_rows.loc[keep].copy()
    diagnostics = {"year":year, "all_collisions":len(collisions), "all_ksi":len(ksi),
                   "numbered_major_road_ksi_with_grid":len(eligible), "mrdb_links":len(links),
                   "screened_links":len(rows), "matched_within_50_all_links":int((accepted.distance<=50).sum()),
                   "ambiguous_within_50":int((~unambiguous & first.distance.le(50)).sum()),
                   "matched_within_50_screened_links":int(rows.ksi50.sum())}
    rows["days"] = 365 + calendar.isleap(year)
    rows["motorVkm"] = rows.days * rows.all_motor_vehicles * rows.link_length_km
    return rows, diagnostics


def main():
    fetch_sources()
    flow = pd.read_csv(RAW / "flow.zip", low_memory=False)
    years = [prepare_year(flow, year) for year in YEARS]
    data = pd.concat([frame for frame, _ in years])
    # Retain the same measured link, category and authority for all three years.
    keys = ["count_point_id", "x1", "y1", "x2", "y2", "link_length_km", "road_category", "local_authority_id", "route"]
    coordinate_keys = ["x1", "y1", "x2", "y2"]
    data[coordinate_keys] = data[coordinate_keys].round(0)
    stable = data.groupby(keys).year.transform("count").eq(len(YEARS))
    data = data.loc[stable].copy()
    for key in COUNTS:
        data[key] = data[key] * data.days
    groups = data.groupby("count_point_id")
    sums = groups[COUNTS + ["motorVkm", "days", "ksi25", "ksi50", "ksi100"]].sum()
    last = data.loc[data.year.eq(YEARS[-1])].set_index("count_point_id").loc[sums.index]
    total = sums.all_motor_vehicles + sums.pedal_cycles
    cohort = pd.DataFrame({
        "authorityId":last.local_authority_id, "authority":last.local_authority_name,
        "road":last.route, "start":last.start_junction_road_name, "end":last.end_junction_road_name,
        "lat":last.latitude, "lon":last.longitude, "category":last.road_category,
        "lengthKm":last.link_length_km, "aadf":sums.all_motor_vehicles/sums.days,
        "goodsShare":(sums.LGVs+sums.all_HGVs)/total, "busShare":sums.buses_and_coaches/total,
        "motorcycleShare":sums.two_wheeled_motor_vehicles/total, "cycleShare":sums.pedal_cycles/total,
        "estimationMethod":last.estimation_method, "countedYears":groups.estimation_method.agg(lambda x:(x=="Counted").sum()),
        "exposure":sums.motorVkm/1e8, "ksi25":sums.ksi25, "ksi":sums.ksi50, "ksi100":sums.ksi100,
    })
    cohort.to_csv(ROOT / "cohort.csv.gz", float_format="%.10g", lineterminator="\n",
                  compression={"method":"gzip","mtime":0})
    summary = {"years":YEARS,"per_year":[stats for _, stats in years],
               "cohort_links":len(cohort), "authorities":cohort.authorityId.nunique(),
               "ksi":int(cohort.ksi.sum()), "positive_links":int(cohort.ksi.gt(0).sum()),
               "ksi_radius_25m":int(cohort.ksi25.sum()), "ksi_radius_100m":int(cohort.ksi100.sum()),
               "motor_vehicle_km":round(cohort.exposure.sum()*1e8), "counted_link_years":int(cohort.countedYears.sum()),
               "categories":cohort.category.value_counts().to_dict()}
    (ROOT / "join.json").write_text(json.dumps(summary, indent=2)+"\n")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()

