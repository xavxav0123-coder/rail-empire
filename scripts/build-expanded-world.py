#!/usr/bin/env python3
"""
Builds expanded src/config/world.json for Rail Empire (Phaser vintage atlas style):
- Keeps ALL 79 existing French cities (exact IDs & metadata, including Sète)
- Adds 41 more French cities filling empty gaps across all 13 regions (-> 120 FR cities)
- Adds Western Germany (NRW, RLP, Saarland, Hessen, Baden-Württemberg) - 17 cities
- Adds Northern Italy (Piemonte, Valle d'Aosta, Liguria, Lombardia, Trentino-AA, Veneto, FVG, Emilia-Romagna) - 18 cities
- Adds Southern England (London, Brighton, Southampton, Bristol, Dover, etc.) - 15 cities
- Uses exact Natural Earth 50m coastlines & country borders + official FR/DE/IT regional polygons
- Reprojects existing rivers/biomes cleanly and adds Thames, Po, Main, Neckar, Adige, Severn, Ruhr
"""
import json
import math
import os

ROOT = "/home/antigravity/rail-empire"
BACKUP_WORLD = "/home/antigravity/rail-empire-backup-before-expand/src/config/world.json"
OUT_WORLD = os.path.join(ROOT, "src/config/world.json")
NE_COUNTRIES = "/tmp/ne-raw/countries_50m.geojson"
NE_RIVERS = "/tmp/ne-raw/rivers_50m.geojson"
FR_REGIONS = "/tmp/ne-raw/fr_regions.geojson"
DE_STATES = "/tmp/ne-raw/de_states.geojson"
IT_REGIONS = "/tmp/ne-raw/it_regions.geojson"

# New cosine-corrected equirectangular projection (cos(47.2°) ≈ 0.679 -> crisp real proportions!)
WIDTH = 2400
HEIGHT = 2060
LON_MIN = -5.8
LON_MAX = 14.4
LAT_MIN = 41.0
LAT_MAX = 52.8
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
    """Sutherland-Hodgman clip against a single half-plane."""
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
    """Splits a polyline into segments inside the bbox."""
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
    sx = sum(p[0] for p in ring)
    sy = sum(p[1] for p in ring)
    return (sx / len(ring), sy / len(ring))


def geom_to_outer_rings(geom):
    if not geom:
        return []
    gt = geom["type"]
    if gt == "Polygon":
        return [[(p[0], p[1]) for p in geom["coordinates"][0]]]
    elif gt == "MultiPolygon":
        return [[(p[0], p[1]) for p in poly[0]] for poly in geom["coordinates"]]
    return []


def ring_to_xy(ring, eps=0.025, min_area=0.015):
    clipped = clip_bbox(ring, LON_MIN - 0.4, LAT_MIN - 0.4, LON_MAX + 0.4, LAT_MAX + 0.4)
    if len(clipped) < 3 or poly_area_ll(clipped) < min_area:
        return None
    # Close briefly for DP, then re-open
    simp = dp_simplify(clipped + [clipped[0]], eps)[:-1]
    if len(simp) < 3:
        simp = clipped
    return [proj(p[0], p[1]) for p in simp]


# Load source GeoJSONs
countries_gj = json.load(open(NE_COUNTRIES))
rivers_gj = json.load(open(NE_RIVERS))
fr_gj = json.load(open(FR_REGIONS))
de_gj = json.load(open(DE_STATES))
it_gj = json.load(open(IT_REGIONS))

by_admin = {f["properties"]["ADMIN"]: f for f in countries_gj["features"]}

# 1. Exact Playable Landmasses & Regional Polygons
FR_NAME_TO_ID = {
    "Île-de-France": ("ile_de_france", "Île-de-France"),
    "Hauts-de-France": ("hauts_de_france", "Hauts-de-France"),
    "Normandie": ("normandie", "Normandie"),
    "Bretagne": ("bretagne", "Bretagne"),
    "Pays de la Loire": ("pays_de_la_loire", "Pays de la Loire"),
    "Centre-Val de Loire": ("centre_val_de_loire", "Centre-Val de Loire"),
    "Grand Est": ("grand_est", "Grand Est"),
    "Bourgogne-Franche-Comté": ("bourgogne_franche_comte", "Bourgogne-Franche-Comté"),
    "Auvergne-Rhône-Alpes": ("auvergne_rhone_alpes", "Auvergne-Rhône-Alpes"),
    "Nouvelle-Aquitaine": ("nouvelle_aquitaine", "Nouvelle-Aquitaine"),
    "Occitanie": ("occitanie", "Occitanie"),
    "Provence-Alpes-Côte d'Azur": ("paca", "Provence-Alpes-Côte d'Azur"),
    "Corse": ("corse", "Corse"),
}

