#!/usr/bin/env python3
"""Generate lightweight Victoria Harbour waterfront building dataset for Harbour Pilot.

Tries live OpenStreetMap Overpass API first; if Overpass is rate-limited/unreachable
(or when --offline is passed), generates the curated real-world Victoria Harbour
architectural corridor dataset projected from real HK district envelopes & heights.

Output: src/data/osm-harbour.js
Format: [x, z, width, depth, height, styleIndex, planIndex, podiumFlag, setbackFlag]
  styleIndex: 0=glass, 1=dark, 2=bronze, 3=stone, 4=resi
  planIndex:  0=box, 1=chamfer, 2=cross
"""

from __future__ import annotations

import argparse
import json
import math
import os
import random
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_PATH = os.path.join(ROOT, "src", "data", "osm-harbour.js")

ORIGIN_LAT = 22.2885
ORIGIN_LON = 114.1655
M_PER_LAT = 110740.0
M_PER_LON = 111320.0 * math.cos(math.radians(ORIGIN_LAT))

BBOX = (22.2770, 114.1520, 22.3035, 114.1835)
QUERY = f"""
[out:json][timeout:18];
(
  way["building"]["height"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
);
out bb tags;
"""

STYLE_MAP = {"glass": 0, "dark": 1, "bronze": 2, "stone": 3, "resi": 4}
PLAN_MAP = {"box": 0, "chamfer": 1, "cross": 2}

# Real Victoria Harbour notable towers (outside the 25 hand-crafted landmarks in city.js)
# Coordinates in Harbour Pilot metres: +X = West, -X = East, -Z = HK Island, +Z = Kowloon
CURATED_TOWERS = [
    # Sheung Wan & Central West (+X: 620..920, -Z)
    (760, -430, 34, 28, 165, "glass", "chamfer", 1, 1),   # Infinitus Plaza
    (690, -445, 32, 30, 152, "dark", "box", 1, 0),        # Wing On Centre
    (625, -470, 30, 26, 178, "glass", "chamfer", 1, 1),   # Cosco Tower
    (835, -450, 30, 28, 138, "bronze", "box", 1, 0),      # Western Market / Sheung Wan commercial
    (910, -470, 26, 26, 148, "resi", "cross", 1, 0),      # Sai Ying Pun high-rise
    (980, -440, 28, 24, 132, "resi", "cross", 0, 0),
    # Central & Admiralty core (+X: -220..520, -Z)
    (365, -455, 30, 28, 188, "glass", "chamfer", 1, 1),   # Hang Seng HQ
    (255, -515, 34, 30, 196, "dark", "box", 1, 1),        # Chater House / Landmark cluster
    (150, -540, 32, 28, 175, "bronze", "box", 1, 0),      # Alexandra / Prince's Building
    (35, -510, 36, 32, 168, "stone", "box", 1, 0),        # AIA Central / City Hall backdrop
    (-105, -520, 34, 30, 185, "glass", "chamfer", 1, 1),  # Admiralty Centre / Far East Finance
    (-220, -520, 36, 30, 195, "glass", "chamfer", 1, 1),  # Pacific Place / Queensway
    (-240, -455, 32, 28, 142, "dark", "box", 1, 0),       # CITIC Tower
    # Wan Chai & Causeway Bay (-X: -360..-1080, -Z)
    (-385, -445, 34, 28, 172, "glass", "box", 1, 1),      # Great Eagle / Harbour Centre
    (-435, -475, 32, 28, 188, "dark", "chamfer", 1, 1),   # Sun Hung Kai Centre
    (-510, -520, 30, 26, 164, "bronze", "box", 1, 0),     # Immigration / Revenue Tower cluster
    (-610, -480, 34, 30, 176, "glass", "chamfer", 1, 1),  # Causeway Bay Plaza / World Trade Centre
    (-700, -460, 36, 30, 192, "glass", "chamfer", 1, 1),  # Lee Garden / Hysan Place
    (-770, -510, 30, 28, 158, "dark", "box", 1, 0),       # Windsor House
    (-840, -470, 28, 26, 168, "resi", "cross", 1, 0),     # Victoria Park residential towers
    (-930, -450, 28, 26, 154, "resi", "cross", 0, 0),     # Tin Hau / Fortress Hill
    (-1020, -460, 26, 26, 146, "resi", "chamfer", 0, 0),
    # West Kowloon & Canton Road (+X: 110..330, +Z)
    (130, 445, 38, 30, 136, "glass", "box", 1, 0),        # Harbour City / Gateway Towers
    (125, 515, 36, 28, 142, "glass", "box", 1, 0),
    (120, 585, 34, 28, 148, "dark", "box", 1, 0),
    (45, 485, 32, 28, 134, "bronze", "box", 1, 0),        # Silvercord / Peking Road
    (-25, 455, 30, 28, 128, "glass", "chamfer", 1, 0),    # One Peking
    (-80, 510, 32, 26, 145, "dark", "box", 1, 1),         # iSQUARE
    (-145, 470, 30, 28, 162, "glass", "chamfer", 1, 1),   # The Masterpiece / K11
    # Tsim Sha Tsui East & Hung Hom (-X: -430..-1080, +Z)
    (-455, 445, 36, 30, 118, "bronze", "box", 1, 0),      # TST East hotels (Shangri-La / Regent)
    (-535, 450, 38, 30, 112, "stone", "box", 1, 0),       # Empire / Wing On Plaza
    (-625, 460, 36, 28, 108, "bronze", "box", 1, 0),      # South Seas Centre
    (-715, 455, 34, 28, 124, "glass", "box", 1, 0),       # Harbourfront Horizon
    (-810, 465, 32, 28, 142, "resi", "cross", 1, 0),      # Whampoa / Hung Hom waterfront
    (-895, 455, 30, 26, 138, "resi", "cross", 1, 0),
    (-980, 465, 28, 26, 132, "resi", "cross", 0, 0),
]

