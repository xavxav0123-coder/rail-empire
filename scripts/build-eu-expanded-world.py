#!/usr/bin/env python3
"""
Builds expanded European src/config/world.json for Rail Empire (vintage atlas style):
- Preserves ALL 174 existing cities & ALL 16 existing region IDs (reprojected from pre-EU backup!)
- Adds 7 new unlockable international regions:
  1. switzerland_li     (All of Switzerland & Liechtenstein)
  2. west_austria       (Vorarlberg & Tyrol, incl. Innsbruck)
  3. south_germany      (Bavaria / Bayern, incl. Munich & Nuremberg)
  4. north_east_germany (Remaining German Bundesländer, incl. Hamburg, Berlin, Leipzig, Dresden)
  5. central_south_italy (Toscana, Umbria, Marche, Lazio, Abruzzo, Molise, Campania, Puglia -> Rome, Naples, Bari)
  6. north_spain        (Northern half of Spain down to Madrid & Barcelona)
  7. uk_midlands_north  (England north of 52.36°N up to 54.35°N: Birmingham, Manchester, Leeds, Liverpool, York)
- Accurate Natural Earth 50m coastlines, official DE/IT/FR regional polygons, and NE rivers (Elbe, Danube, Ebro, Duero, Tajo, etc.)
- Compact Douglas-Peucker simplification to keep world.json small and fast!
"""
import json
import math
import os

ROOT = "/home/antigravity/rail-empire"
BACKUP_WORLD = "/home/antigravity/rail-empire-backup-before-eu-expand/src/config/world.json"
OUT_WORLD = os.path.join(ROOT, "src/config/world.json")
NE_COUNTRIES = "/tmp/ne-raw/countries_50m.geojson"
NE_RIVERS = "/tmp/ne-raw/rivers_50m.geojson"
DE_STATES = "/tmp/ne-raw/de_states.geojson"
IT_REGIONS = "/tmp/ne-raw/it_regions.geojson"

# Cosine-corrected equirectangular projection centered at lat ~47.2°N (cos(47.2°) ≈ 0.6794)
# lonSpan = 28.2 (-9.6..18.6), latSpan = 14.8 (39.8..54.6) -> ideal ratio 1.295
WIDTH = 2800
HEIGHT = 2160
LON_MIN = -9.6
LON_MAX = 18.6
LAT_MIN = 39.8
LAT_MAX = 54.6
PAD_X = 110
PAD_Y = 85

OLD_WORLD = json.load(open(BACKUP_WORLD))
OLD_PROJ = OLD_WORLD["projection"]
OLD_W = OLD_WORLD["width"]
OLD_H = OLD_WORLD["height"]


def proj(lon: float, lat: float) -> dict:
    x = PAD_X + ((lon - LON_MIN) / (LON_MAX - LON_MIN)) * (WIDTH - 2 * PAD_X)
    y = PAD_Y + ((LAT_MAX - lat) / (LAT_MAX - LAT_MIN)) * (HEIGHT - 2 * PAD_Y)
    return {"x": round(x, 1), "y": round(y, 1)}


def old_xy_to_lonlat(x: float, y: float):
    lon = OLD_PROJ["lonMin"] + ((x - OLD_PROJ["padX"]) / (OLD_W - 2 * OLD_PROJ["padX"])) * (
        OLD_PROJ["lonMax"] - OLD_PROJ["lonMin"]
    )
    lat = OLD_PROJ["latMax"] - ((y - OLD_PROJ["padY"]) / (OLD_H - 2 * OLD_PROJ["padY"])) * (
        OLD_PROJ["latMax"] - OLD_PROJ["latMin"]
    )
    return lon, lat


def reproject_old_xy(x: float, y: float) -> dict:
    lon, lat = old_xy_to_lonlat(x, y)
    return proj(lon, lat)


def dp_simplify(pts, eps):
    """Douglas-Peucker simplification on list of (lon, lat) tuples."""
    if len(pts) <= 3:
        return pts
    ax, ay = pts[0]
    bx, by = pts[-1]
    dx, dy = bx - ax, by - ay
    dlen = math.hypot(dx, dy)
    best_i, best_d = 0, -1.0
    for i in range(1, len(pts) - 1):
        px, py = pts[i]
        if dlen < 1e-12:
            d = math.hypot(px - ax, py - ay)
        else:
            d = abs(dy * px - dx * py + bx * ay - by * ax) / dlen
        if d > best_d:
            best_d = d
            best_i = i
    if best_d > eps:
        left = dp_simplify(pts[: best_i + 1], eps)
        right = dp_simplify(pts[best_i:], eps)
        return left[:-1] + right
    return [pts[0], pts[-1]]


def clip_poly_halfplane(ring, inside_fn, intersect_fn):
    if not ring:
        return []
    out = []
    n = len(ring)
    for i in range(n):
        cur = ring[i]
        nxt = ring[(i + 1) % n]
        c_in = inside_fn(cur)
        n_in = inside_fn(nxt)
        if c_in and n_in:
            out.append(nxt)
        elif c_in and not n_in:
            out.append(intersect_fn(cur, nxt))
        elif not c_in and n_in:
            out.append(intersect_fn(cur, nxt))
            out.append(nxt)
    return out


def clip_bbox(ring, min_lon, min_lat, max_lon, max_lat):
    r = list(ring)
    if len(r) > 2 and r[0] == r[-1]:
        r = r[:-1]

    def clip_lon_min(p): return p[0] >= min_lon
    def int_lon_min(a, b):
        t = (min_lon - a[0]) / (b[0] - a[0] + 1e-15)
        return (min_lon, a[1] + t * (b[1] - a[1]))

    def clip_lon_max(p): return p[0] <= max_lon
    def int_lon_max(a, b):
        t = (max_lon - a[0]) / (b[0] - a[0] + 1e-15)
        return (max_lon, a[1] + t * (b[1] - a[1]))

    def clip_lat_min(p): return p[1] >= min_lat
    def int_lat_min(a, b):
        t = (min_lat - a[1]) / (b[1] - a[1] + 1e-15)
        return (a[0] + t * (b[0] - a[0]), min_lat)

    def clip_lat_max(p): return p[1] <= max_lat
    def int_lat_max(a, b):
        t = (max_lat - a[1]) / (b[1] - a[1] + 1e-15)
        return (a[0] + t * (b[0] - a[0]), max_lat)

    for inf, intf in [
        (clip_lon_min, int_lon_min),
        (clip_lon_max, int_lon_max),
        (clip_lat_min, int_lat_min),
        (clip_lat_max, int_lat_max),
    ]:
        r = clip_poly_halfplane(r, inf, intf)
        if len(r) < 3:
            return []
    return r


