# -*- coding: utf-8 -*-
"""Comprime l'export Overpass in un formato compatto per l'app browser.

Coordinate come interi (1e-5 gradi) delta-encodati rispetto a un'origine.
"""
import json, os, math

SRC = "export.geojson"
OUT = "data/pescara.json"
os.makedirs(os.path.dirname(OUT), exist_ok=True)

BBOX = (42.4480, 14.1990, 42.4800, 14.2320)  # s, w, n, e
S = 100000.0  # 1e-5 gradi ≈ 1,1 m

ROAD_CLASS = {
    "motorway": 0, "trunk": 0, "primary": 0,
    "secondary": 1, "tertiary": 1,
    "motorway_link": 2, "trunk_link": 2, "primary_link": 2,
    "secondary_link": 2, "tertiary_link": 2,
    "residential": 3, "unclassified": 3, "living_street": 3, "pedestrian": 3,
    "cycleway": 4,
    "footway": 5, "path": 5, "steps": 5,
    "service": 6,
}
# classi percorribili a piedi/bici
FOOTABLE = {1, 2, 3, 4, 5, 6}

d = json.load(open(SRC))

def inbox(c):
    s, w, n, e = BBOX
    return w <= c[0] <= e and s <= c[1] <= n

def enc(coords):
    """delta encoding su interi"""
    out = []
    px = py = 0
    for c in coords:
        x = int(round(c[0] * S)); y = int(round(c[1] * S))
        out.append(x - px); out.append(y - py)
        px, py = x, y
    return out

def simplify(coords, tol_deg):
    """Douglas-Peucker leggero"""
    if len(coords) < 3:
        return coords
    def dp(pts):
        if len(pts) < 3:
            return pts
        a, b = pts[0], pts[-1]
        dx, dy = b[0] - a[0], b[1] - a[1]
        nn = math.hypot(dx, dy)
        best, bi = -1, 0
        for i in range(1, len(pts) - 1):
            p = pts[i]
            if nn == 0:
                dist = math.hypot(p[0] - a[0], p[1] - a[1])
            else:
                dist = abs(dy * p[0] - dx * p[1] + b[0] * a[1] - b[1] * a[0]) / nn
            if dist > best:
                best, bi = dist, i
        if best <= tol_deg:
            return [a, b]
        return dp(pts[:bi + 1])[:-1] + dp(pts[bi:])
    return dp(list(coords))

buildings, greens, waters, river, roads = [], [], [], [], []
names, name_idx = [], {}
shore = []

SHORE = {"Lungomare Cristoforo Colombo", "Viale della Riviera"}

for f in d["features"]:
    p = f.get("properties", {})
    g = f["geometry"]
    if g["type"] == "LineString":
        cs = [c for c in g["coordinates"] if inbox(c)]
        if len(cs) < 2:
            continue
        if "highway" in p:
            cls = ROAD_CLASS.get(p["highway"])
            if cls is None:
                continue
            nm = p.get("name")
            if nm:
                if nm not in name_idx:
                    name_idx[nm] = len(names); names.append(nm)
                ni = name_idx[nm]
            else:
                ni = -1
            # niente semplificazione sulle strade: servono al routing
            roads.append([cls, ni] + enc(cs))
            if nm in SHORE:
                shore.extend(cs)
        elif p.get("waterway") == "river":
            river.append(enc(simplify(cs, 0.00004)))
    elif g["type"] == "Polygon":
        ring = [c for c in g["coordinates"][0] if inbox(c)]
        if len(ring) < 4:
            continue
        if "building" in p:
            buildings.append(enc(simplify(ring, 0.000025)))
        elif p.get("natural") == "water" or p.get("waterway") == "boatyard":
            waters.append(enc(simplify(ring, 0.00003)))
        elif "leisure" in p or "landuse" in p:
            greens.append(enc(simplify(ring, 0.00004)))

shore.sort(key=lambda c: c[1])
shore = [c for i, c in enumerate(shore) if i % 4 == 0]

out = {
    "scale": S,
    "bbox": BBOX,
    "names": names,
    "roads": roads,
    "buildings": buildings,
    "greens": greens,
    "waters": waters,
    "river": river,
    "shore": enc(shore),
    "anchors": {
        "Ex Caserma di Cocco": [42.4537419, 14.2217907],
        "Ponte del Mare": [42.4671288, 14.2249079],
        "Piazza della Rinascita": [42.4723349, 14.2090477],
        "Piazza Unione": [42.4623578, 14.2146685],
        "Via Socrate": [42.4565897, 14.2194504],
        "Via Nicola Fabrizi": [42.4700796, 14.2120211],
        "Corso Vittorio Emanuele II": [42.4686125, 14.2078204],
        "Stadio del Mare": [42.4739712, 14.2116751],
        "Pescara Centrale": [42.4686275, 14.2040009],
    },
}

json.dump(out, open(OUT, "w"), separators=(",", ":"))
sz = os.path.getsize(OUT)
print(f"strade {len(roads)} · edifici {len(buildings)} · verde {len(greens)} · acqua {len(waters)} · nomi {len(names)}")
print(f"{OUT} · {sz/1e6:.2f} MB")
os.system(f"gzip -kf9 {OUT}")
print(f"gzip · {os.path.getsize(OUT + '.gz')/1e6:.2f} MB")
