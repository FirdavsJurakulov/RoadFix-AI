"""Extract the two study-area maps and facility point layers from Geofabrik PBFs."""
from pathlib import Path
import hashlib
import json
import osmium
import requests
from shapely.geometry import LineString

ROOT = Path(__file__).resolve().parent
SOURCES = {
    "london": ("europe/united-kingdom/england/greater-london", (51.470,-0.175,51.535,-0.055)),
    "tashkent": ("asia/uzbekistan", (41.282,69.222,41.340,69.314))}
KINDS = {"residential","tertiary","secondary","primary","trunk","motorway"}

def process(city):
    region,bounds = SOURCES[city]
    slug = region.split("/")[-1]
    url = f"https://download.geofabrik.de/{region}/{slug}-261214.osm.pbf"
    file = ROOT.parent/".cache"/(city+".osm.pbf")
    if not file.exists() or file.stat().st_size == 0:
        file.parent.mkdir(exist_ok=True)
        with requests.get(url,stream=True,timeout=(30,180)) as r:
            r.raise_for_status()
            with file.open("wb") as f:
                for block in r.iter_content(1<<20): f.write(block)
    s,w,n,e = bounds
    def inside(lat,lon):
        return s-.006<=lat<=n+.006 and w-.011<=lon<=e+.011
    paths, labels, pois, relation_pois = [], {}, {}, []
    ways={}
    for obj in osmium.FileProcessor(str(file)).with_locations():
        amenity=obj.tags.get("amenity")
        is_poi=amenity in ("hospital","school")
        if obj.is_node():
            if is_poi and inside(obj.location.lat,obj.location.lon):
                pois[("n",obj.id)]=[obj.location.lat,obj.location.lon,amenity,obj.tags.get("name","")]
            continue
        if obj.is_relation():
            if is_poi: relation_pois.append((obj.id,amenity,obj.tags.get("name",""),[m.ref for m in obj.members if m.type=='w']))
            continue
        if not obj.is_way() or not len(obj.nodes): continue
        mid=obj.nodes[len(obj.nodes)//2].location
        if not mid.valid() or not inside(mid.lat,mid.lon): continue
        ways[obj.id]=(mid.lat,mid.lon)
        kind=obj.tags.get("highway")
        if kind not in KINDS:
            if obj.tags.get("natural")=="water": kind="water"
            elif obj.tags.get("waterway") in ("river","canal"): kind="river"
            elif obj.tags.get("leisure")=="park": kind="park"
            else: kind=None
        if not kind and not is_poi: continue
        coords=[(p.lon,p.lat) for p in obj.nodes if p.location.valid()]
        if len(coords)<2: continue
        line=LineString(coords)
        if is_poi:
            center=line.centroid
            pois[("w",obj.id)]=[center.y,center.x,amenity,obj.tags.get("name","")]
        if kind:
            pts=[[round(x,5),round(y,5)] for x,y in line.simplify(.00006).coords]
            if kind in {"park","water"} and pts[0]!=pts[-1]:continue
            paths.append([kind,pts])
            name=obj.tags.get("name:en") or obj.tags.get("name")
            if kind in ("trunk","primary","secondary","river") and name:
                labels.setdefault(name,[]).append([round(mid.lon,5),round(mid.lat,5)])
    for oid,category,name,members in relation_pois:
        points=[ways[ref] for ref in members if ref in ways]
        if points:
            lat=sum(p[0] for p in points)/len(points); lon=sum(p[1] for p in points)/len(points)
            for ref in members: pois.pop(("w",ref),None)
            pois[("r",oid)]=[lat,lon,category,name]
    # Drop duplicate same-name facility representations within ~110 m.
    dedup=[]
    for lat,lon,kind,name in pois.values():
        if name and any(p[2:]==[kind,name] and abs(p[0]-lat)<.001 and abs(p[1]-lon)<.001 for p in dedup):continue
        dedup.append([round(lat,6),round(lon,6),kind,name])
    data=dict(bounds=bounds,source=url,sha256=hashlib.file_digest(file.open("rb"),"sha256").hexdigest(),paths=paths,pois=dedup,
              labels=[[k,*v[len(v)//2]] for k,v in sorted(labels.items(),key=lambda pair:-len(pair[1]))[:130]])
    (ROOT/(city+".json")).write_text(json.dumps(data,ensure_ascii=False,separators=(",",":")),encoding="utf-8")
    print(city,len(paths),len(dedup),flush=True)

if __name__=="__main__":
    for city in SOURCES:process(city)