def clip_line_to_bbox(coords, min_lon, min_lat, max_lon, max_lat):
    segs = []
    cur = []
    for p in coords:
        lon, lat = p[0], p[1]
        if min_lon - 0.5 <= lon <= max_lon + 0.5 and min_lat - 0.5 <= lat <= max_lat + 0.5:
            cur.append((lon, lat))
        else:
            if len(cur) >= 2:
                segs.append(cur)
            cur = []
    if len(cur) >= 2:
        segs.append(cur)
    return segs


def poly_area_ll(ring):
    s = 0.0
    for i in range(len(ring)):
        x1, y1 = ring[i]
        x2, y2 = ring[(i + 1) % len(ring)]
        s += x1 * y2 - x2 * y1
    return abs(s) * 0.5


def poly_centroid_ll(ring):
    if not ring:
        return (0.0, 0.0)
    return (sum(p[0] for p in ring) / len(ring), sum(p[1] for p in ring) / len(ring))


def geom_to_outer_rings(geom):
    if not geom:
        return []
    gt = geom["type"]
    if gt == "Polygon":
        return [[(p[0], p[1]) for p in geom["coordinates"][0]]]
    elif gt == "MultiPolygon":
        return [[(p[0], p[1]) for p in poly[0]] for poly in geom["coordinates"]]
    return []


def ring_to_xy(ring, eps=0.028, min_area=0.015, bbox=None):
    min_lon, min_lat, max_lon, max_lat = bbox or (LON_MIN - 0.4, LAT_MIN - 0.4, LON_MAX + 0.4, LAT_MAX + 0.4)
    clipped = clip_bbox(ring, min_lon, min_lat, max_lon, max_lat)
    if len(clipped) < 3 or poly_area_ll(clipped) < min_area:
        return None
    simp = dp_simplify(clipped + [clipped[0]], eps)[:-1]
    if len(simp) < 3:
        simp = clipped
    return [proj(p[0], p[1]) for p in simp]


def point_in_poly(x, y, poly):
    inside = False
    j = len(poly) - 1
    for i in range(len(poly)):
        xi, yi = poly[i]["x"], poly[i]["y"]
        xj, yj = poly[j]["x"], poly[j]["y"]
        if ((yi > y) != (yj > y)) and (x < (xj - xi) * (y - yi) / ((yj - yi) or 1e-12) + xi):
            inside = not inside
        j = i
    return inside


def binary_int(a, b, inside_fn):
    lo, hi = 0.0, 1.0
    a_in = inside_fn(a)
    for _ in range(18):
        mid = (lo + hi) * 0.5
        mp = (a[0] + (b[0] - a[0]) * mid, a[1] + (b[1] - a[1]) * mid)
        if inside_fn(mp) == a_in:
            lo = mid
        else:
            hi = mid
    t = (lo + hi) * 0.5
    return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)


# Load raw datasets
countries_gj = json.load(open(NE_COUNTRIES))
rivers_gj = json.load(open(NE_RIVERS))
de_gj = json.load(open(DE_STATES))
it_gj = json.load(open(IT_REGIONS))
by_admin = {f["properties"]["ADMIN"]: f for f in countries_gj["features"]}

# 1. Reproject ALL 16 existing continents & landmasses cleanly
continents = []
landmasses = []
for c in OLD_WORLD["continents"]:
    nc = dict(c)
    nc["labelPos"] = reproject_old_xy(c["labelPos"]["x"], c["labelPos"]["y"])
    nc["polygons"] = [
        [reproject_old_xy(pt["x"], pt["y"]) for pt in poly]
        for poly in c["polygons"]
    ]
    continents.append(nc)

for lm in OLD_WORLD["landmasses"]:
    landmasses.append([reproject_old_xy(pt["x"], pt["y"]) for pt in lm])

# Helper to add new region + outer landmass
def add_region(rid, name, country_code, cash, rp, min_cities, desc, label_ll, polys_xy, unlock_tech_id=None, add_to_land=True):
    entry = {
        "id": rid,
        "name": name,
        "countryCode": country_code,
        "isInternational": True,
        "lockedByDefault": True,
        "unlockCostCash": cash,
        "unlockCostRp": rp,
        "unlockMinCities": min_cities,
        "description": desc,
        "labelPos": proj(label_ll[0], label_ll[1]),
        "polygons": polys_xy,
    }
    if unlock_tech_id:
        entry["unlockTechId"] = unlock_tech_id
    continents.append(entry)
    if add_to_land:
        for p in polys_xy:
            landmasses.append(p)

# --- NEW REGION 1: Switzerland & Liechtenstein ---
ch_li_polys = []
for r in geom_to_outer_rings(by_admin["Switzerland"]["geometry"]):
    xy = ring_to_xy(r, eps=0.022, min_area=0.008)
    if xy:
        ch_li_polys.append(xy)
for r in geom_to_outer_rings(by_admin["Liechtenstein"]["geometry"]):
    # Keep tiny Liechtenstein intact with fine eps & tiny min_area
    xy = ring_to_xy(r, eps=0.004, min_area=0.0002)
    if xy:
        ch_li_polys.append(xy)
add_region(
    "switzerland_li",
    "Switzerland & Liechtenstein",
    "CH",
    75000,
    25,
    4,
    "Cross the Alps via the Gotthard & Simplon corridors: Geneva, Bern, Zurich, Basel, Lugano, and Vaduz.",
    (8.15, 46.82),
    ch_li_polys,
)

# --- NEW REGION 2: Western Austria (Vorarlberg & Tyrol incl. Innsbruck) ---
at_west_polys = []
for r in geom_to_outer_rings(by_admin["Austria"]["geometry"]):
    xy = ring_to_xy(r, eps=0.022, min_area=0.005, bbox=(9.4, 46.7, 12.68, 47.95))
    if xy:
        at_west_polys.append(xy)
add_region(
    "west_austria",
    "Western Austria (Tyrol)",
    "AT",
    90000,
    35,
    5,
    "Link Arlberg & Brenner Alpine lines across Vorarlberg and Tyrol: Bregenz, Feldkirch, Innsbruck, and Kufstein.",
    (10.85, 47.25),
    at_west_polys,
)