continents = []
landmasses = []

# France 13 official regions (exact borders & coastlines!)
for feat in fr_gj["features"]:
    nom = feat["properties"]["nom"]
    if nom not in FR_NAME_TO_ID:
        continue
    rid, rname = FR_NAME_TO_ID[nom]
    rings = geom_to_outer_rings(feat["geometry"])
    polys_xy = []
    largest_ll = None
    largest_a = -1
    for r in rings:
        # Keep only metropolitan France & Corsica (ignore overseas)
        cx, cy = poly_centroid_ll(r)
        if not (-6.0 <= cx <= 10.5 and 41.0 <= cy <= 51.5):
            continue
        xy = ring_to_xy(r, eps=0.022, min_area=0.008)
        if xy:
            polys_xy.append(xy)
            a = poly_area_ll(r)
            if a > largest_a:
                largest_a = a
                largest_ll = r
    if not polys_xy:
        continue
    lcx, lcy = poly_centroid_ll(largest_ll)
    # Use clean label positions for tricky shapes
    if rid == "ile_de_france":
        lpos = proj(2.55, 48.72)
    elif rid == "paca":
        lpos = proj(6.05, 43.92)
    elif rid == "bretagne":
        lpos = proj(-2.85, 48.2)
    elif rid == "corse":
        lpos = proj(9.05, 42.18)
    else:
        lpos = proj(lcx, lcy)
    continents.append({
        "id": rid,
        "name": rname,
        "countryCode": "FR",
        "labelPos": lpos,
        "polygons": polys_xy,
    })

# Playable Mainland France + Corsica outer coastlines from NE 50m (zero internal seam lines!)
for r in geom_to_outer_rings(by_admin["France"]["geometry"]):
    cx, cy = poly_centroid_ll(r)
    if -6.0 <= cx <= 10.5 and 41.0 <= cy <= 51.5:
        xy = ring_to_xy(r, eps=0.018, min_area=0.02)
        if xy:
            landmasses.append(xy)

# Western Germany: 5 official western Bundesländer
WEST_DE_STATES = [
    "Nordrhein-Westfalen",
    "Rheinland-Pfalz",
    "Saarland",
    "Hessen",
    "Baden-Württemberg",
]
de_polys_xy = []
de_sub_polys = []
for feat in de_gj["features"]:
    if feat["properties"]["name"] in WEST_DE_STATES:
        for r in geom_to_outer_rings(feat["geometry"]):
            xy = ring_to_xy(r, eps=0.02, min_area=0.01)
            if xy:
                de_polys_xy.append(xy)
                de_sub_polys.append(xy)
                landmasses.append(xy)

continents.append({
    "id": "west_germany",
    "name": "Western Germany",
    "countryCode": "DE",
    "isInternational": True,
    "lockedByDefault": True,
    "unlockCostCash": 75000,
    "unlockCostRp": 25,
    "unlockMinCities": 4,
    "description": "Connect the Rhine-Ruhr & Rhine-Main industrial belt: Cologne, Düsseldorf, Frankfurt, and Stuttgart.",
    "labelPos": proj(8.35, 50.35),
    "polygons": de_polys_xy,
})

# Northern Italy: 8 official northern Italian regions
NORTH_IT_REGIONS = [
    "Piemonte",
    "Valle d'Aosta/Vallée d'Aoste",
    "Liguria",
    "Lombardia",
    "Trentino-Alto Adige/Südtirol",
    "Veneto",
    "Friuli-Venezia Giulia",
    "Emilia-Romagna",
]
it_polys_xy = []
for feat in it_gj["features"]:
    if feat["properties"]["reg_name"] in NORTH_IT_REGIONS:
        for r in geom_to_outer_rings(feat["geometry"]):
            xy = ring_to_xy(r, eps=0.02, min_area=0.01)
            if xy:
                it_polys_xy.append(xy)
                landmasses.append(xy)

continents.append({
    "id": "north_italy",
    "name": "Northern Italy",
    "countryCode": "IT",
    "isInternational": True,
    "lockedByDefault": True,
    "unlockCostCash": 85000,
    "unlockCostRp": 35,
    "unlockMinCities": 5,
    "description": "Cross the Alps via the Fréjus tunnel to Turin, Milan, Genoa, Bologna, and Venice.",
    "labelPos": proj(10.65, 45.38),
    "polygons": it_polys_xy,
})