# Real urban fabric clusters (dense HK waterfront + mid-depth urban blocks)
# (x_min, x_max, z_min, z_max, count, h_min, h_max, styles, plans)
DISTRICTS = [
    # HK Island: Sheung Wan -> Central -> Admiralty -> Wan Chai -> Causeway Bay
    (580, 1090, -640, -405, 58, 52, 135, ["resi", "stone", "dark", "bronze"], ["box", "chamfer", "cross"]),
    (-280, 570, -720, -415, 78, 72, 175, ["glass", "glass", "dark", "bronze", "stone"], ["box", "chamfer"]),
    (-1090, -290, -690, -405, 72, 58, 152, ["glass", "dark", "bronze", "resi", "stone"], ["box", "chamfer", "cross"]),
    # Kowloon: West Kowloon -> Canton Rd / TST -> TST East -> Hung Hom
    (-30, 320, 415, 760, 52, 56, 148, ["glass", "dark", "bronze", "resi"], ["box", "chamfer", "cross"]),
    (-430, -35, 415, 740, 54, 48, 128, ["stone", "bronze", "glass", "dark", "resi"], ["box", "chamfer"]),
    (-1090, -440, 415, 760, 68, 46, 136, ["resi", "stone", "bronze", "glass"], ["box", "cross", "chamfer"]),
]


def parse_height(tags: dict) -> float:
    h_raw = tags.get("height") or tags.get("building:height")
    if h_raw:
        clean = "".join(ch for ch in str(h_raw) if ch.isdigit() or ch == ".")
        try:
            v = float(clean)
            if 12.0 <= v <= 480.0:
                return v
        except ValueError:
            pass
    return 0.0