# --- NEW REGION 3: Southern Germany (Bavaria / Bayern) ---
bavaria_polys = []
for feat in de_gj["features"]:
    if feat["properties"]["name"] == "Bayern":
        for r in geom_to_outer_rings(feat["geometry"]):
            xy = ring_to_xy(r, eps=0.026, min_area=0.01)
            if xy:
                bavaria_polys.append(xy)
add_region(
    "south_germany",
    "Southern Germany (Bavaria)",
    "DE",
    105000,
    40,
    5,
    "Expand east into Bavaria: Munich, Nuremberg, Augsburg, Würzburg, Regensburg, and the Alpine gateway.",
    (11.35, 48.88),
    bavaria_polys,
)

# --- NEW REGION 4: Northern & Eastern Germany ---
NE_DE_STATES = [
    "Niedersachsen",
    "Bremen",
    "Hamburg",
    "Schleswig-Holstein",
    "Mecklenburg-Vorpommern",
    "Brandenburg",
    "Berlin",
    "Sachsen-Anhalt",
    "Sachsen",
    "Thüringen",
]
ne_de_polys = []
for feat in de_gj["features"]:
    if feat["properties"]["name"] in NE_DE_STATES:
        for r in geom_to_outer_rings(feat["geometry"]):
            xy = ring_to_xy(r, eps=0.028, min_area=0.008)
            if xy:
                ne_de_polys.append(xy)
add_region(
    "north_east_germany",
    "Northern & Eastern Germany",
    "DE",
    130000,
    50,
    6,
    "Complete the German high-speed spine from Hanover and Bremen to Hamburg, Berlin, Leipzig, and Dresden.",
    (11.4, 52.35),
    ne_de_polys,
)

# --- NEW REGION 5: Central & Southern Italy (down to Naples & Bari) ---
CS_IT_REGIONS = [
    "Toscana",
    "Umbria",
    "Marche",
    "Lazio",
    "Abruzzo",
    "Molise",
    "Campania",
    "Puglia",
]
cs_it_polys = []
for feat in it_gj["features"]:
    if feat["properties"]["reg_name"] in CS_IT_REGIONS:
        for r in geom_to_outer_rings(feat["geometry"]):
            xy = ring_to_xy(r, eps=0.026, min_area=0.01)
            if xy:
                cs_it_polys.append(xy)
add_region(
    "central_south_italy",
    "Central & Southern Italy",
    "IT",
    120000,
    45,
    6,
    "Ride the Direttissima & AV spine south through Florence, Rome, and Naples across to Foggia and Bari.",
    (13.25, 42.6),
    cs_it_polys,
)

# --- NEW REGION 6: Northern Spain (down to Madrid & Barcelona) ---
es_north_polys = []
for r in geom_to_outer_rings(by_admin["Spain"]["geometry"]):
    cx, cy = poly_centroid_ll(r)
    # Exclude Canary Islands & Balearics (only Iberian mainland!)
    if cx < -10.0 or cx > 3.5 or cy < 35.0:
        continue
    xy = ring_to_xy(r, eps=0.028, min_area=0.02, bbox=(-9.5, 39.85, 3.4, 44.0))
    if xy:
        es_north_polys.append(xy)
add_region(
    "north_spain",
    "Northern Spain",
    "ES",
    125000,
    48,
    6,
    "Cross the Pyrenees to Barcelona, Zaragoza, Bilbao, Santiago, and the capital hub at Madrid.",
    (-3.75, 41.85),
    es_north_polys,
)

# --- NEW REGION 7: UK Midlands & North (Birmingham, Manchester, Leeds) ---
uk_mid_polys = []
for r in geom_to_outer_rings(by_admin["United Kingdom"]["geometry"]):
    cx, cy = poly_centroid_ll(r)
    if cy < 49.5 or cy > 59.5 or cx < -6.5 or cx > 2.5:
        continue
    clipped = clip_bbox(r, -5.6, 52.36, 2.2, 54.35)
    if len(clipped) < 3:
        continue

    def not_wales_north(p):
        lon, lat = p
        # Matches south_england cutoff (-2.68 - (52.36-51.36)*0.25 = -2.93) seamlessly!
        return lon >= (-2.93 - (lat - 52.36) * 0.16)

    clipped = clip_poly_halfplane(clipped, not_wales_north, lambda a, b: binary_int(a, b, not_wales_north))
    if len(clipped) >= 3 and poly_area_ll(clipped) >= 0.015:
        simp = dp_simplify(clipped + [clipped[0]], 0.024)[:-1]
        if len(simp) < 3:
            simp = clipped
        uk_mid_polys.append([proj(p[0], p[1]) for p in simp])

add_region(
    "uk_midlands_north",
    "UK Midlands & North",
    "GB",
    135000,
    52,
    7,
    "Extend north from London along the West & East Coast main lines to Birmingham, Manchester, Liverpool, and Leeds.",
    (-1.45, 53.35),
    uk_mid_polys,
    unlock_tech_id="channel_tunnel_link",
)

# 2. Neighboring Countries (muted parchment silhouettes for unplayable remainders + neighbors)
NEIGHBOR_SPECS = [
    ("United Kingdom", "uk", None, None, 0.03),
    ("Ireland", "ireland", "Ireland", (-7.9, 53.1), 0.032),
    ("Belgium", "belgium", "Belgium", (4.55, 50.62), 0.022),
    ("Netherlands", "netherlands", "Netherlands", (5.45, 52.2), 0.024),
    ("Luxembourg", "luxembourg", "Lux.", (6.12, 49.8), 0.015),
    ("Denmark", "denmark", "Denmark", (9.4, 54.42), 0.03),
    ("Poland", "poland", "Poland", (16.4, 52.2), 0.034),
    ("Czechia", "czechia", "Czechia", (15.1, 49.85), 0.03),
    ("Slovakia", "slovakia", "Slovakia", (17.8, 48.65), 0.03),
    ("Hungary", "hungary", "Hungary", (17.7, 47.0), 0.032),
    ("Austria", "austria", "Austria", (14.6, 47.5), 0.028),
    ("Slovenia", "slovenia", "Slovenia", (14.6, 46.15), 0.024),
    ("Croatia", "croatia", "Croatia", (15.6, 45.25), 0.03),
    ("Bosnia and Herzegovina", "bosnia", "Bosnia", (17.4, 44.3), 0.03),
    ("Italy", "italy_bg", None, None, 0.03),
    ("Spain", "spain", None, None, 0.032),
    ("Portugal", "portugal", "Portugal", (-8.1, 40.9), 0.028),
    ("Andorra", "andorra", "Andorra", (1.55, 42.54), 0.015),
    ("Monaco", "monaco", None, None, 0.01),
    ("San Marino", "san_marino", None, None, 0.01),
]
neighbors = []
for admin_name, nid, label, lpos_ll, eps in NEIGHBOR_SPECS:
    feat = by_admin.get(admin_name)
    if not feat:
        continue
    polys = []
    for r in geom_to_outer_rings(feat["geometry"]):
        cx, cy = poly_centroid_ll(r)
        if nid == "spain" and (cx < -10.0 or cx > 4.5 or cy < 35.0):
            continue
        if nid == "portugal" and cx < -10.0:
            continue
        min_a = 0.0004 if nid in ("luxembourg", "andorra", "monaco", "san_marino") else 0.012
        xy = ring_to_xy(r, eps=eps, min_area=min_a)
        if xy:
            polys.append(xy)
    if polys:
        nb = {"id": nid, "name": label or "", "labelPos": proj(lpos_ll[0], lpos_ll[1]) if lpos_ll else {"x": -9999, "y": -9999}, "polygons": polys}
        neighbors.append(nb)