# Southern England: Natural Earth 50m Great Britain clipped south of 52.35°N & east of Wales border
uk_rings = geom_to_outer_rings(by_admin["United Kingdom"]["geometry"])
eng_polys_xy = []
for r in uk_rings:
    cx, cy = poly_centroid_ll(r)
    if cy < 49.5 or cy > 59.0 or cx < -6.5 or cx > 2.5:
        continue
    # Clip cleanly to Southern England: lat <= 52.38, and exclude Wales (west of ~-2.72° when lat >= 51.36)
    clipped = clip_bbox(r, -5.8, 49.8, 2.2, 52.36)
    if len(clipped) < 3:
        continue
    # Clip out Wales northwest corner using slanted line from (-2.72, 51.55) to (-2.95, 52.36)
    def not_wales(p):
        lon, lat = p
        if lat >= 51.36:
            return lon >= (-2.68 - (lat - 51.36) * 0.25)
        return True

    def int_wales(a, b):
        # Binary-search intersection cleanly on the segment
        lo, hi = 0.0, 1.0
        a_in = not_wales(a)
        for _ in range(18):
            mid = (lo + hi) * 0.5
            mp = (a[0] + (b[0] - a[0]) * mid, a[1] + (b[1] - a[1]) * mid)
            if not_wales(mp) == a_in:
                lo = mid
            else:
                hi = mid
        t = (lo + hi) * 0.5
        return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)

    clipped = clip_poly_halfplane(clipped, not_wales, int_wales)
    if len(clipped) >= 3 and poly_area_ll(clipped) >= 0.015:
        simp = dp_simplify(clipped + [clipped[0]], 0.02)[:-1]
        if len(simp) < 3:
            simp = clipped
        xy = [proj(p[0], p[1]) for p in simp]
        eng_polys_xy.append(xy)
        landmasses.append(xy)

continents.append({
    "id": "south_england",
    "name": "Southern England",
    "countryCode": "GB",
    "isInternational": True,
    "lockedByDefault": True,
    "unlockCostCash": 110000,
    "unlockCostRp": 45,
    "unlockMinCities": 6,
    "unlockTechId": "channel_tunnel_link",
    "description": "Bore through the Channel Tunnel to link Paris & Calais with Dover, London, Brighton, Southampton, and Bristol.",
    "labelPos": proj(-0.65, 51.45),
    "polygons": eng_polys_xy,
})

# 2. Neighboring Countries (muted parchment backdrop so playable areas pop warmly!)
NEIGHBOR_SPECS = [
    ("United Kingdom", "uk", "United Kingdom", (-2.6, 52.52), 0.025),
    ("Ireland", "ireland", "Ireland", (-7.5, 52.5), 0.03),
    ("Belgium", "belgium", "Belgium", (4.55, 50.62), 0.02),
    ("Netherlands", "netherlands", "Netherlands", (5.45, 52.2), 0.022),
    ("Luxembourg", "luxembourg", "Luxembourg", (6.12, 49.8), 0.015),
    ("Switzerland", "switzerland", "Switzerland", (8.2, 46.82), 0.02),
    ("Germany", "germany_bg", "Germany", (11.55, 50.6), 0.028),
    ("Italy", "italy_bg", "Italy", (12.15, 43.2), 0.028),
    ("Spain", "spain", "Spain", (-2.3, 41.95), 0.028),
    ("Austria", "austria", "Austria", (12.85, 47.42), 0.026),
    ("Slovenia", "slovenia", "Slovenia", (14.0, 46.15), 0.022),
    ("Czechia", "czechia", "Czechia", (13.3, 50.2), 0.026),
    ("Andorra", "andorra", "Andorra", (1.55, 42.54), 0.015),
    ("Monaco", "monaco", "Monaco", (7.42, 43.73), 0.01),
]
neighbors = []
for admin_name, nid, label, lpos_ll, eps in NEIGHBOR_SPECS:
    feat = by_admin.get(admin_name)
    if not feat:
        continue
    polys = []
    for r in geom_to_outer_rings(feat["geometry"]):
        xy = ring_to_xy(r, eps=eps, min_area=0.01 if nid not in ("luxembourg", "andorra", "monaco") else 0.0005)
        if xy:
            polys.append(xy)
    if polys:
        neighbors.append({
            "id": nid,
            "name": label,
            "labelPos": proj(lpos_ll[0], lpos_ll[1]),
            "polygons": polys,
        })

