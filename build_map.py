"""Run from the data directory after the mapshaper steps in README."""
import json
from pathlib import Path
import shapefile
from shapely import STRtree, from_geojson, get_parts, points

def topology(filename):
    data = json.loads(Path(filename).read_text())
    features = next(iter(data["objects"].values()))["geometries"]
    owners = [[] for _ in data["arcs"]]
    for i, feature in enumerate(features):
        polygons = feature.get("arcs", [])
        if feature["type"] == "Polygon":
            polygons = [polygons]
        for poly in polygons:
            for ring in poly:
                for index in ring:
                    owners[index if index >= 0 else ~index].append(i)
    return data["arcs"], owners, features, data["transform"]

zones, owners, features, _ = topology("zones.json")
names = [f["properties"]["tzid"] for f in features]
borders, countries, _, transform = topology("countries.json")
coast, inland = [], []
for arc, ids in zip(borders, countries):
    (coast if len(ids) == 1 else inland).append(arc)

# Assign the population centres using the original polygons, before simplification.
source = Path("combined-with-oceans.json").read_bytes()
shapes = get_parts(from_geojson(source))
zone_ids = [names.index(f["properties"]["tzid"]) for f in json.loads(source)["features"]]
tree = STRtree(shapes)
cities = [[] for _ in names]
for record in shapefile.Reader("ne_10m_populated_places.shp").records():
    lon, lat = record.LONGITUDE, record.LATITUDE
    matches = tree.query(points(lon,lat), predicate="within")
    if len(matches):
        i = zone_ids[matches[0]]
        if not names[i].startswith("Etc/"):
            cities[i].append([int(record.POP_MAX), round(lon,2), round(lat,2), record.NAME])

# Small inhabited islands and the Nullarbor have few mapped towns.
for zone, lon, lat, town in [
    ("Pacific/Kiritimati", -157.48, 1.98, "Kiritimati"),
    ("Australia/Eucla", 128.89, -31.68, "Eucla"),
    ("Pacific/Marquesas", -140.10, -8.91, "Taiohae"),
    ("Australia/Lord_Howe", 159.08, -31.55, "Lord Howe Island"),
]:
    cities[names.index(zone)].append([1000, lon, lat, town])
places = []
for name, group in zip(names, cities):
    group.sort(reverse=True)
    places.append([[lon, lat, city] for _,lon,lat,city in group[:14]])
print('Cities:',sum(map(len,places)))
print('Time zone edges:', {n:sum(len(l)==n for l in owners) for n in range(5)})
sea = [f["arcs"] if f["type"]=="MultiPolygon" else [f["arcs"]] for f in features if f["properties"]["tzid"].startswith("Etc/GMT")]
data = dict(sea=sea, names=names, places=places, zones=zones, owners=owners, coast=coast, inland=inland, transform=transform)
Path(__file__).with_name("map.js").write_text("const atlas = " + json.dumps(data, separators=(',',':'), ensure_ascii=False) + ";\n")