# 3. Rivers: keep existing NE + handcrafted rivers, reprojecting cleanly, plus major new EU rivers!
rivers = []
NE_RIVER_MAP = {
    "Seine": ("seine", "Seine", 3.4),
    "Loire": ("loire", "Loire", 3.4),
    "Rhône": ("rhone", "Rhône", 3.5),
    "Garonne": ("garonne", "Garonne", 2.8),
    "Rhine": ("rhin", "Rhin / Rhine", 3.8),
    "Thames": ("thames", "Thames", 2.8),
    "Po": ("po", "Po", 3.5),
    "Elbe": ("elbe", "Elbe", 3.4),
    "Danube": ("danube", "Danube", 3.6),
    "Donau": ("danube", "Danube", 3.6),
    "Ebro": ("ebro", "Ebro", 3.0),
    "Duero": ("duero", "Duero", 2.8),
    "Tajo": ("tajo", "Tajo", 2.9),
}
found_ne_rivers = set()
for feat in rivers_gj["features"]:
    nm = feat["properties"].get("name")
    if nm not in NE_RIVER_MAP:
        continue
    geom = feat["geometry"]
    lines = [geom["coordinates"]] if geom["type"] == "LineString" else geom["coordinates"] if geom["type"] == "MultiLineString" else []
    rid, rname, rw = NE_RIVER_MAP[nm]
    best_seg = []
    for ln in lines:
        for seg in clip_line_to_bbox(ln, LON_MIN, LAT_MIN, LON_MAX, LAT_MAX):
            if len(seg) > len(best_seg):
                best_seg = seg
    if len(best_seg) >= 2:
        if rid in found_ne_rivers:
            existing = next(r for r in rivers if r["id"] == rid)
            if len(best_seg) > len(existing["points"]):
                simp = dp_simplify(best_seg, 0.025)
                existing["points"] = [proj(p[0], p[1]) for p in simp]
        else:
            found_ne_rivers.add(rid)
            simp = dp_simplify(best_seg, 0.025)
            rivers.append({
                "id": rid,
                "name": rname,
                "points": [proj(p[0], p[1]) for p in simp],
                "width": rw,
            })

for r in OLD_WORLD["rivers"]:
    if r["id"] in found_ne_rivers or any(x["id"] == r["id"] for x in rivers):
        continue
    rivers.append({
        "id": r["id"],
        "name": r["name"],
        "points": [reproject_old_xy(p["x"], p["y"]) for p in r["points"]],
        "width": r["width"],
    })

EXTRA_RIVERS = [
    ("tiber", "Tiber", 2.4, [(12.08, 43.78), (12.22, 43.15), (12.40, 42.68), (12.60, 42.18), (12.48, 41.90), (12.25, 41.73)]),
    ("arno", "Arno", 2.1, [(11.75, 43.78), (11.52, 43.72), (11.25, 43.77), (10.85, 43.69), (10.30, 43.68)]),
    ("inn", "Inn", 2.3, [(9.75, 46.46), (10.55, 47.06), (11.05, 47.27), (11.39, 47.27), (12.17, 47.58), (12.75, 48.22), (13.45, 48.57)]),
    ("weser", "Weser", 2.4, [(9.65, 51.42), (9.35, 52.10), (8.92, 52.28), (9.02, 52.68), (8.80, 53.08), (8.56, 53.55)]),
    ("trent", "Trent", 2.1, [(-2.18, 53.01), (-1.75, 52.81), (-1.15, 52.95), (-0.80, 53.08), (-0.75, 53.65)]),
]
for rid, rname, rw, pts_ll in EXTRA_RIVERS:
    if any(x["id"] == rid for x in rivers):
        continue
    rivers.append({
        "id": rid,
        "name": rname,
        "points": [proj(p[0], p[1]) for p in pts_ll],
        "width": rw,
    })

# 4. Biomes: reproject existing biomes + add Iberian, Alpine, Bavarian/Tyrol, Apennines, Pennines, Harz
biomes = []
scale_x = (WIDTH - 2 * PAD_X) / (OLD_W - 2 * PAD_X) * ((OLD_PROJ["lonMax"] - OLD_PROJ["lonMin"]) / (LON_MAX - LON_MIN))
scale_y = (HEIGHT - 2 * PAD_Y) / (OLD_H - 2 * PAD_Y) * ((OLD_PROJ["latMax"] - OLD_PROJ["latMin"]) / (LAT_MAX - LAT_MIN))
for b in OLD_WORLD["biomes"]:
    p = reproject_old_xy(b["x"], b["y"])
    biomes.append({
        "type": b["type"],
        "x": p["x"],
        "y": p["y"],
        "rx": round(b["rx"] * scale_x, 1),
        "ry": round(b["ry"] * scale_y, 1),
        **({"strength": b["strength"]} if "strength" in b else {}),
    })