# 3. Rivers (keep all 11 original IDs + add Thames, Po, Severn, Main, Neckar, Adige, Ruhr!)
rivers = []
# Start from Natural Earth accurate centerlines where available
NE_RIVER_MAP = {
    "Seine": ("seine", "Seine", 3.4),
    "Loire": ("loire", "Loire", 3.4),
    "Rhône": ("rhone", "Rhône", 3.5),
    "Garonne": ("garonne", "Garonne", 2.8),
    "Rhine": ("rhin", "Rhin / Rhine", 3.8),
    "Thames": ("thames", "Thames", 2.8),
    "Po": ("po", "Po", 3.5),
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
        # Merge multiple segments if NE splits Rhine/Rhone into parts
        if rid in found_ne_rivers:
            existing = next(r for r in rivers if r["id"] == rid)
            if len(best_seg) > len(existing["points"]):
                simp = dp_simplify(best_seg, 0.02)
                existing["points"] = [proj(p[0], p[1]) for p in simp]
        else:
            found_ne_rivers.add(rid)
            simp = dp_simplify(best_seg, 0.02)
            rivers.append({
                "id": rid,
                "name": rname,
                "points": [proj(p[0], p[1]) for p in simp],
                "width": rw,
            })

# Keep original handcrafted rivers that aren't in NE 50m (reprojected cleanly!)
for r in OLD_WORLD["rivers"]:
    if r["id"] in found_ne_rivers or any(x["id"] == r["id"] for x in rivers):
        continue
    rivers.append({
        "id": r["id"],
        "name": r["name"],
        "points": [reproject_old_xy(p["x"], p["y"]) for p in r["points"]],
        "width": r["width"],
    })

# Add accurate European rivers for England, Western Germany, and Northern Italy
EXTRA_RIVERS = [
    ("severn", "Severn", 2.6, [(-2.65, 52.35), (-2.38, 52.18), (-2.25, 51.87), (-2.55, 51.63), (-2.78, 51.50), (-3.15, 51.35)]),
    ("main", "Main", 2.5, [(10.15, 49.90), (9.65, 49.98), (9.15, 49.98), (8.92, 50.12), (8.68, 50.11), (8.29, 49.99)]),
    ("neckar", "Neckar", 2.2, [(8.52, 48.06), (8.95, 48.48), (9.22, 48.78), (9.21, 49.14), (8.71, 49.41), (8.46, 49.49)]),
    ("ruhr", "Ruhr", 2.0, [(8.48, 51.25), (7.95, 51.45), (7.48, 51.41), (7.01, 51.40), (6.72, 51.45)]),
    ("adige", "Adige", 2.4, [(10.85, 46.72), (11.35, 46.50), (11.12, 46.07), (10.99, 45.44), (11.55, 45.14), (12.31, 45.16)]),
]
for rid, rname, rw, pts_ll in EXTRA_RIVERS:
    rivers.append({
        "id": rid,
        "name": rname,
        "points": [proj(p[0], p[1]) for p in pts_ll],
        "width": rw,
    })

# 4. Biomes (reproject existing FR biomes + add Alps, Apennines, Black Forest, Ardennes, Jura, New Forest!)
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
    # Swiss & Italian Alps
    ("mountain", 7.8, 46.15, 130, 82, 1.15),
    ("mountain", 9.6, 46.55, 145, 76, 1.15),
    ("mountain", 11.4, 46.62, 130, 74, 1.1),
    # Northern Apennines (Liguria / Emilia-Romagna)
    ("mountain", 9.95, 44.45, 105, 46, 0.85),
    # Black Forest (Schwarzwald)
    ("forest", 8.2, 48.22, 65, 82, 1.0),
    # Hunsrück / Eifel / Taunus
    ("forest", 7.1, 50.15, 75, 58, 0.9),
    # Belgian Ardennes
    ("forest", 5.5, 50.05, 72, 52, 0.95),
    # Sauerland / Hesse Highlands
    ("forest", 8.35, 51.1, 68, 52, 0.85),
    # Southern England woods (New Forest / Weald)
    ("forest", -0.25, 51.05, 68, 36, 0.8),
    ("forest", -1.6, 50.85, 52, 32, 0.78),
]
for bt, lon, lat, rx, ry, st in EXTRA_BIOMES:
    p = proj(lon, lat)
    biomes.append({"type": bt, "x": p["x"], "y": p["y"], "rx": rx, "ry": ry, "strength": st})

# 5. Cities: keep ALL 79 original French cities untouched, add 41 French + 17 DE + 18 IT + 15 UK!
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


