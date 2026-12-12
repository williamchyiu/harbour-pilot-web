#!/usr/bin/env python3
"""Measure the boat GLBs: bounds, bow direction and hull depth.

    python tools/inspect_boats.py            # every boat
    python tools/inspect_boats.py dukling    # one game key

The game drives every boat along local +Z (after `headingOffset`) and sinks it by
`draft`, so for each model this prints:
  * bounds in glTF space (+Y up, keel should sit at y=0, centred on X/Z);
  * which end is the bow: hull beam near the waterline at the +Z and -Z ends
    (bows taper, transoms do not) and the sheer height at each end;
  * the hull depth: the height where the hull stops being full-length, so a
    draft can be checked against how much freeboard is left.
"""

from __future__ import annotations

import json
import math
import os
import re
import struct
import sys

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BOATS = os.path.join(ROOT, "assets", "models", "boats")
CONFIG = os.path.join(ROOT, "src", "config.js")

COMPONENTS = {5126: np.float32, 5123: np.uint16, 5125: np.uint32, 5121: np.uint8}
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


def vessel_specs() -> dict[str, dict]:
    """Pull key -> {file, draft, headingOffset} out of config.js without a JS runtime."""
    text = open(CONFIG, encoding="utf-8").read()
    block = text[text.index("export const VESSELS"):text.index("export const BOAT_ORDER")]
    specs = {}
    for m in re.finditer(r"\n  (\w+): \{(.*?)\n  \},", block, re.S):
        body = m.group(2)
        file = re.search(r'file: "([^"]+)"', body).group(1)
        draft = float(re.search(r"draft: ([\d.]+)", body).group(1))
        ho = re.search(r"headingOffset: ([^,\n]+)", body)
        offset = 0.0
        if ho:
            expr = ho.group(1).strip().replace("Math.PI", str(math.pi))
            offset = float(eval(expr, {"__builtins__": {}}))  # config literal, e.g. Math.PI
        specs[m.group(1)] = {"file": file, "draft": draft, "headingOffset": offset}
    return specs


def node_matrix(node: dict) -> np.ndarray:
    if "matrix" in node:
        return np.array(node["matrix"], dtype=np.float64).reshape(4, 4).T
    t = node.get("translation", [0, 0, 0])
    x, y, z, w = node.get("rotation", [0, 0, 0, 1])
    s = node.get("scale", [1, 1, 1])
    r = np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ])
    m = np.eye(4)
    m[:3, :3] = r * np.array(s)
    m[:3, 3] = t
    return m


def load_positions(path: str) -> np.ndarray:
    data = open(path, "rb").read()
    magic, _version, _length = struct.unpack_from("<III", data, 0)
    assert magic == 0x46546C67, "not a GLB"
    offset = 12
    gltf, binary = None, b""
    while offset < len(data):
        size, kind = struct.unpack_from("<II", data, offset)
        chunk = data[offset + 8: offset + 8 + size]
        if kind == 0x4E4F534A:
            gltf = json.loads(chunk)
        elif kind == 0x004E4942:
            binary = chunk
        offset += 8 + size

    def accessor(index: int) -> np.ndarray:
        acc = gltf["accessors"][index]
        view = gltf["bufferViews"][acc["bufferView"]]
        dtype = np.dtype(COMPONENTS[acc["componentType"]])
        width = WIDTH[acc["type"]]
        start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
        stride = view.get("byteStride", dtype.itemsize * width)
        rows = []
        for i in range(acc["count"]):
            rows.append(np.frombuffer(binary, dtype=dtype, count=width, offset=start + i * stride))
        return np.array(rows, dtype=np.float64)

    points = []

    def walk(index: int, parent: np.ndarray) -> None:
        node = gltf["nodes"][index]
        world = parent @ node_matrix(node)
        if "mesh" in node:
            for prim in gltf["meshes"][node["mesh"]]["primitives"]:
                p = accessor(prim["attributes"]["POSITION"])
                p = np.c_[p, np.ones(len(p))] @ world.T
                points.append(p[:, :3])
        for child in node.get("children", []):
            walk(child, world)

    scene = gltf["scenes"][gltf.get("scene", 0)]
    for root in scene["nodes"]:
        walk(root, np.eye(4))
    return np.vstack(points)


def beam_at(points: np.ndarray, z0: float, z1: float, y0: float, y1: float) -> float:
    sel = points[(points[:, 2] >= z0) & (points[:, 2] <= z1) & (points[:, 1] >= y0) & (points[:, 1] <= y1)]
    if len(sel) == 0:
        return 0.0
    return float(sel[:, 0].max() - sel[:, 0].min())


def hull_depth(points: np.ndarray, length: float) -> float:
    """Lowest height where the model is no longer at least 70% of the full length."""
    top = points[:, 1].max()
    y = 0.25
    while y < top:
        band = points[(points[:, 1] >= y - 0.25) & (points[:, 1] < y + 0.25)]
        if len(band) and (band[:, 2].max() - band[:, 2].min()) < length * 0.7:
            return y
        y += 0.25
    return top


def inspect(key: str, spec: dict) -> dict:
    p = load_positions(os.path.join(BOATS, spec["file"] + ".glb"))
    lo, hi = p.min(axis=0), p.max(axis=0)
    length = hi[2] - lo[2]
    end = length * 0.12
    wl = (spec["draft"] * 0.5, spec["draft"] * 1.6)
    beam_plus = beam_at(p, hi[2] - end, hi[2], *wl)
    beam_minus = beam_at(p, lo[2], lo[2] + end, *wl)
    sheer_plus = float(p[p[:, 2] >= hi[2] - end][:, 1].max())
    sheer_minus = float(p[p[:, 2] <= lo[2] + end][:, 1].max())
    # Bow = the end that tapers at the waterline.
    raw_bow = "+Z" if beam_plus < beam_minus else "-Z"
    flipped = abs(math.cos(spec["headingOffset"]) + 1) < 1e-6
    game_bow = ("-Z" if raw_bow == "+Z" else "+Z") if flipped else raw_bow
    depth = hull_depth(p, length)
    return {
        "key": key,
        "bounds_min": [round(float(v), 2) for v in lo],
        "bounds_max": [round(float(v), 2) for v in hi],
        "centre_xz": [round(float((lo[0] + hi[0]) / 2), 2), round(float((lo[2] + hi[2]) / 2), 2)],
        "beam_wl_+Z": round(beam_plus, 2),
        "beam_wl_-Z": round(beam_minus, 2),
        "sheer_+Z": round(sheer_plus, 2),
        "sheer_-Z": round(sheer_minus, 2),
        "model_bow": raw_bow,
        "headingOffset": round(spec["headingOffset"], 3),
        "game_bow": game_bow,
        "bow_ok": game_bow == "+Z",
        "hull_depth": round(depth, 2),
        "draft": spec["draft"],
        "freeboard": round(depth - spec["draft"], 2),
        "submerged_pct": round(100 * spec["draft"] / max(depth, 0.01)),
    }


def main() -> None:
    specs = vessel_specs()
    keys = [a for a in sys.argv[1:] if a in specs] or list(specs)
    for key in keys:
        print(json.dumps(inspect(key, specs[key]), ensure_ascii=False))


if __name__ == "__main__":
    main()