EXTRA_BIOMES = [
    # Pyrenees & Cantabrian Mountains
    ("mountain", -0.8, 42.65, 118, 38, 1.1),
    ("mountain", -4.8, 43.05, 125, 34, 0.95),
    # Iberian System & Sierra de Guadarrama
    ("mountain", -2.35, 40.95, 76, 48, 0.85),
    ("mountain", -4.05, 40.82, 58, 28, 0.8),
    # Central & Southern Apennines
    ("mountain", 11.4, 43.75, 65, 42, 0.88),
    ("mountain", 13.45, 42.35, 72, 65, 1.05),
    ("mountain", 14.55, 41.35, 68, 48, 0.92),
    # Tyrol / Bavarian Alps
    ("mountain", 10.65, 47.18, 86, 42, 1.18),
    ("mountain", 12.15, 47.32, 82, 42, 1.12),
    # Pennines & Peak District (UK North)
    ("mountain", -1.95, 53.62, 42, 65, 0.78),
    # Harz & Bavarian Forest & Thuringian Forest
    ("forest", 10.65, 51.78, 52, 34, 0.88),
    ("forest", 10.8, 50.65, 62, 38, 0.86),
    ("forest", 13.15, 49.05, 55, 42, 0.9),
    ("forest", 12.9, 53.35, 82, 48, 0.82),
    # Tuscany / Umbria hills (light forest)
    ("forest", 11.3, 43.25, 48, 42, 0.74),
    # Meseta dry plateau (desert-ish arid scrub feel in Spain)
    ("desert", -3.9, 41.55, 95, 48, 0.55),
]
for bt, lon, lat, rx, ry, st in EXTRA_BIOMES:
    p = proj(lon, lat)
    biomes.append({"type": bt, "x": p["x"], "y": p["y"], "rx": rx, "ry": ry, "strength": st})

# 5. Cities: preserve ALL 174 existing cities untouched (exact IDs & metadata!)
cities = []
existing_ids = set()
existing_names = set()
for c in OLD_WORLD["cities"]:
    nc = dict(c)
    p = proj(c["lon"], c["lat"])
    nc["x"] = p["x"]
    nc["y"] = p["y"]
    cities.append(nc)
    existing_ids.add(c["id"])
    existing_names.add(c["name"].lower())


def add_city(cid, name, country, continent, lon, lat, pop, prosp, coastal=False, is_hub=False):
    if cid in existing_ids or name.lower() in existing_names:
        return
    p = proj(lon, lat)
    entry = {
        "id": cid,
        "name": name,
        "country": country,
        "continent": continent,
        "x": p["x"],
        "y": p["y"],
        "lon": lon,
        "lat": lat,
        "population": pop,
        "prosperity": prosp,
    }
    if coastal:
        entry["coastal"] = True
    if is_hub:
        entry["isHub"] = True
    cities.append(entry)
    existing_ids.add(cid)
    existing_names.add(name.lower())


# Switzerland & Liechtenstein (12 cities)
CH_CITIES = [
    ("zurich", "Zurich", "Zurich · Switzerland", "switzerland_li", 8.5417, 47.3769, 1.42, 1.42, False, True),
    ("geneva", "Geneva", "Geneva · Switzerland", "switzerland_li", 6.1432, 46.2044, 0.62, 1.38, False, True),
    ("basel", "Basel", "Basel · Switzerland", "switzerland_li", 7.5886, 47.5596, 0.56, 1.34, False, True),
    ("bern", "Bern", "Bern · Switzerland", "switzerland_li", 7.4474, 46.9480, 0.44, 1.32, False, True),
    ("lausanne", "Lausanne", "Vaud · Switzerland", "switzerland_li", 6.6323, 46.5197, 0.43, 1.28, False, False),
    ("lucerne", "Lucerne", "Lucerne · Switzerland", "switzerland_li", 8.3093, 47.0502, 0.24, 1.24, False, False),
    ("lugano", "Lugano", "Ticino · Switzerland", "switzerland_li", 8.9511, 46.0037, 0.16, 1.26, False, False),
    ("st_gallen", "St. Gallen", "St. Gallen · Switzerland", "switzerland_li", 9.3767, 47.4245, 0.17, 1.20, False, False),
    ("winterthur", "Winterthur", "Zurich · Switzerland", "switzerland_li", 8.7241, 47.4988, 0.15, 1.24, False, False),
    ("interlaken", "Interlaken", "Bern · Switzerland", "switzerland_li", 7.8632, 46.6863, 0.06, 1.30, False, False),
    ("chur", "Chur", "Graubünden · Switzerland", "switzerland_li", 9.5329, 46.8499, 0.07, 1.16, False, False),
    ("vaduz", "Vaduz", "Liechtenstein", "switzerland_li", 9.5215, 47.1410, 0.04, 1.36, False, False),
]
for args in CH_CITIES:
    add_city(*args)

# Western Austria — Vorarlberg & Tyrol (6 cities)
AT_CITIES = [
    ("innsbruck", "Innsbruck", "Tyrol · Austria", "west_austria", 11.4041, 47.2692, 0.31, 1.26, False, True),
    ("bregenz", "Bregenz", "Vorarlberg · Austria", "west_austria", 9.7471, 47.5031, 0.13, 1.18, False, False),
    ("feldkirch", "Feldkirch", "Vorarlberg · Austria", "west_austria", 9.5982, 47.2331, 0.10, 1.16, False, False),
    ("landeck", "Landeck", "Tyrol · Austria", "west_austria", 10.5656, 47.1404, 0.05, 1.10, False, False),
    ("st_anton", "St. Anton", "Tyrol · Austria", "west_austria", 10.2683, 47.1296, 0.03, 1.22, False, False),
    ("kufstein", "Kufstein", "Tyrol · Austria", "west_austria", 12.1695, 47.5831, 0.06, 1.14, False, False),
]
for args in AT_CITIES:
    add_city(*args)

# Southern Germany — Bavaria (11 cities)
DE_SOUTH_CITIES = [
    ("munich", "Munich", "Bayern · Germany", "south_germany", 11.5820, 48.1351, 2.95, 1.36, False, True),
    ("nuremberg", "Nuremberg", "Bayern · Germany", "south_germany", 11.0767, 49.4521, 1.35, 1.22, False, True),
    ("augsburg", "Augsburg", "Bayern · Germany", "south_germany", 10.8978, 48.3705, 0.68, 1.18, False, False),
    ("regensburg", "Regensburg", "Bayern · Germany", "south_germany", 12.1016, 49.0134, 0.36, 1.15, False, False),
    ("wurzburg", "Würzburg", "Bayern · Germany", "south_germany", 9.9534, 49.7913, 0.32, 1.16, False, False),
    ("ingolstadt", "Ingolstadt", "Bayern · Germany", "south_germany", 11.4258, 48.7665, 0.28, 1.22, False, False),
    ("bamberg", "Bamberg", "Bayern · Germany", "south_germany", 10.8978, 49.8988, 0.19, 1.14, False, False),
    ("rosenheim", "Rosenheim", "Bayern · Germany", "south_germany", 12.1289, 47.8561, 0.14, 1.12, False, False),
    ("kempten", "Kempten", "Bayern · Germany", "south_germany", 10.3139, 47.7286, 0.12, 1.10, False, False),
    ("lindau", "Lindau", "Bayern · Germany", "south_germany", 9.6836, 47.5459, 0.06, 1.14, False, False),
    ("passau", "Passau", "Bayern · Germany", "south_germany", 13.4319, 48.5667, 0.11, 1.10, False, False),
]
for args in DE_SOUTH_CITIES:
    add_city(*args)