# +41 French cities filling empty gaps across ALL 13 regions!
NEW_FR_CITIES = [
    # Île-de-France (+3)
    ("melun", "Melun", "Seine-et-Marne", "ile_de_france", 2.66, 48.54, 0.14, 1.12, False, False),
    ("meaux", "Meaux", "Seine-et-Marne", "ile_de_france", 2.88, 48.96, 0.11, 1.08, False, False),
    ("rambouillet", "Rambouillet", "Yvelines", "ile_de_france", 1.83, 48.64, 0.08, 1.14, False, False),
    # Hauts-de-France (+3)
    ("saint_quentin", "Saint-Quentin", "Aisne", "hauts_de_france", 3.29, 49.85, 0.11, 0.94, False, False),
    ("boulogne_sur_mer", "Boulogne-sur-Mer", "Pas-de-Calais", "hauts_de_france", 1.61, 50.73, 0.09, 0.96, True, False),
    ("compiegne", "Compiègne", "Oise", "hauts_de_france", 2.83, 49.42, 0.1, 1.05, False, False),
    # Normandie (+3)
    ("dieppe", "Dieppe", "Seine-Maritime", "normandie", 1.08, 49.93, 0.07, 0.96, True, False),
    ("lisieux", "Lisieux", "Calvados", "normandie", 0.23, 49.15, 0.06, 0.98, False, False),
    ("granville", "Granville", "Manche", "normandie", -1.59, 48.84, 0.05, 0.99, True, False),
    # Bretagne (+3)
    ("vannes", "Vannes", "Morbihan", "bretagne", -2.76, 47.66, 0.12, 1.08, True, False),
    ("morlaix", "Morlaix", "Finistère", "bretagne", -3.83, 48.58, 0.05, 0.95, True, False),
    ("lannion", "Lannion", "Côtes-d'Armor", "bretagne", -3.46, 48.73, 0.05, 0.98, True, False),
    # Pays de la Loire (+3)
    ("saint_nazaire", "Saint-Nazaire", "Loire-Atlantique", "pays_de_la_loire", -2.21, 47.27, 0.19, 1.04, True, False),
    ("cholet", "Cholet", "Maine-et-Loire", "pays_de_la_loire", -0.88, 47.06, 0.09, 1.02, False, False),
    ("saumur", "Saumur", "Maine-et-Loire", "pays_de_la_loire", -0.08, 47.26, 0.06, 1.03, False, False),
    # Centre-Val de Loire (+4)
    ("blois", "Blois", "Loir-et-Cher", "centre_val_de_loire", 1.33, 47.59, 0.11, 1.05, False, False),
    ("dreux", "Dreux", "Eure-et-Loir", "centre_val_de_loire", 1.37, 48.74, 0.07, 1.0, False, False),
    ("montargis", "Montargis", "Loiret", "centre_val_de_loire", 2.73, 48.0, 0.06, 0.98, False, False),
    ("vierzon", "Vierzon", "Cher", "centre_val_de_loire", 2.07, 47.22, 0.06, 0.93, False, False),
    # Grand Est (+4)
    ("epinal", "Épinal", "Vosges", "grand_est", 6.45, 48.17, 0.09, 0.96, False, False),
    ("chalons_en_champagne", "Châlons-en-Champagne", "Marne", "grand_est", 4.36, 48.96, 0.09, 1.0, False, False),
    ("charleville_mezieres", "Charleville-Mézières", "Ardennes", "grand_est", 4.72, 49.77, 0.1, 0.92, False, False),
    ("chaumont", "Chaumont", "Haute-Marne", "grand_est", 5.14, 48.11, 0.05, 0.92, False, False),
    # Bourgogne-Franche-Comté (+3)
    ("sens", "Sens", "Yonne", "bourgogne_franche_comte", 3.28, 48.2, 0.07, 1.01, False, False),
    ("lons_le_saunier", "Lons-le-Saunier", "Jura", "bourgogne_franche_comte", 5.55, 46.67, 0.06, 0.97, False, False),
    ("chalon_sur_saone", "Chalon-sur-Saône", "Saône-et-Loire", "bourgogne_franche_comte", 4.85, 46.78, 0.1, 1.01, False, False),
    # Auvergne-Rhône-Alpes (+4)
    ("moulins", "Moulins", "Allier", "auvergne_rhone_alpes", 3.33, 46.57, 0.06, 0.95, False, False),
    ("aurillac", "Aurillac", "Cantal", "auvergne_rhone_alpes", 2.44, 44.93, 0.05, 0.93, False, False),
    ("le_puy_en_velay", "Le Puy-en-Velay", "Haute-Loire", "auvergne_rhone_alpes", 3.88, 45.04, 0.06, 0.96, False, False),
    ("modane", "Modane", "Savoie", "auvergne_rhone_alpes", 6.67, 45.2, 0.04, 0.98, False, False),
    # Nouvelle-Aquitaine (+5)
    ("niort", "Niort", "Deux-Sèvres", "nouvelle_aquitaine", -0.46, 46.32, 0.12, 1.06, False, False),
    ("agen", "Agen", "Lot-et-Garonne", "nouvelle_aquitaine", 0.62, 44.2, 0.1, 0.99, False, False),
    ("mont_de_marsan", "Mont-de-Marsan", "Landes", "nouvelle_aquitaine", -0.5, 43.89, 0.07, 0.97, False, False),
    ("gueret", "Guéret", "Creuse", "nouvelle_aquitaine", 1.87, 46.17, 0.04, 0.91, False, False),
    ("dax", "Dax", "Landes", "nouvelle_aquitaine", -1.05, 43.71, 0.07, 1.01, False, False),
    # Occitanie (+3)
    ("cahors", "Cahors", "Lot", "occitanie", 1.44, 44.45, 0.06, 0.97, False, False),
    ("mende", "Mende", "Lozère", "occitanie", 3.5, 44.52, 0.04, 0.91, False, False),
    ("auch", "Auch", "Gers", "occitanie", 0.59, 43.65, 0.05, 0.96, False, False),
    # PACA (+3)
    ("arles", "Arles", "Bouches-du-Rhône", "paca", 4.63, 43.68, 0.09, 1.04, False, False),
    ("briancon", "Briançon", "Hautes-Alpes", "paca", 6.64, 44.9, 0.04, 1.03, False, False),
    ("frejus", "Fréjus", "Var", "paca", 6.74, 43.43, 0.11, 1.12, True, False),
    # Corse (+2)
    ("corte", "Corte", "Haute-Corse", "corse", 9.15, 42.31, 0.03, 0.95, False, False),
    ("sartene", "Sartène", "Corse-du-Sud", "corse", 8.97, 41.62, 0.03, 0.96, False, False),
]
for args in NEW_FR_CITIES:
    add_city(*args)

