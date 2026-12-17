"""Match surveyed points to OSM ways and derive baselines from the committed cohort."""
import csv
import gzip
import json
from math import cos, hypot, radians
from pathlib import Path

import osmium
from shapely.geometry import LineString, Point

ROOT = Path(__file__).resolve().parents[1]
TARGETS = [[69.265,41.312],[69.238,41.315],[69.278,41.30],[69.287,41.326],[69.249,41.298],[69.29,41.31]]

def read_json(path):
    return json.loads(path.read_text(encoding="utf8"))

def locations():
    london = read_json(ROOT/"risk/examples.json")
    labels = read_json(ROOT/"geo/tashkent.json")["labels"]
    selected = set()
    uz = []
    for i, (x,y) in enumerate(TARGETS,1):
        name, lon, lat = min((entry for entry in labels if entry[0] not in selected and not any(
            word in entry[0].lower() for word in ("river","canal","канал","kanal"))),
            key=lambda entry:hypot(.75*(entry[1]-x),entry[2]-y))
        selected.add(name)
        uz.append(dict(id=f"tas-{i}", name=name, lat=lat, lon=lon))
    return {"london":london, "tashkent":uz}

def profile_file(points, pbf):
    profiles = {s["id"]:dict(lat=s["lat"],lon=s["lon"],way=None,signals=[]) for s in points}
    selected = {}
    for obj in osmium.FileProcessor(str(pbf)).with_locations():
        tag = obj.tags.get("highway")
        if obj.is_node() and tag=="traffic_signals":
            for s in points:
                lat, lon = obj.location.lat, obj.location.lon
                if abs(s["lat"]-lat)>.002 or abs(s["lon"]-lon)>.003:
                    continue
                d = 111195*hypot(lat-s["lat"],(lon-s["lon"])*cos(radians(s["lat"])))
                if d<=120:
                    profiles[s["id"]]["signals"].append(dict(id=obj.id, metres=round(d)))
        if not obj.is_way() or tag not in {"primary","trunk","secondary","tertiary","residential","unclassified","pedestrian"}:
            continue
        ref = obj.tags.get("ref","").split(";")
        name = obj.tags.get("name:en") or obj.tags.get("name")
        matches = [s for s in points if (s.get("road") in ref if "road" in s else s["name"]==name)]
        if not matches:
            continue
        coords = [(n.lon,n.lat) for n in obj.nodes if n.location.valid()]
        if len(coords)<2:
            continue
        for s in matches:
            cos_lat = cos(radians(s["lat"]))
            line = LineString([((x-s["lon"])*111195*cos_lat,(y-s["lat"])*111195) for x,y in coords])
            d = line.distance(Point(0,0))
            if d>70 or d>=selected.get(s["id"],float("inf")):
                continue
            selected[s["id"]] = d
            data = {k:v for k in ("lanes","oneway","maxspeed","cycleway","cycleway:left","cycleway:right","lit","sidewalk","surface") if (v:=obj.tags.get(k)) is not None}
            profiles[s["id"]]["way"] = dict(id=obj.id,name=name,highway=tag,metres=round(d),tags=data)
    for profile in profiles.values():
        profile["signals"].sort(key=lambda s:s["metres"])
    return profiles

if __name__=="__main__":
    locations_by_city = locations()
    with gzip.open(ROOT/"risk/cohort.csv.gz","rt",encoding="utf8") as f:
        cohort = {"dft-"+r["count_point_id"]:r for r in csv.DictReader(f)}
    profiles = {}
    for city,points in locations_by_city.items():
        print("Extracting",city,flush=True)
        profiles.update(profile_file(points,ROOT/".cache"/(city+".osm.pbf")))
    for identifier, profile in profiles.items():
        if identifier in cohort:
            r = cohort[identifier]
            profile["matched"] = {"events":int(r["ksi"]),"years":"2022–24","exposure":float(r["exposure"])}
    (ROOT/"reconstruction/profiles.json").write_text(json.dumps(profiles,ensure_ascii=False,indent=2)+"\n",encoding="utf8")