# Northern & Eastern Germany (16 cities)
DE_NE_CITIES = [
    ("berlin", "Berlin", "Berlin · Germany", "north_east_germany", 13.4050, 52.5200, 4.65, 1.28, False, True),
    ("hamburg", "Hamburg", "Hamburg · Germany", "north_east_germany", 9.9937, 53.5511, 2.85, 1.30, True, True),
    ("hanover", "Hanover", "Niedersachsen · Germany", "north_east_germany", 9.7320, 52.3759, 1.15, 1.20, False, True),
    ("bremen", "Bremen", "Bremen · Germany", "north_east_germany", 8.8017, 53.0793, 0.78, 1.14, True, False),
    ("leipzig", "Leipzig", "Sachsen · Germany", "north_east_germany", 12.3731, 51.3397, 1.05, 1.16, False, True),
    ("dresden", "Dresden", "Sachsen · Germany", "north_east_germany", 13.7373, 51.0504, 0.88, 1.15, False, False),
    ("magdeburg", "Magdeburg", "Sachsen-Anhalt · Germany", "north_east_germany", 11.6276, 52.1205, 0.38, 1.06, False, False),
    ("erfurt", "Erfurt", "Thüringen · Germany", "north_east_germany", 11.0299, 50.9848, 0.36, 1.10, False, False),
    ("braunschweig", "Braunschweig", "Niedersachsen · Germany", "north_east_germany", 10.5268, 52.2689, 0.44, 1.12, False, False),
    ("gottingen", "Göttingen", "Niedersachsen · Germany", "north_east_germany", 9.9158, 51.5413, 0.24, 1.12, False, False),
    ("wolfsburg", "Wolfsburg", "Niedersachsen · Germany", "north_east_germany", 10.7865, 52.4227, 0.22, 1.20, False, False),
    ("osnabruck", "Osnabrück", "Niedersachsen · Germany", "north_east_germany", 8.0472, 52.2799, 0.34, 1.10, False, False),
    ("lubeck", "Lübeck", "Schleswig-H. · Germany", "north_east_germany", 10.6866, 53.8655, 0.32, 1.12, True, False),
    ("kiel", "Kiel", "Schleswig-H. · Germany", "north_east_germany", 10.1228, 54.3233, 0.38, 1.10, True, False),
    ("rostock", "Rostock", "Mecklenburg-VP · Germany", "north_east_germany", 12.0991, 54.0924, 0.29, 1.06, True, False),
    ("potsdam", "Potsdam", "Brandenburg · Germany", "north_east_germany", 13.0645, 52.3906, 0.28, 1.18, False, False),
]
for args in DE_NE_CITIES:
    add_city(*args)

# Central & Southern Italy (15 cities down to Naples & Bari)
IT_CS_CITIES = [
    ("rome", "Rome", "Lazio · Italy", "central_south_italy", 12.4964, 41.9028, 4.35, 1.28, False, True),
    ("naples", "Naples", "Campania · Italy", "central_south_italy", 14.2681, 40.8518, 3.05, 1.10, True, True),
    ("bari", "Bari", "Puglia · Italy", "central_south_italy", 16.8719, 41.1171, 0.78, 1.08, True, True),
    ("florence", "Florence", "Toscana · Italy", "central_south_italy", 11.2558, 43.7696, 1.02, 1.28, False, True),
    ("pisa", "Pisa", "Toscana · Italy", "central_south_italy", 10.4017, 43.7228, 0.22, 1.16, True, False),
    ("livorno", "Livorno", "Toscana · Italy", "central_south_italy", 10.3106, 43.5485, 0.28, 1.08, True, False),
    ("siena", "Siena", "Toscana · Italy", "central_south_italy", 11.3308, 43.3188, 0.14, 1.18, False, False),
    ("perugia", "Perugia", "Umbria · Italy", "central_south_italy", 12.3908, 43.1107, 0.26, 1.12, False, False),
    ("ancona", "Ancona", "Marche · Italy", "central_south_italy", 13.5189, 43.6158, 0.24, 1.06, True, False),
    ("civitavecchia", "Civitavecchia", "Lazio · Italy", "central_south_italy", 11.7939, 42.0924, 0.12, 1.04, True, False),
    ("laquila", "L'Aquila", "Abruzzo · Italy", "central_south_italy", 13.3995, 42.3498, 0.12, 1.02, False, False),
    ("pescara", "Pescara", "Abruzzo · Italy", "central_south_italy", 14.2030, 42.4618, 0.29, 1.08, True, False),
    ("caserta", "Caserta", "Campania · Italy", "central_south_italy", 14.3324, 41.0732, 0.18, 1.04, False, False),
    ("salerno", "Salerno", "Campania · Italy", "central_south_italy", 14.7681, 40.6824, 0.34, 1.08, True, False),
    ("foggia", "Foggia", "Puglia · Italy", "central_south_italy", 15.5446, 41.4622, 0.26, 0.98, False, False),
]
for args in IT_CS_CITIES:
    add_city(*args)