# Western Quarter of Germany (17 cities)
DE_CITIES = [
    ("cologne", "Cologne", "NRW · Germany", "west_germany", 6.9603, 50.9375, 1.85, 1.24, False, True),
    ("dusseldorf", "Düsseldorf", "NRW · Germany", "west_germany", 6.7735, 51.2277, 1.55, 1.26, False, True),
    ("dortmund", "Dortmund", "NRW · Germany", "west_germany", 7.4653, 51.5136, 1.15, 1.08, False, False),
    ("essen", "Essen", "NRW · Germany", "west_germany", 7.0116, 51.4556, 1.25, 1.12, False, False),
    ("bonn", "Bonn", "NRW · Germany", "west_germany", 7.0982, 50.7374, 0.65, 1.18, False, False),
    ("aachen", "Aachen", "NRW · Germany", "west_germany", 6.0839, 50.7753, 0.48, 1.12, False, False),
    ("koblenz", "Koblenz", "Rheinland-Pfalz · Germany", "west_germany", 7.5890, 50.3569, 0.34, 1.05, False, False),
    ("trier", "Trier", "Rheinland-Pfalz · Germany", "west_germany", 6.6371, 49.7499, 0.25, 1.03, False, False),
    ("saarbrucken", "Saarbrücken", "Saarland · Germany", "west_germany", 6.9969, 49.2402, 0.38, 1.02, False, False),
    ("frankfurt", "Frankfurt", "Hessen · Germany", "west_germany", 8.6821, 50.1109, 2.35, 1.38, False, True),
    ("mainz", "Mainz", "Rheinland-Pfalz · Germany", "west_germany", 8.2473, 49.9929, 0.48, 1.16, False, False),
    ("wiesbaden", "Wiesbaden", "Hessen · Germany", "west_germany", 8.2398, 50.0782, 0.42, 1.18, False, False),
    ("mannheim", "Mannheim", "Baden-Württ. · Germany", "west_germany", 8.4660, 49.4875, 0.72, 1.16, False, False),
    ("heidelberg", "Heidelberg", "Baden-Württ. · Germany", "west_germany", 8.6724, 49.3988, 0.36, 1.22, False, False),
    ("karlsruhe", "Karlsruhe", "Baden-Württ. · Germany", "west_germany", 8.4037, 49.0069, 0.65, 1.18, False, False),
    ("stuttgart", "Stuttgart", "Baden-Württ. · Germany", "west_germany", 9.1829, 48.7758, 2.15, 1.32, False, True),
    ("freiburg", "Freiburg", "Baden-Württ. · Germany", "west_germany", 7.8421, 47.9990, 0.44, 1.18, False, False),
    ("ulm", "Ulm", "Baden-Württ. · Germany", "west_germany", 9.9876, 48.4011, 0.32, 1.12, False, False),
]
for args in DE_CITIES:
    add_city(*args)