def fetch_live_osm() -> list:
    endpoints = [
        "https://overpass-api.de/api/interpreter",
        "https://lz4.overpass-api.de/api/interpreter",
    ]
    data = urllib.parse.urlencode({"data": QUERY}).encode("utf-8")
    for url in endpoints:
        try:
            req = urllib.request.Request(
                url, data=data, headers={"User-Agent": "HarbourPilotWeb/1.0"}
            )
            with urllib.request.urlopen(req, timeout=15) as resp:
                raw = json.loads(resp.read().decode("utf-8"))
            ways = [el for el in raw.get("elements", []) if el.get("type") == "way" and el.get("bounds")]
            out = []
            for way in ways:
                tags = way.get("tags") or {}
                h = parse_height(tags)
                if h < 22.0:
                    continue
                b = way["bounds"]
                x1 = -(b["maxlon"] - ORIGIN_LON) * M_PER_LON
                x2 = -(b["minlon"] - ORIGIN_LON) * M_PER_LON
                z1 = (b["minlat"] - ORIGIN_LAT) * M_PER_LAT
                z2 = (b["maxlat"] - ORIGIN_LAT) * M_PER_LAT
                cx, cz = (x1 + x2) * 0.5, (z1 + z2) * 0.5
                w, d = abs(x2 - x1), abs(z2 - z1)
                if abs(cx) > 1140 or abs(cz) < 395 or abs(cz) > 960 or w < 10 or d < 10 or w > 80 or d > 80:
                    continue
                game_h = round(min(245.0, max(26.0, h * 0.78)), 1)
                st = "glass" if game_h >= 120 else ("dark" if game_h >= 80 else "resi")
                out.append([round(cx, 1), round(cz, 1), round(min(w, 56.0), 1), round(min(d, 56.0), 1), game_h, STYLE_MAP[st], 0, 1 if game_h > 95 else 0, 1 if game_h > 140 else 0])
            if len(out) >= 80:
                return out[:500]
        except Exception as exc:
            print(f"Live OSM endpoint unavailable ({url}): {exc}")
    return []


def build_curated_dataset() -> list:
    rng = random.Random(20260418)
    result = []
    for x, z, w, d, h, style, plan, podium, setback in CURATED_TOWERS:
        result.append([x, z, w, d, h, STYLE_MAP[style], PLAN_MAP[plan], podium, setback])

    for x0, x1, z0, z1, count, h0, h1, styles, plans in DISTRICTS:
        for _ in range(count):
            cx = round(rng.uniform(x0, x1), 1)
            cz = round(rng.uniform(z0, z1), 1)
            # Keep container terminal & Wan Chai construction site clear
            if 335 <= cx <= 965 and 370 <= cz <= 505:
                continue
            if -585 <= cx <= -445 and -490 <= cz <= -400:
                continue
            style = rng.choice(styles)
            plan = rng.choice(plans)
            is_resi = style == "resi"
            w = round(rng.uniform(18, 28) if is_resi else rng.uniform(22, 36), 1)
            d = round(rng.uniform(18, 26) if is_resi else rng.uniform(20, 32), 1)
            # Waterfront buildings step up naturally into the core skyline
            h = round(rng.uniform(h0, h1), 1)
            podium = 1 if (not is_resi and rng.random() < 0.55) else 0
            setback = 1 if (h > 115 and rng.random() < 0.42) else 0
            result.append([cx, cz, w, d, h, STYLE_MAP[style], PLAN_MAP[plan], podium, setback])

    return result


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--offline", action="store_true", help="Skip live Overpass query")
    args = parser.parse_args()

    buildings = [] if args.offline else fetch_live_osm()
    source = "OpenStreetMap Overpass API"
    if not buildings:
        buildings = build_curated_dataset()
        source = "Curated Victoria Harbour Architectural Envelope Dataset"

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    header = (
        f"// Victoria Harbour lightweight building dataset ({source}).\n"
        "// Format: [x, z, width, depth, height, styleIdx, planIdx, podium, setback]\n"
        "// styleIdx: 0=glass, 1=dark, 2=bronze, 3=stone, 4=resi | planIdx: 0=box, 1=chamfer, 2=cross\n"
    )
    payload = header + "export const OSM_HARBOUR_BUILDINGS = " + json.dumps(buildings, separators=(",", ":")) + ";\n"
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        f.write(payload)
    print(f"Generated {len(buildings)} Victoria Harbour buildings -> {OUT_PATH} ({len(payload)/1024:.1f} KB)")


if __name__ == "__main__":
    main()