# Northern Spain (20 cities down to Madrid & Barcelona)
ES_CITIES = [
    ("madrid", "Madrid", "Madrid · Spain", "north_spain", -3.7038, 40.4168, 6.75, 1.32, False, True),
    ("barcelona", "Barcelona", "Catalonia · Spain", "north_spain", 2.1734, 41.3874, 5.55, 1.34, True, True),
    ("zaragoza", "Zaragoza", "Aragon · Spain", "north_spain", -0.8891, 41.6488, 0.88, 1.12, False, True),
    ("bilbao", "Bilbao", "Basque Country · Spain", "north_spain", -2.9350, 43.2630, 1.05, 1.22, True, True),
    ("san_sebastian", "San Sebastián", "Basque Country · Spain", "north_spain", -1.9812, 43.3183, 0.42, 1.24, True, False),
    ("pamplona", "Pamplona", "Navarre · Spain", "north_spain", -1.6458, 42.8125, 0.36, 1.14, False, False),
    ("logrono", "Logroño", "La Rioja · Spain", "north_spain", -2.4449, 42.4627, 0.22, 1.08, False, False),
    ("burgos", "Burgos", "Castile · Spain", "north_spain", -3.6969, 42.3440, 0.24, 1.08, False, False),
    ("valladolid", "Valladolid", "Castile · Spain", "north_spain", -4.7245, 41.6523, 0.42, 1.10, False, False),
    ("leon", "León", "Castile · Spain", "north_spain", -5.5671, 42.5987, 0.22, 1.02, False, False),
    ("salamanca", "Salamanca", "Castile · Spain", "north_spain", -5.6635, 40.9701, 0.24, 1.06, False, False),
    ("segovia", "Segovia", "Castile · Spain", "north_spain", -4.1184, 40.9429, 0.14, 1.12, False, False),
    ("oviedo", "Oviedo", "Asturias · Spain", "north_spain", -5.8494, 43.3619, 0.32, 1.06, False, False),
    ("gijon", "Gijón", "Asturias · Spain", "north_spain", -5.6611, 43.5322, 0.34, 1.06, True, False),
    ("santander", "Santander", "Cantabria · Spain", "north_spain", -3.8099, 43.4623, 0.28, 1.10, True, False),
    ("a_coruna", "A Coruña", "Galicia · Spain", "north_spain", -8.4115, 43.3623, 0.42, 1.08, True, False),
    ("santiago", "Santiago", "Galicia · Spain", "north_spain", -8.5448, 42.8782, 0.22, 1.14, False, False),
    ("vigo", "Vigo", "Galicia · Spain", "north_spain", -8.7207, 42.2406, 0.48, 1.08, True, False),
    ("girona", "Girona", "Catalonia · Spain", "north_spain", 2.8214, 41.9794, 0.26, 1.14, False, False),
    ("tarragona", "Tarragona", "Catalonia · Spain", "north_spain", 1.2445, 41.1189, 0.34, 1.10, True, False),
    ("lleida", "Lleida", "Catalonia · Spain", "north_spain", 0.6200, 41.6176, 0.21, 1.04, False, False),
    ("huesca", "Huesca", "Aragon · Spain", "north_spain", -0.4078, 42.1401, 0.09, 1.02, False, False),
]
for args in ES_CITIES:
    add_city(*args)

# UK Midlands & North (14 cities up to Birmingham, Manchester, Leeds)
UK_MID_CITIES = [
    ("birmingham", "Birmingham", "West Midlands · UK", "uk_midlands_north", -1.8904, 52.4862, 2.65, 1.20, False, True),
    ("manchester", "Manchester", "Greater Manchester · UK", "uk_midlands_north", -2.2426, 53.4808, 2.75, 1.24, False, True),
    ("leeds", "Leeds", "West Yorkshire · UK", "uk_midlands_north", -1.5491, 53.8008, 1.85, 1.20, False, True),
    ("liverpool", "Liverpool", "Merseyside · UK", "uk_midlands_north", -2.9916, 53.4084, 1.48, 1.14, True, False),
    ("sheffield", "Sheffield", "South Yorkshire · UK", "uk_midlands_north", -1.4701, 53.3811, 1.15, 1.12, False, False),
    ("nottingham", "Nottingham", "East Midlands · UK", "uk_midlands_north", -1.1581, 52.9548, 0.78, 1.14, False, False),
    ("leicester", "Leicester", "East Midlands · UK", "uk_midlands_north", -1.1398, 52.6369, 0.66, 1.12, False, False),
    ("coventry", "Coventry", "West Midlands · UK", "uk_midlands_north", -1.5197, 52.4068, 0.45, 1.12, False, False),
    ("derby", "Derby", "East Midlands · UK", "uk_midlands_north", -1.4746, 52.9225, 0.36, 1.10, False, False),
    ("stoke", "Stoke-on-Trent", "Staffordshire · UK", "uk_midlands_north", -2.1794, 53.0027, 0.38, 1.04, False, False),
    ("york", "York", "North Yorkshire · UK", "uk_midlands_north", -1.0873, 53.9591, 0.32, 1.20, False, False),
    ("hull", "Hull", "East Yorkshire · UK", "uk_midlands_north", -0.3274, 53.7676, 0.38, 1.04, True, False),
    ("preston", "Preston", "Lancashire · UK", "uk_midlands_north", -2.7031, 53.7632, 0.32, 1.08, False, False),
    ("chester", "Chester", "Cheshire · UK", "uk_midlands_north", -2.8931, 53.1930, 0.18, 1.16, False, False),
]
for args in UK_MID_CITIES:
    add_city(*args)