# Northern Italy (18 cities)
IT_CITIES = [
    ("turin", "Turin", "Piemonte · Italy", "north_italy", 7.6869, 45.0703, 1.75, 1.18, False, True),
    ("milan", "Milan", "Lombardia · Italy", "north_italy", 9.1900, 45.4642, 3.15, 1.36, False, True),
    ("genoa", "Genoa", "Liguria · Italy", "north_italy", 8.9463, 44.4056, 0.88, 1.14, True, True),
    ("bologna", "Bologna", "Emilia-Romagna · Italy", "north_italy", 11.3426, 44.4949, 1.02, 1.22, False, True),
    ("venice", "Venice", "Veneto · Italy", "north_italy", 12.3155, 45.4408, 0.86, 1.28, True, True),
    ("aosta", "Aosta", "Valle d'Aosta · Italy", "north_italy", 7.3131, 45.7349, 0.09, 1.06, False, False),
    ("novara", "Novara", "Piemonte · Italy", "north_italy", 8.6200, 45.4469, 0.24, 1.04, False, False),
    ("alessandria", "Alessandria", "Piemonte · Italy", "north_italy", 8.6100, 44.9133, 0.21, 1.02, False, False),
    ("ventimiglia", "Ventimiglia", "Liguria · Italy", "north_italy", 7.6085, 43.7896, 0.11, 1.04, True, False),
    ("savona", "Savona", "Liguria · Italy", "north_italy", 8.4772, 44.3091, 0.18, 1.05, True, False),
    ("la_spezia", "La Spezia", "Liguria · Italy", "north_italy", 9.8241, 44.1025, 0.22, 1.08, True, False),
    ("brescia", "Brescia", "Lombardia · Italy", "north_italy", 10.2118, 45.5416, 0.56, 1.14, False, False),
    ("bergamo", "Bergamo", "Lombardia · Italy", "north_italy", 9.6773, 45.6983, 0.48, 1.15, False, False),
    ("verona", "Verona", "Veneto · Italy", "north_italy", 10.9916, 45.4384, 0.68, 1.18, False, False),
    ("padua", "Padua", "Veneto · Italy", "north_italy", 11.8768, 45.4064, 0.54, 1.15, False, False),
    ("parma", "Parma", "Emilia-Romagna · Italy", "north_italy", 10.3279, 44.8015, 0.42, 1.16, False, False),
    ("modena", "Modena", "Emilia-Romagna · Italy", "north_italy", 10.9252, 44.6471, 0.38, 1.15, False, False),
    ("trieste", "Trieste", "Friuli-VG · Italy", "north_italy", 13.7768, 45.6495, 0.41, 1.12, True, False),
]
for args in IT_CITIES:
    add_city(*args)

# Southern England (15 cities)
GB_CITIES = [
    ("london", "London", "Greater London · UK", "south_england", -0.1276, 51.5072, 9.5, 1.4, False, True),
    ("brighton", "Brighton", "East Sussex · UK", "south_england", -0.1372, 50.8225, 0.49, 1.18, True, False),
    ("southampton", "Southampton", "Hampshire · UK", "south_england", -1.4044, 50.9097, 0.62, 1.14, True, True),
    ("bristol", "Bristol", "Bristol · UK", "south_england", -2.5879, 51.4545, 0.96, 1.22, True, True),
    ("dover", "Dover", "Kent · UK", "south_england", 1.3134, 51.1279, 0.14, 1.06, True, False),
    ("folkestone", "Folkestone", "Kent · UK", "south_england", 1.1695, 51.0814, 0.12, 1.05, True, False),
    ("ashford", "Ashford", "Kent · UK", "south_england", 0.8746, 51.1465, 0.18, 1.09, False, False),
    ("canterbury", "Canterbury", "Kent · UK", "south_england", 1.0789, 51.2802, 0.16, 1.12, False, False),
    ("portsmouth", "Portsmouth", "Hampshire · UK", "south_england", -1.0880, 50.8198, 0.46, 1.10, True, False),
    ("bournemouth", "Bournemouth", "Dorset · UK", "south_england", -1.8808, 50.7192, 0.42, 1.12, True, False),
    ("reading", "Reading", "Berkshire · UK", "south_england", -0.9781, 51.4543, 0.45, 1.22, False, False),
    ("oxford", "Oxford", "Oxfordshire · UK", "south_england", -1.2577, 51.7520, 0.36, 1.24, False, False),
    ("bath", "Bath", "Somerset · UK", "south_england", -2.3590, 51.3758, 0.18, 1.20, False, False),
    ("exeter", "Exeter", "Devon · UK", "south_england", -3.5339, 50.7184, 0.28, 1.12, False, False),
    ("plymouth", "Plymouth", "Devon · UK", "south_england", -4.1427, 50.3755, 0.36, 1.06, True, False),
    ("cambridge", "Cambridge", "Cambridgeshire · UK", "south_england", 0.1218, 52.2053, 0.32, 1.28, False, False),
]
for args in GB_CITIES:
    add_city(*args)

# 6. Signature International Corridors (for quick discoverability & 1-tap build/focus!)
international_corridors = [
    {
        "id": "eurostar_london_paris",
        "name": "Eurostar (Channel Tunnel)",
        "fromCityId": "paris",
        "toCityId": "london",
        "recommendedClass": "lgv_320",
        "badge": "Subsea Tunnel",
        "regionRequired": "south_england",
    },
    {
        "id": "channel_dover_calais",
        "name": "Channel Tunnel Link",
        "fromCityId": "calais",
        "toCityId": "folkestone",
        "recommendedClass": "intercity_200",
        "badge": "Subsea Tunnel",
        "regionRequired": "south_england",
    },
    {
        "id": "lyon_turin_frejus",
        "name": "Lyon – Turin (Fréjus Tunnel)",
        "fromCityId": "lyon",
        "toCityId": "turin",
        "recommendedClass": "lgv_320",
        "badge": "Alpine Tunnel",
        "regionRequired": "north_italy",
    },
    {
        "id": "paris_cologne",
        "name": "Paris – Cologne Express",
        "fromCityId": "paris",
        "toCityId": "cologne",
        "recommendedClass": "lgv_320",
        "badge": "International",
        "regionRequired": "west_germany",
    },
    {
        "id": "paris_frankfurt",
        "name": "Paris – Frankfurt ICE/TGV",
        "fromCityId": "paris",
        "toCityId": "frankfurt",
        "recommendedClass": "lgv_320",
        "badge": "International",
        "regionRequired": "west_germany",
    },
    {
        "id": "paris_stuttgart",
        "name": "Paris – Stuttgart TGV Est",
        "fromCityId": "paris",
        "toCityId": "stuttgart",
        "recommendedClass": "lgv_320",
        "badge": "International",
        "regionRequired": "west_germany",
    },
    {
        "id": "nice_genoa",
        "name": "Nice – Genoa Riviera Line",
        "fromCityId": "nice",
        "toCityId": "genoa",
        "recommendedClass": "classic_160",
        "badge": "Coastal",
        "regionRequired": "north_italy",
    },
    {
        "id": "turin_milan_venice",
        "name": "Turin – Milan High-Speed",
        "fromCityId": "turin",
        "toCityId": "milan",
        "recommendedClass": "lgv_320",
        "badge": "High-Speed IT",
        "regionRequired": "north_italy",
    },
    {
        "id": "milan_bologna",
        "name": "Milan – Bologna AV",
        "fromCityId": "milan",
        "toCityId": "bologna",
        "recommendedClass": "lgv_320",
        "badge": "High-Speed IT",
        "regionRequired": "north_italy",
    },
    {
        "id": "milan_venice",
        "name": "Milan – Venice Serenissima",
        "fromCityId": "milan",
        "toCityId": "venice",
        "recommendedClass": "lgv_320",
        "badge": "High-Speed IT",
        "regionRequired": "north_italy",
    },
]

# Reproject startingRegions camera center so Launch frames Paris warmly!
paris_xy = proj(2.3522, 48.8566)
orleans_xy = proj(1.9093, 47.9029)
starting_regions = [
    {
        **OLD_WORLD["startingRegions"][0],
        "description": "Launch from Paris across France, then unlock Southern England via the Channel Tunnel, Western Germany, and Northern Italy.",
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
    "gridCols": 120,
    "gridRows": 103,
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

fr_count = sum(1 for c in cities if c["continent"] not in ("west_germany", "north_italy", "south_england"))
print(f"Wrote {OUT_WORLD} ({os.path.getsize(OUT_WORLD)/1024:.1f} KB)")
print(f"Regions: {len(continents)} | Landmasses: {len(landmasses)} | Neighbors: {len(neighbors)} | Rivers: {len(rivers)}")
print(f"Cities: {len(cities)} total ({fr_count} France [+{fr_count-79}], "
      f"{sum(1 for c in cities if c['continent']=='west_germany')} DE, "
      f"{sum(1 for c in cities if c['continent']=='north_italy')} IT, "
      f"{sum(1 for c in cities if c['continent']=='south_england')} UK)")
print("Paris XY:", paris_xy, "London XY:", proj(-0.1276, 51.5072), "Cologne XY:", proj(6.9603, 50.9375), "Milan XY:", proj(9.19, 45.4642))