# 6. Signature International Corridors (keep existing 10 + add new flagship European spines!)
international_corridors = list(OLD_WORLD.get("internationalCorridors", [])) + [
    {
        "id": "paris_zurich_lyria",
        "name": "TGV Lyria Paris – Zurich",
        "fromCityId": "paris",
        "toCityId": "zurich",
        "recommendedClass": "lgv_320",
        "badge": "TGV Lyria",
        "regionRequired": "switzerland_li",
    },
    {
        "id": "paris_geneva_lyria",
        "name": "TGV Lyria Paris – Geneva",
        "fromCityId": "paris",
        "toCityId": "geneva",
        "recommendedClass": "lgv_320",
        "badge": "TGV Lyria",
        "regionRequired": "switzerland_li",
    },
    {
        "id": "zurich_milan_gotthard",
        "name": "Gotthard Base Line (Zurich – Milan)",
        "fromCityId": "zurich",
        "toCityId": "milan",
        "recommendedClass": "intercity_200",
        "badge": "Gotthard EC",
        "regionRequired": "switzerland_li",
    },
    {
        "id": "zurich_innsbruck_arlberg",
        "name": "Zurich – Innsbruck Railjet",
        "fromCityId": "zurich",
        "toCityId": "innsbruck",
        "recommendedClass": "intercity_200",
        "badge": "Alpine EC",
        "regionRequired": "west_austria",
    },
    {
        "id": "munich_innsbruck_brenner",
        "name": "Munich – Innsbruck (Brenner Axis)",
        "fromCityId": "munich",
        "toCityId": "innsbruck",
        "recommendedClass": "intercity_200",
        "badge": "Alpine EC",
        "regionRequired": "west_austria",
    },
    {
        "id": "stuttgart_munich_ice",
        "name": "Stuttgart – Munich ICE",
        "fromCityId": "stuttgart",
        "toCityId": "munich",
        "recommendedClass": "lgv_320",
        "badge": "ICE Sprinter",
        "regionRequired": "south_germany",
    },
    {
        "id": "frankfurt_munich_ice",
        "name": "Frankfurt – Munich ICE",
        "fromCityId": "frankfurt",
        "toCityId": "munich",
        "recommendedClass": "lgv_320",
        "badge": "ICE Line",
        "regionRequired": "south_germany",
    },
    {
        "id": "frankfurt_berlin_ice",
        "name": "Frankfurt – Berlin ICE",
        "fromCityId": "frankfurt",
        "toCityId": "berlin",
        "recommendedClass": "lgv_320",
        "badge": "ICE Sprinter",
        "regionRequired": "north_east_germany",
    },
    {
        "id": "frankfurt_hamburg_ice",
        "name": "Frankfurt – Hamburg ICE",
        "fromCityId": "frankfurt",
        "toCityId": "hamburg",
        "recommendedClass": "lgv_320",
        "badge": "ICE North",
        "regionRequired": "north_east_germany",
    },
    {
        "id": "hamburg_berlin_ice",
        "name": "Hamburg – Berlin High-Speed",
        "fromCityId": "hamburg",
        "toCityId": "berlin",
        "recommendedClass": "lgv_320",
        "badge": "ICE Line",
        "regionRequired": "north_east_germany",
    },
    {
        "id": "milan_rome_naples_av",
        "name": "Milan – Florence – Rome AV",
        "fromCityId": "milan",
        "toCityId": "rome",
        "recommendedClass": "lgv_320",
        "badge": "Frecciarossa",
        "regionRequired": "central_south_italy",
    },
    {
        "id": "rome_naples_av",
        "name": "Rome – Naples High-Speed",
        "fromCityId": "rome",
        "toCityId": "naples",
        "recommendedClass": "lgv_320",
        "badge": "Frecciarossa",
        "regionRequired": "central_south_italy",
    },
    {
        "id": "rome_bari_adriatic",
        "name": "Rome – Bari Express",
        "fromCityId": "rome",
        "toCityId": "bari",
        "recommendedClass": "intercity_200",
        "badge": "Adriatic",
        "regionRequired": "central_south_italy",
    },
    {
        "id": "barcelona_madrid_ave",
        "name": "Madrid – Zaragoza – Barcelona AVE",
        "fromCityId": "madrid",
        "toCityId": "barcelona",
        "recommendedClass": "lgv_320",
        "badge": "AVE HSR",
        "regionRequired": "north_spain",
    },
    {
        "id": "marseille_barcelona_hsr",
        "name": "Marseille – Barcelona Direct",
        "fromCityId": "marseille",
        "toCityId": "barcelona",
        "recommendedClass": "lgv_320",
        "badge": "Cross-Border",
        "regionRequired": "north_spain",
    },
    {
        "id": "london_birmingham_wcml",
        "name": "London – Birmingham HS2/WCML",
        "fromCityId": "london",
        "toCityId": "birmingham",
        "recommendedClass": "lgv_320",
        "badge": "Main Line UK",
        "regionRequired": "uk_midlands_north",
    },
    {
        "id": "birmingham_manchester_leeds",
        "name": "Birmingham – Manchester – Leeds",
        "fromCityId": "birmingham",
        "toCityId": "manchester",
        "recommendedClass": "intercity_200",
        "badge": "North UK",
        "regionRequired": "uk_midlands_north",
    },
]

# Reproject startingRegions camera center so Launch frames Paris cleanly
paris_xy = proj(2.3522, 48.8566)
orleans_xy = proj(1.9093, 47.9029)
starting_regions = [
    {
        **OLD_WORLD["startingRegions"][0],
        "description": "Launch from Paris across France, then expand into Switzerland, Austria, Germany, Italy, Spain, and the UK.",
        "cameraCenter": {"x": round((paris_xy["x"] + orleans_xy["x"]) * 0.5, 1), "y": round((paris_xy["y"] + orleans_xy["y"]) * 0.5, 1)},
        "cameraZoom": 1.35,
    }
]

out = {
    "width": WIDTH,
    "height": HEIGHT,
    "kmPerUnit": round((OLD_WORLD["kmPerUnit"] * ((LON_MAX - LON_MIN) / (OLD_PROJ["lonMax"] - OLD_PROJ["lonMin"])) * ((OLD_W - 2 * OLD_PROJ["padX"]) / (WIDTH - 2 * PAD_X))), 3),
    "railCurvatureFactor": OLD_WORLD["railCurvatureFactor"],
    "projection": {
        "lonMin": LON_MIN,
        "lonMax": LON_MAX,
        "latMin": LAT_MIN,
        "latMax": LAT_MAX,
        "padX": PAD_X,
        "padY": PAD_Y,
    },
    "gridCols": 130,
    "gridRows": 100,
    "landmasses": landmasses,
    "neighbors": neighbors,
    "continents": continents,
    "rivers": rivers,
    "cities": cities,
    "startingRegions": starting_regions,
    "biomes": biomes,
    "internationalCorridors": international_corridors,
}

with open(OUT_WORLD, "w") as fp:
    json.dump(out, fp, separators=(",", ":"))

# Verify every new city falls cleanly inside its region polygon (or within small tolerance for coastal ports)
cont_by_id = {c["id"]: c for c in continents}
outside = []
for c in cities:
    reg = cont_by_id.get(c["continent"])
    if not reg:
        outside.append((c["id"], c["continent"], "MISSING_REGION"))
        continue
    hit = any(point_in_poly(c["x"], c["y"], poly) for poly in reg["polygons"])
    if not hit:
        # Check if within 12 px of any polygon vertex (coastal harbors simplified by DP)
        min_d = min(
            math.hypot(c["x"] - pt["x"], c["y"] - pt["y"])
            for poly in reg["polygons"]
            for pt in poly
        )
        if min_d > 14:
            outside.append((c["id"], c["continent"], round(min_d, 1)))

print(f"Wrote {OUT_WORLD} ({os.path.getsize(OUT_WORLD)/1024:.1f} KB)")
print(f"Dimensions: {WIDTH}x{HEIGHT} | Regions: {len(continents)} | Landmasses: {len(landmasses)} | Neighbors: {len(neighbors)} | Rivers: {len(rivers)} | Cities: {len(cities)} | Corridors: {len(international_corridors)}")
for rid in ["switzerland_li", "west_austria", "south_germany", "north_east_germany", "central_south_italy", "north_spain", "uk_midlands_north"]:
    cnt = sum(1 for c in cities if c["continent"] == rid)
    print(f"  + {rid}: {cnt} cities")
print("Outside tolerance check:", outside if outside else "ALL CITIES INSIDE / COASTLINE-ADJACENT!")
