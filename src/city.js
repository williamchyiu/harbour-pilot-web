import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { WORLD } from "./config.js";
import { OSM_HARBOUR_BUILDINGS } from "./data/osm-harbour.js";

// Hong Kong skyline: Hong Kong Island on the south shore (-Z), Kowloon on the north (+Z).
// +X is WEST, so Central sits at positive x and Causeway Bay / Hung Hom at negative x.

function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const smoothstep = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function canvasTexture(canvas, srgb = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// Facade tiles are 8 window columns x 16 floors. tileW / tileH are the real-world
// size of one tile in metres so windows and floors stay at a believable scale.
const STYLES = {
  glass: {
    kind: "curtain", tileW: 26, tileH: 60,
    facade: "#22394a", glassTop: "#7fa6b8", glass: "#3c6478", glassBottom: "#1d3644", mullion: "#9fb0b6", slab: "#56707a",
    floorLit: 0.55, lit: ["#e8f4ff", "#d6ecff", "#fff1d0"], metalness: 0.6, roughness: 0.16,
  },
  dark: {
    kind: "curtain", tileW: 26, tileH: 60,
    facade: "#1a2228", glassTop: "#4f6a78", glass: "#24394a", glassBottom: "#121e26", mullion: "#5c6b72", slab: "#2e3a40",
    floorLit: 0.5, lit: ["#e4f0ff", "#ffe6bb", "#cfe6ff"], metalness: 0.55, roughness: 0.2,
  },
  bronze: {
    kind: "curtain", tileW: 26, tileH: 60,
    facade: "#3d3428", glassTop: "#a4927a", glass: "#5c4e3c", glassBottom: "#2c241b", mullion: "#c2ae8c", slab: "#6e604c",
    floorLit: 0.5, lit: ["#ffe2b0", "#fff0d0", "#ffd49a"], metalness: 0.55, roughness: 0.22,
  },
  stone: {
    kind: "punched", tileW: 24, tileH: 58,
    facade: "#b3a996", glassTop: "#6d8288", glass: "#3b5056", glassBottom: "#26363b", mullion: "#d6ccb8", slab: "#9c917e",
    floorLit: 0.45, lit: ["#ffe6b8", "#e6f2ff", "#ffd59a"], metalness: 0.08, roughness: 0.7,
  },
  resi: {
    kind: "resi", tileW: 18, tileH: 46,
    facade: "#d9d4c8", glassTop: "#6a7f86", glass: "#3a4c53", glassBottom: "#273439", mullion: "#efebe2", slab: "#c4bdae",
    winLit: 0.5, lit: ["#f2f8ff", "#e2f0ff", "#ffe4b4", "#ffd394", "#d8ffe8"], metalness: 0.04, roughness: 0.82,
  },
  porthole: {
    kind: "porthole", tileW: 22, tileH: 56,
    facade: "#e4e1d8", glass: "#33464d", mullion: "#f4f2ec", slab: "#cfcabe",
    winLit: 0.55, lit: ["#fff2d6", "#e8f4ff"], metalness: 0.1, roughness: 0.55,
  },
};

const RESI_TINTS = [0xf2ead8, 0xf3dcd2, 0xdceadf, 0xd8e4ee, 0xe9e6df, 0xf0e2c4, 0xe2d8e8, 0xd2dccf];

function makeFacade(style, seed) {
  const W = 512;
  const H = 1024;
  const cols = 8;
  const rows = 16;
  const rand = mulberry32(seed);
  const base = document.createElement("canvas");
  base.width = W; base.height = H;
  const b = base.getContext("2d");
  const glow = document.createElement("canvas");
  glow.width = W; glow.height = H;
  const g = glow.getContext("2d");
  const rough = document.createElement("canvas");
  rough.width = W; rough.height = H;
  const r = rough.getContext("2d");
  b.fillStyle = style.facade;
  b.fillRect(0, 0, W, H);
  g.fillStyle = "#000";
  g.fillRect(0, 0, W, H);
  // Concrete/stone walls stay matte; glass panes get low roughness for crisp harbour reflections.
  r.fillStyle = style.kind === "curtain" ? "#9a9a9a" : "#e2e2e2";
  r.fillRect(0, 0, W, H);
  const cw = W / cols;
  const ch = H / rows;
  const pick = (list) => list[Math.floor(rand() * list.length)];

  for (let row = 0; row < rows; row += 1) {
    const floorOn = rand() < (style.floorLit ?? 0);
    for (let col = 0; col < cols; col += 1) {
      let x; let y; let w; let h;
      if (style.kind === "curtain") {
        x = col * cw + cw * 0.04; y = row * ch + ch * 0.1; w = cw * 0.92; h = ch * 0.74;
      } else if (style.kind === "punched") {
        x = col * cw + cw * 0.2; y = row * ch + ch * 0.22; w = cw * 0.6; h = ch * 0.52;
      } else if (style.kind === "resi") {
        x = col * cw + cw * 0.14; y = row * ch + ch * 0.2; w = cw * 0.72; h = ch * 0.5;
      } else {
        x = col * cw + cw * 0.5; y = row * ch + ch * 0.5; w = cw * 0.5; h = cw * 0.5;
      }

      if (style.kind === "porthole") {
        b.fillStyle = style.glass;
        b.beginPath();
        b.arc(x, y, w * 0.42, 0, Math.PI * 2);
        b.fill();
        r.fillStyle = "#2c2c2c";
        r.beginPath();
        r.arc(x, y, w * 0.42, 0, Math.PI * 2);
        r.fill();
      } else {
        const grad = b.createLinearGradient(x, y, x, y + h);
        grad.addColorStop(0, style.glassTop);
        grad.addColorStop(0.55, style.glass);
        grad.addColorStop(1, style.glassBottom);
        b.fillStyle = grad;
        b.fillRect(x, y, w, h);
        r.fillStyle = style.kind === "curtain" ? "#262626" : "#3a3a3a";
        r.fillRect(x, y, w, h);
        const sheen = b.createLinearGradient(x, y, x + w, y + h);
        sheen.addColorStop(0, "rgba(255,255,255,0.10)");
        sheen.addColorStop(0.5, "rgba(255,255,255,0)");
        sheen.addColorStop(1, "rgba(255,255,255,0.05)");
        b.fillStyle = sheen;
        b.fillRect(x, y, w, h);
        if (style.kind === "curtain") {
          b.fillStyle = style.mullion;
          b.fillRect(x + w * 0.5 - 1, y, 2, h);
        }
        if (style.kind === "resi") {
          // Hong Kong flats: window frames, the odd air-conditioner box and drying rack.
          b.fillStyle = style.mullion;
          b.fillRect(x, y + h * 0.48, w, 2);
          b.fillRect(x + w * 0.5 - 1, y, 2, h);
          if (rand() < 0.35) {
            b.fillStyle = "#b9b6ad";
            b.fillRect(x + w * (rand() < 0.5 ? 0.05 : 0.6), y + h + ch * 0.04, w * 0.32, ch * 0.16);
          }
        }
      }

      const lit = style.kind === "curtain" || style.kind === "punched"
        ? (floorOn ? rand() < 0.86 : rand() < 0.07)
        : rand() < style.winLit;
      if (lit) {
        g.globalAlpha = 0.55 + rand() * 0.45;
        g.fillStyle = pick(style.lit);
        if (style.kind === "porthole") {
          g.beginPath();
          g.arc(x, y, w * 0.42, 0, Math.PI * 2);
          g.fill();
        } else {
          g.fillRect(x, y, w, h);
        }
        g.globalAlpha = 1;
      }
    }
    if (style.kind !== "porthole") {
      b.fillStyle = style.slab;
      b.fillRect(0, row * ch + ch * 0.9, W, Math.max(2, ch * 0.08));
      r.fillStyle = "#d8d8d8";
      r.fillRect(0, row * ch + ch * 0.9, W, Math.max(2, ch * 0.08));
    }
  }
  if (style.kind === "curtain") {
    b.fillStyle = style.mullion;
    r.fillStyle = "#707070";
    for (let col = 0; col <= cols; col += 1) {
      b.fillRect(col * cw - 2, 0, 4, H);
      r.fillRect(col * cw - 2, 0, 4, H);
    }
  }
  return {
    map: canvasTexture(base, true),
    emissiveMap: canvasTexture(glow, true),
    roughnessMap: canvasTexture(rough, false),
  };
}

// Accumulates quads/triangles straight into typed arrays: thousands of walls, one draw call.
class Batch {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.uv = [];
    this.col = [];
    this.idx = [];
  }

  vertex(p, n, uv, c) {
    this.pos.push(p.x, p.y, p.z);
    this.nor.push(n.x, n.y, n.z);
    this.uv.push(uv[0], uv[1]);
    this.col.push(c.r, c.g, c.b);
  }

  // a-b-c-d counter-clockwise when seen from the side `normal` points to.
  quad(a, b, c, d, normal, uvs, color) {
    const e1 = new THREE.Vector3().subVectors(b, a);
    const e2 = new THREE.Vector3().subVectors(c, a);
    const face = new THREE.Vector3().crossVectors(e1, e2);
    let verts = [a, b, c, d];
    let tex = uvs;
    if (face.dot(normal) < 0) {
      verts = [a, d, c, b];
      tex = [uvs[0], uvs[3], uvs[2], uvs[1]];
    }
    const base = this.pos.length / 3;
    for (let i = 0; i < 4; i += 1) this.vertex(verts[i], normal, tex[i], color);
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  polygon(points3, normal, color) {
    const contour = points3.map((p) => new THREE.Vector2(p.x, p.z));
    const tris = THREE.ShapeUtils.triangulateShape(contour, []);
    for (const [i0, i1, i2] of tris) {
      const a = points3[i0];
      let b = points3[i1];
      let c = points3[i2];
      const face = new THREE.Vector3().crossVectors(
        new THREE.Vector3().subVectors(b, a), new THREE.Vector3().subVectors(c, a),
      );
      if (face.dot(normal) < 0) [b, c] = [c, b];
      const base = this.pos.length / 3;
      for (const p of [a, b, c]) this.vertex(p, normal, [p.x / 20, p.z / 20], color);
      this.idx.push(base, base + 1, base + 2);
    }
  }

  // City-wide batches can't be culled per building, so they stay out of the shadow pass.
  build(material, name, { castShadow = false } = {}) {
    if (!this.idx.length) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    geo.setIndex(this.idx.length > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, material);
    mesh.name = name;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    return mesh;
  }
}

function polygonArea(poly) {
  let a = 0;
  for (let i = 0; i < poly.length; i += 1) {
    const [x0, z0] = poly[i];
    const [x1, z1] = poly[(i + 1) % poly.length];
    a += x0 * z1 - x1 * z0;
  }
  return a / 2;
}

const rectPoly = (w, d) => [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];

// The cruciform plan of Hong Kong public-housing and private estate towers.
function crossPoly(w, d, arm = 0.36) {
  const ax = (w * arm) / 2;
  const az = (d * arm) / 2;
  const hx = w / 2;
  const hz = d / 2;
  return [
    [-ax, -hz], [ax, -hz], [ax, -az], [hx, -az], [hx, az], [ax, az],
    [ax, hz], [-ax, hz], [-ax, az], [-hx, az], [-hx, -az], [-ax, -az],
  ];
}

function chamferPoly(w, d, c = 0.22) {
  const cx = w * c;
  const cz = d * c;
  const hx = w / 2;
  const hz = d / 2;
  return [
    [-hx + cx, -hz], [hx - cx, -hz], [hx, -hz + cz], [hx, hz - cz],
    [hx - cx, hz], [-hx + cx, hz], [-hx, hz - cz], [-hx, -hz + cz],
  ];
}

function circlePoly(r, n = 18) {
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const a = (i / n) * Math.PI * 2;
    out.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  return out;
}

export function islandGround(x, z) {
  const d = -z - 560;
  if (d <= 0) return 0;
  const t = smoothstep(0, 640, d);
  const profile = 235 + 150 * Math.exp(-(((x - 260) / 360) ** 2))
    + 55 * Math.sin(x * 0.0061 + 1.3) + 22 * Math.sin(x * 0.017 + 0.4);
  const bumps = 10 * Math.sin(x * 0.031 + z * 0.02) + 6 * Math.sin(x * 0.07 - z * 0.05);
  return t ** 1.3 * profile + bumps * t;
}

export function kowloonGround(x, z) {
  const d = z - 1020;
  if (d <= 0) return 0;
  const t = smoothstep(0, 520, d);
  const lion = 120 * Math.exp(-(((x + 140) / 260) ** 2));
  const profile = 190 + lion + 45 * Math.sin(x * 0.0052 + 0.6) + 20 * Math.sin(x * 0.019);
  return t ** 1.2 * profile + 8 * Math.sin(x * 0.04 + z * 0.03) * t;
}

export class City {
  constructor(scene, { quality = "high" } = {}) {
    this.scene = scene;
    this.quality = quality;
    this.group = new THREE.Group();
    this.group.name = "skyline";
    scene.add(this.group);
    this.batches = {};
    for (const key of Object.keys(STYLES)) this.batches[key] = new Batch();
    this.roofBatch = new Batch();
    this.solids = new Map();
    this.reserved = [];
    this.wheels = [];
    this.beams = [];
    this.ledFacades = [];
    this.signs = [];
    this.night = 0;

    this.materials = {};
    let i = 0;
    for (const [key, style] of Object.entries(STYLES)) {
      const tex = makeFacade(style, 1000 + i * 77);
      i += 1;
      tex.map.repeat.set(1, 1);
      this.materials[key] = new THREE.MeshStandardMaterial({
        map: tex.map,
        emissiveMap: tex.emissiveMap,
        roughnessMap: tex.roughnessMap,
        emissive: 0xffffff,
        emissiveIntensity: 0,
        metalness: style.metalness,
        roughness: 1.0,
        vertexColors: true,
        envMapIntensity: style.kind === "curtain" ? 1.15 : 0.72,
      });
      this.materials[key].name = `facade-${key}`;
    }
    const std = (o) => new THREE.MeshStandardMaterial(o);
    this.mat = {
      roof: std({ color: 0x59606a, metalness: 0.2, roughness: 0.85, vertexColors: true }),
      plant: std({ color: 0x4a5257, metalness: 0.35, roughness: 0.6 }),
      concrete: std({ color: 0xc9c4b8, metalness: 0.05, roughness: 0.8 }),
      white: std({ color: 0xe8e5dc, metalness: 0.05, roughness: 0.6 }),
      metal: std({ color: 0xaab4b8, metalness: 0.8, roughness: 0.3 }),
      gold: std({ color: 0xc89a4a, emissive: 0xffc46a, emissiveIntensity: 0.1, metalness: 0.9, roughness: 0.25 }),
      green: std({ color: 0x2f6a54, roughness: 0.7, metalness: 0.12 }),
      brick: std({ color: 0x9a5f45, roughness: 0.85, metalness: 0.05 }),
      dome: std({ color: 0xd8d4c8, metalness: 0.1, roughness: 0.55 }),
    };
    this.led = {};
    // `red` is the blinking aviation light, `crimson` a steady red band.
    for (const [k, c] of Object.entries({ white: 0xeaf6ff, cyan: 0x4fe8ff, magenta: 0xff4fb8, amber: 0xffb648, blue: 0x4f7dff, green: 0x5dff9a, red: 0xff3020, crimson: 0xff3a3a })) {
      this.led[k] = std({ color: 0x15191c, emissive: c, emissiveIntensity: 0.15, roughness: 0.5 });
    }
    this.ledKeys = ["white", "cyan", "magenta", "amber", "blue", "green"];

    this.buildTerrain();
    this.buildLandmarks();
    this.buildDistricts();
    this.finalize();
  }

  // ---------- low level builders ----------

  reserve(x, z, w, d, pad = 6) {
    this.reserved.push({ minX: x - w / 2 - pad, maxX: x + w / 2 + pad, minZ: z - d / 2 - pad, maxZ: z + d / 2 + pad });
  }

  isFree(x, z, w, d) {
    const minX = x - w / 2;
    const maxX = x + w / 2;
    const minZ = z - d / 2;
    const maxZ = z + d / 2;
    for (const r of this.reserved) {
      if (maxX > r.minX && minX < r.maxX && maxZ > r.minZ && minZ < r.maxZ) return false;
    }
    return true;
  }

  solid(key, geometry, x, y, z, ry = 0) {
    const material = this.mat[key] || this.led[key];
    if (!material) throw new Error(`Unknown city material ${key}`);
    geometry.applyMatrix4(new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z));
    if (!this.solids.has(material)) this.solids.set(material, []);
    this.solids.get(material).push(geometry);
  }

  box(key, x, y, z, w, h, d, ry = 0) {
    this.solid(key, new THREE.BoxGeometry(w, h, d), x, y + h / 2, z, ry);
  }

  /**
   * Extrudes a footprint polygon (local x/z, metres) into a faceted tower.
   * `topScale` < 1 tapers it. Returns the world-space top polygon.
   */
  prism({ x, z, poly, h, y0 = 0, style = "glass", color, rotate = 0, topScale = 1, roof = true }) {
    const batch = this.batches[style];
    const st = STYLES[style];
    const rand = mulberry32((Math.floor(x * 13 + z * 7 + h * 3) | 0) >>> 0);
    const col = color || new THREE.Color(1, 1, 1);
    const cos = Math.cos(rotate);
    const sin = Math.sin(rotate);
    const tf = (px, pz, s = 1) => [x + (px * s) * cos - (pz * s) * sin, z + (px * s) * sin + (pz * s) * cos];
    const sign = polygonArea(poly) >= 0 ? 1 : -1;
    const n = poly.length;
    const vTop = h / st.tileH;
    for (let i = 0; i < n; i += 1) {
      const j = (i + 1) % n;
      const [b0x, b0z] = tf(poly[i][0], poly[i][1]);
      const [b1x, b1z] = tf(poly[j][0], poly[j][1]);
      const [t0x, t0z] = tf(poly[i][0], poly[i][1], topScale);
      const [t1x, t1z] = tf(poly[j][0], poly[j][1], topScale);
      const dx = b1x - b0x;
      const dz = b1z - b0z;
      const len = Math.hypot(dx, dz);
      if (len < 0.01) continue;
      // Outward normal of a polygon edge depends on the polygon's winding (rotation keeps it).
      const normal = new THREE.Vector3(sign * dz, 0, -sign * dx).normalize();
      const u0 = Math.floor(rand() * 8) / 8;
      const u1 = u0 + Math.max(0.25, len / st.tileW);
      batch.quad(
        new THREE.Vector3(b0x, y0, b0z),
        new THREE.Vector3(b1x, y0, b1z),
        new THREE.Vector3(t1x, y0 + h, t1z),
        new THREE.Vector3(t0x, y0 + h, t0z),
        normal,
        [[u0, 0], [u1, 0], [u1, vTop], [u0, vTop]],
        col,
      );
    }
    const top = poly.map(([px, pz]) => tf(px, pz, topScale));
    if (roof) {
      const shade = 0.75 + rand() * 0.3;
      this.roofBatch.polygon(top.map(([px, pz]) => new THREE.Vector3(px, y0 + h, pz)), new THREE.Vector3(0, 1, 0), new THREE.Color(shade, shade, shade));
    }
    return top;
  }

  tower({
    x, z, w, d, h, y0 = 0, style = "glass", plan = "box", rotate = 0, color, rand = Math.random,
    podium = false, setback = false, crown = "auto", aviation = h > 110,
  }) {
    const poly = plan === "cross" ? crossPoly(w, d) : plan === "chamfer" ? chamferPoly(w, d) : plan === "round" ? circlePoly(Math.min(w, d) / 2) : rectPoly(w, d);
    let base = y0;
    if (podium) {
      const ph = 10 + rand() * 8;
      this.prism({ x, z, poly: rectPoly(w + 14, d + 12), h: ph, y0: base, style: rand() < 0.5 ? "stone" : "dark", rotate });
      base += ph;
    }
    let bodyH = h - (base - y0);
    if (setback && bodyH > 60) {
      const lower = bodyH * (0.62 + rand() * 0.12);
      this.prism({ x, z, poly, h: lower, y0: base, style, rotate, color });
      base += lower;
      bodyH -= lower;
      const s = 0.72 + rand() * 0.1;
      this.prism({ x, z, poly: poly.map(([a, b]) => [a * s, b * s]), h: bodyH, y0: base, style, rotate, color });
      w *= s; d *= s;
    } else {
      this.prism({ x, z, poly, h: bodyH, y0: base, style, rotate, color });
    }
    const top = y0 + h;
    const kind = crown === "auto" ? (style === "resi" ? (rand() < 0.6 ? "plant" : "flat") : ["plant", "plant", "spire", "led", "fin", "flat"][Math.floor(rand() * 6)]) : crown;
    if (kind === "plant" || kind === "led") {
      this.box("plant", x + (rand() - 0.5) * w * 0.2, top, z + (rand() - 0.5) * d * 0.2, w * (0.35 + rand() * 0.2), 3 + rand() * 4, d * (0.35 + rand() * 0.2), rotate);
      if (style === "resi" && rand() < 0.4) this.box("concrete", x - w * 0.25, top, z + d * 0.2, 3, 3.5, 3);
    }
    if (kind === "spire") {
      const cone = new THREE.ConeGeometry(Math.min(w, d) * 0.42, Math.min(w, d) * 0.9, 4);
      this.solid(rand() < 0.4 ? "gold" : "metal", cone, x, top + Math.min(w, d) * 0.45, z, rotate + Math.PI / 4);
    }
    if (kind === "fin") {
      this.box("metal", x, top, z, w * 0.9, 8 + rand() * 8, 1.2, rotate);
    }
    if (kind === "led" || (style !== "resi" && rand() < 0.22)) {
      const key = this.ledKeys[Math.floor(rand() * this.ledKeys.length)];
      const ring = 1.2;
      const yb = top - 3;
      this.box(key, x, yb, z - d / 2 - 0.3, w + 0.6, ring, 0.5, rotate);
      this.box(key, x, yb, z + d / 2 + 0.3, w + 0.6, ring, 0.5, rotate);
      this.box(key, x - w / 2 - 0.3, yb, z, 0.5, ring, d + 0.6, rotate);
      this.box(key, x + w / 2 + 0.3, yb, z, 0.5, ring, d + 0.6, rotate);
    }
    if (style !== "resi" && plan === "box" && rand() < 0.12) {
      const key = this.ledKeys[Math.floor(rand() * this.ledKeys.length)];
      for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        this.box(key, x + sx * (w / 2 + 0.25), base, z + sz * (d / 2 + 0.25), 0.6, top - base - 4, 0.6, rotate);
      }
    }
    if (aviation) {
      const mast = 6 + rand() * 12;
      this.solid("metal", new THREE.CylinderGeometry(0.35, 0.5, mast, 5), x + w * 0.2, top + mast / 2, z, 0);
      this.solid("red", new THREE.SphereGeometry(0.9, 8, 6), x + w * 0.2, top + mast, z, 0);
    }
  }

  // ---------- terrain ----------

  buildTerrain() {
    const make = (zStart, zEnd, heightFn, palette, segX = 120, segZ = 44) => {
      const width = 2900;
      const depth = Math.abs(zEnd - zStart);
      const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
      geo.rotateX(-Math.PI / 2);
      const pos = geo.attributes.position;
      const colors = new Float32Array(pos.count * 3);
      const zc = (zStart + zEnd) / 2;
      const low = new THREE.Color(palette[0]);
      const mid = new THREE.Color(palette[1]);
      const high = new THREE.Color(palette[2]);
      const rock = new THREE.Color(palette[3]);
      const c = new THREE.Color();
      for (let i = 0; i < pos.count; i += 1) {
        const x = pos.getX(i);
        const z = pos.getZ(i) + zc;
        const y = heightFn(x, z);
        pos.setXYZ(i, x, y - 1.5, z);
        const t = Math.min(1, y / 330);
        c.copy(low).lerp(mid, smoothstep(0, 0.45, t)).lerp(high, smoothstep(0.45, 1, t));
        const n = Math.sin(x * 0.045) * Math.sin(z * 0.06) + Math.sin(x * 0.11 + z * 0.07) * 0.5;
        if (n > 0.85) c.lerp(rock, 0.45);
        c.multiplyScalar(0.92 + n * 0.06);
        colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
      }
      geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 }));
      mesh.receiveShadow = true;
      mesh.name = "hills";
      this.group.add(mesh);
      return mesh;
    };
    make(-540, -1560, islandGround, [0x55704a, 0x3f6440, 0x587a4e, 0x7c7d70]);
    make(1000, 1560, kowloonGround, [0x5a7150, 0x44653f, 0x5b7a50, 0x82806f]);
  }

  // ---------- landmarks ----------

  beam(x, y, z, color, phase, lean) {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, z);
    const geo = new THREE.CylinderGeometry(0.35, 5, 900, 10, 1, true);
    geo.translate(0, 450, 0);
    const mat = new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    pivot.add(mesh);
    pivot.visible = false;
    this.group.add(pivot);
    this.beams.push({ pivot, mat, phase, lean });
  }

  ledPanel(x, y, z, w, h, ry, hueOffset = 0, speed = 0.05) {
    const mat = new THREE.MeshStandardMaterial({ color: 0x0c1014, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.4, metalness: 0.2 });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = ry;
    this.group.add(mesh);
    this.ledFacades.push({ mat, hueOffset, speed });
    return mesh;
  }

  addIFC(x, z) {
    this.reserve(x, z, 90, 60);
    this.prism({ x, z, poly: rectPoly(90, 56), h: 18, style: "stone" });
    const s = new THREE.Color(0.86, 0.94, 1.0);
    // Two IFC: a square tower with chamfered corners stepping in towards the top.
    const tx = x + 14;
    this.prism({ x: tx, z, poly: chamferPoly(46, 46, 0.18), h: 150, y0: 18, style: "glass", color: s });
    this.prism({ x: tx, z, poly: chamferPoly(41, 41, 0.18), h: 60, y0: 168, style: "glass", color: s });
    this.prism({ x: tx, z, poly: chamferPoly(36, 36, 0.18), h: 24, y0: 228, style: "glass", color: s });
    for (const [fx, fz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      this.box("metal", tx + fx * 15, 252, z + fz * 15, 2.5, 22, 2.5, Math.PI / 4);
    }
    this.box("white", tx, 251, z, 22, 2, 22);
    this.beam(tx, 262, z, 0x7ad8ff, 0, 1);
    this.beam(tx, 262, z, 0x9bff9a, 2.1, 1);
    // One IFC to the east of it.
    this.prism({ x: x - 34, z: z + 6, poly: chamferPoly(30, 30, 0.2), h: 118, y0: 18, style: "glass", color: s });
    this.box("plant", x - 34, 136, z + 6, 16, 4, 16);
  }

  addJardine(x, z) {
    this.reserve(x, z, 40, 40);
    this.prism({ x, z, poly: rectPoly(36, 36), h: 110, style: "porthole", color: new THREE.Color(1, 1, 0.98) });
    this.box("plant", x, 110, z, 18, 5, 18);
  }

  addExchangeSquare(x, z) {
    this.reserve(x, z, 80, 46);
    const c = new THREE.Color(1, 0.96, 0.88);
    this.prism({ x, z, poly: rectPoly(80, 44), h: 14, style: "stone" });
    this.prism({ x: x - 18, z, poly: chamferPoly(30, 30, 0.12), h: 104, y0: 14, style: "bronze", color: c });
    this.prism({ x: x + 22, z: z - 4, poly: chamferPoly(28, 28, 0.12), h: 94, y0: 14, style: "bronze", color: c });
  }

  addTheCenter(x, z) {
    this.reserve(x, z, 44, 44);
    this.prism({ x, z, poly: chamferPoly(38, 38, 0.3), h: 196, style: "dark", color: new THREE.Color(0.78, 0.84, 0.92) });
    for (let i = 0; i < 4; i += 1) {
      const s = 1 - i * 0.18;
      this.prism({ x, z, poly: chamferPoly(38 * s, 38 * s, 0.3), h: 4, y0: 196 + i * 5, style: "dark", roof: i === 3 });
    }
    // Its famous colour-changing horizontal light bands.
    for (const y of [60, 100, 140, 180]) {
      for (let k = 0; k < 4; k += 1) {
        const a = (k / 4) * Math.PI * 2;
        this.ledPanel(x + Math.sin(a) * 19.3, y, z + Math.cos(a) * 19.3, 15, 1.4, a, k * 0.05 + y * 0.002, 0.06);
      }
    }
    this.solid("metal", new THREE.CylinderGeometry(0.4, 0.6, 26, 5), x, 228, z);
    this.solid("red", new THREE.SphereGeometry(1, 8, 6), x, 241, z);
  }

  addHSBC(x, z) {
    this.reserve(x, z, 60, 40);
    const c = new THREE.Color(0.86, 0.9, 0.92);
    this.prism({ x: x + 16, z, poly: rectPoly(26, 34), h: 112, style: "dark", color: c });
    this.prism({ x: x - 4, z, poly: rectPoly(18, 34), h: 96, style: "dark", color: c });
    this.prism({ x: x - 20, z, poly: rectPoly(16, 34), h: 80, style: "dark", color: c });
    for (const y of [26, 54, 82]) this.box("metal", x, y, z, 60, 3, 36);
    for (const sx of [-29, 29]) this.box("metal", x + sx, 0, z, 3, 112, 3);
    this.box("white", x + 16, 112, z, 20, 3, 28);
  }

  addCheungKong(x, z) {
    this.reserve(x, z, 40, 40);
    this.prism({ x, z, poly: rectPoly(36, 36), h: 176, style: "dark", color: new THREE.Color(0.74, 0.82, 0.88) });
    // Lit grid edges at night.
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) this.box("white", x + sx * 18.2, 0, z + sz * 18.2, 0.8, 176, 0.8);
    this.box("white", x, 176, z, 37, 1, 37);
  }

  addBOC(x, z) {
    this.reserve(x, z, 56, 56);
    const s = 50;
    const h = 230;
    const c = new THREE.Color(0.86, 0.94, 1.0);
    // Square plan split into four triangular shafts that stop at different heights.
    const tris = [
      { poly: [[0, 0], [-s / 2, -s / 2], [s / 2, -s / 2]], top: h * 0.42 },
      { poly: [[0, 0], [s / 2, -s / 2], [s / 2, s / 2]], top: h * 0.6 },
      { poly: [[0, 0], [-s / 2, s / 2], [-s / 2, -s / 2]], top: h * 0.78 },
      { poly: [[0, 0], [s / 2, s / 2], [-s / 2, s / 2]], top: h },
    ];
    for (const t of tris) {
      this.prism({ x, z, poly: t.poly, h: t.top, style: "glass", color: c });
    }
    // The white cross-bracing ("X" frames) on each face.
    const faceTop = { "0,1": h, "1,0": h * 0.6, "-1,0": h * 0.78 };
    for (let level = 0; level < 4; level += 1) {
      const y = 10 + level * 52;
      for (const [nx, nz] of [[0, 1], [1, 0], [-1, 0]]) {
        if (y + 52 > faceTop[`${nx},${nz}`]) continue;
        const ry = Math.atan2(nx, nz);
        const px = x + nx * (s / 2 + 0.4);
        const pz = z + nz * (s / 2 + 0.4);
        for (const tilt of [-1, 1]) {
          const geo = new THREE.BoxGeometry(0.9, Math.hypot(s, 52) * 0.98, 0.5);
          geo.rotateZ(tilt * Math.atan2(s, 52));
          this.solid("white", geo, px, y + 26, pz, ry);
        }
      }
    }
    for (const sx of [-6, 6]) {
      this.solid("metal", new THREE.CylinderGeometry(0.45, 0.8, 52, 6), x + sx, h + 24, z + 10);
      this.solid("red", new THREE.SphereGeometry(1, 8, 6), x + sx, h + 50, z + 10);
    }
    this.beam(x, h + 4, z + 10, 0xffffff, 1.2, 1);
  }

  addLippo(x, z) {
    this.reserve(x, z, 60, 34);
    for (const [ox, h] of [[-15, 104], [16, 96]]) {
      this.prism({ x: x + ox, z, poly: chamferPoly(24, 26, 0.25), h, style: "dark", color: new THREE.Color(0.7, 0.8, 0.9) });
      for (let y = 30; y < h; y += 26) this.prism({ x: x + ox, z, poly: chamferPoly(28, 30, 0.25), h: 6, y0: y, style: "dark", roof: false });
    }
  }

  addTamar(x, z) {
    // Government HQ: the "open door" pair joined by a bridge block.
    this.reserve(x, z, 110, 40);
    const c = new THREE.Color(0.92, 0.96, 1.0);
    this.prism({ x: x + 34, z, poly: rectPoly(30, 30), h: 96, style: "glass", color: c });
    this.prism({ x: x - 34, z, poly: rectPoly(30, 30), h: 96, style: "glass", color: c });
    this.prism({ x, z, poly: rectPoly(98, 30), h: 16, y0: 80, style: "glass", color: c });
  }

  addCentralPlaza(x, z) {
    this.reserve(x, z, 46, 46);
    const poly = [[0, -24], [22, 16], [-22, 16]];
    const c = new THREE.Color(0.95, 0.93, 0.86);
    this.prism({ x, z, poly, h: 214, style: "bronze", color: c });
    const pyramid = new THREE.ConeGeometry(20, 28, 3);
    pyramid.rotateY(Math.PI);
    this.solid("gold", pyramid, x, 214 + 14, z + 2);
    this.solid("metal", new THREE.CylinderGeometry(0.5, 0.9, 50, 6), x, 242 + 25, z + 2);
    this.solid("red", new THREE.SphereGeometry(1.1, 8, 6), x, 292, z + 2);
    // Neon crown that cycles colour like the real building's light clock.
    this.ledPanel(x, 206, z - 23.2, 4, 8, Math.PI, 0.3, 0.04);
    for (const side of [-1, 1]) {
      const a = side * 0.98 + Math.PI;
      this.ledPanel(x + side * 11.2, 200, z - 4, 22, 3, -a, 0.6, 0.04);
    }
    this.beam(x, 266, z + 2, 0xff6ad5, 3.1, 1);
  }

  addHopewell(x, z, y0 = 0) {
    this.reserve(x, z, 36, 36);
    this.prism({ x, z, poly: circlePoly(16, 20), h: 136, y0, style: "stone" });
    this.prism({ x, z, poly: circlePoly(19, 20), h: 7, y0: y0 + 126, style: "dark" });
    this.box("cyan", x, y0 + 133, z, 39, 0.8, 39);
  }

  addShunTak(x, z) {
    this.reserve(x, z, 80, 40);
    this.prism({ x, z, poly: rectPoly(80, 40), h: 16, style: "stone" });
    for (const ox of [-20, 20]) {
      this.prism({ x: x + ox, z, poly: chamferPoly(28, 28, 0.15), h: 118, y0: 16, style: "dark", color: new THREE.Color(0.75, 0.75, 0.8) });
      for (let y = 30; y < 130; y += 18) this.box("crimson", x + ox, y, z, 28.8, 1.2, 28.8);
    }
  }

  addHKCEC(x, z) {
    this.reserve(x, z, 150, 56);
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    const podium = new THREE.Mesh(new THREE.BoxGeometry(140, 22, 48), this.mat.white);
    podium.position.y = 11;
    podium.castShadow = true;
    group.add(podium);
    // The "bird wing" roof sweeping over the harbour.
    const roofMat = new THREE.MeshStandardMaterial({ color: 0xb8c6c8, metalness: 0.7, roughness: 0.28 });
    const shape = new THREE.Shape();
    shape.moveTo(-75, 0);
    shape.quadraticCurveTo(-40, 14, 0, 6);
    shape.quadraticCurveTo(40, 14, 75, 0);
    shape.lineTo(75, -2);
    shape.quadraticCurveTo(40, 12, 0, 4);
    shape.quadraticCurveTo(-40, 12, -75, -2);
    const wing = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 54, bevelEnabled: false }), roofMat);
    wing.position.set(0, 22, -27);
    wing.castShadow = true;
    group.add(wing);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(136, 18, 0.8), new THREE.MeshStandardMaterial({ color: 0x2f4d5a, emissive: 0xffe2b0, emissiveIntensity: 0, metalness: 0.6, roughness: 0.15 }));
    glass.position.set(0, 12, 24.5);
    group.add(glass);
    this.hkcecGlass = glass.material;
    this.group.add(group);
    // Grand Hyatt / tower behind it.
    this.prism({ x: x + 40, z: z - 70, poly: rectPoly(34, 26), h: 90, style: "glass" });
    this.prism({ x: x - 40, z: z - 74, poly: rectPoly(30, 24), h: 82, style: "stone" });
    this.reserve(x, z - 72, 120, 34);
  }

  addFerrisWheel(x, z, radius = 26, hubY = 36) {
    this.reserve(x, z, 40, 20, 2);
    const frame = new THREE.Group();
    frame.position.set(x, 0, z);
    const legMat = new THREE.MeshStandardMaterial({ color: 0xcfd8d6, metalness: 0.55, roughness: 0.36 });
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 2, hubY, 6), legMat);
      leg.position.set(side * 13, hubY / 2, 0);
      leg.rotation.z = side * 0.32;
      leg.castShadow = true;
      frame.add(leg);
    }
    const rotor = new THREE.Group();
    rotor.position.y = hubY;
    const ringMat = new THREE.MeshStandardMaterial({ color: 0xd8e2df, emissive: 0x9ff4ff, emissiveIntensity: 0.1, metalness: 0.6, roughness: 0.32 });
    rotor.add(new THREE.Mesh(new THREE.TorusGeometry(radius, 0.7, 8, 64), ringMat));
    rotor.add(new THREE.Mesh(new THREE.TorusGeometry(radius * 0.72, 0.32, 6, 48), ringMat));
    const cabinMat = new THREE.MeshStandardMaterial({ color: 0xe8ecee, emissive: 0xfff0c8, emissiveIntensity: 0.1, roughness: 0.4 });
    for (let i = 0; i < 16; i += 1) {
      const a = (i / 16) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, radius, 5), ringMat);
      spoke.position.set(Math.cos(a) * radius / 2, Math.sin(a) * radius / 2, 0);
      spoke.rotation.z = a - Math.PI / 2;
      rotor.add(spoke);
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.2, 3.2), cabinMat);
      cabin.position.set(Math.cos(a) * radius, Math.sin(a) * radius, 0);
      rotor.add(cabin);
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 4, 12), legMat);
    hub.rotation.x = Math.PI / 2;
    rotor.add(hub);
    frame.add(rotor);
    this.group.add(frame);
    this.wheels.push({ group: rotor, speed: 0.05 });
    this.wheelMats = [ringMat, cabinMat];
  }

  addICC(x, z) {
    this.reserve(x, z, 80, 70);
    this.prism({ x, z, poly: rectPoly(80, 66), h: 24, style: "stone" });
    const c = new THREE.Color(0.82, 0.92, 1.0);
    // Square tower whose corners are re-entrant, tapering slightly towards the top.
    const poly = [
      [-26, -24], [-20, -24], [-20, -28], [20, -28], [20, -24], [26, -24], [26, 24], [20, 24], [20, 28], [-20, 28], [-20, 24], [-26, 24],
    ];
    this.prism({ x, z, poly, h: 260, y0: 24, style: "glass", color: c });
    this.prism({ x, z, poly: poly.map(([a, b]) => [a * 0.8, b * 0.8]), h: 18, y0: 284, style: "glass", color: c, topScale: 0.6 });
    // The harbour-facing LED façade of the Symphony of Lights.
    this.ledPanel(x, 154, z - 28.4, 36, 236, Math.PI, 0.55, 0.035);
    this.solid("metal", new THREE.CylinderGeometry(0.5, 0.8, 22, 6), x, 313, z);
    this.solid("red", new THREE.SphereGeometry(1.1, 8, 6), x, 324, z);
    this.beam(x, 300, z, 0x7affef, 0.7, -1);
    this.beam(x, 300, z, 0xb47aff, 2.6, -1);
  }

  addMPlus(x, z) {
    this.reserve(x, z, 110, 50);
    this.prism({ x, z, poly: rectPoly(110, 46), h: 14, style: "stone" });
    this.prism({ x, z: z + 6, poly: rectPoly(110, 30), h: 14, y0: 14, style: "dark" });
    // Slim vertical slab carrying the LED screen that faces the harbour.
    this.prism({ x, z: z + 4, poly: rectPoly(100, 10), h: 62, y0: 28, style: "dark" });
    this.ledPanel(x, 59, z - 1.2, 96, 56, Math.PI, 0.12, 0.02);
  }

  addUnionSquare(x, z) {
    const spots = [[-30, -10, 190], [24, -24, 168], [40, 40, 150], [-36, 54, 140]];
    for (const [ox, oz, h] of spots) {
      this.reserve(x + ox, z + oz, 30, 30, 4);
      this.tower({ x: x + ox, z: z + oz, w: 26, d: 26, h, style: "resi", plan: "chamfer", color: new THREE.Color(0.95, 0.95, 0.97), crown: "led", rand: mulberry32(ox * 7 + oz) });
    }
  }

  addOceanTerminal(x, z) {
    this.reserve(x, z, 130, 40);
    this.prism({ x, z, poly: rectPoly(130, 36), h: 20, style: "stone" });
    this.box("white", x, 20, z, 120, 3, 30);
    // Harbour City / Gateway towers behind.
    const rand = mulberry32(88);
    for (const [ox, oz, h] of [[-40, 80, 108], [10, 90, 116], [55, 80, 100], [-10, 150, 112]]) {
      this.reserve(x + ox, z + oz, 34, 30, 4);
      this.tower({ x: x + ox, z: z + oz, w: 30, d: 26, h, style: "glass", plan: "chamfer", podium: false, rand, crown: "plant" });
    }
  }

  addClockTower(x, z) {
    this.reserve(x, z, 20, 20, 2);
    const base = new THREE.CylinderGeometry(7.5, 8.5, 36, 4);
    this.solid("brick", base, x, 18, z, Math.PI / 4);
    for (const y of [10, 22, 33]) this.solid("white", new THREE.BoxGeometry(12.6, 1, 12.6), x, y, z);
    this.solid("white", new THREE.BoxGeometry(10, 12, 10), x, 42, z);
    const clockMat = new THREE.MeshStandardMaterial({ color: 0xf0e9d4, emissive: 0xffe6b0, emissiveIntensity: 0.05, roughness: 0.6 });
    for (let i = 0; i < 4; i += 1) {
      const face = new THREE.Mesh(new THREE.CircleGeometry(3.6, 24), clockMat);
      face.position.set(x + Math.sin(i * Math.PI / 2) * 5.05, 43, z + Math.cos(i * Math.PI / 2) * 5.05);
      face.rotation.y = i * Math.PI / 2;
      this.group.add(face);
    }
    this.clockMat = clockMat;
    this.solid("white", new THREE.CylinderGeometry(3.4, 4.6, 6, 8), x, 51, z);
    this.solid("brick", new THREE.ConeGeometry(4, 9, 8), x, 58.5, z);
    this.solid("metal", new THREE.CylinderGeometry(0.15, 0.2, 7, 4), x, 66, z);
  }

  addCulturalCentre(x, z) {
    this.reserve(x, z, 104, 60);
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    // Windowless pink-tiled wall with the famous ski-slope roof.
    const tileMat = new THREE.MeshStandardMaterial({ color: 0xd9b9a8, roughness: 0.75 });
    const shape = new THREE.Shape();
    shape.moveTo(-28, 0);
    shape.lineTo(28, 0);
    shape.lineTo(28, 12);
    shape.quadraticCurveTo(0, 14, -28, 34);
    shape.lineTo(-28, 0);
    const body = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 100, bevelEnabled: false }), tileMat);
    body.rotation.y = Math.PI / 2;
    body.position.set(-50, 0, 0);
    body.castShadow = true;
    group.add(body);
    this.group.add(group);
  }

  addSpaceMuseum(x, z) {
    this.reserve(x, z, 50, 50);
    const dome = new THREE.SphereGeometry(20, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2);
    dome.scale(1, 0.9, 1);
    this.solid("dome", dome, x, 6, z);
    this.prism({ x, z, poly: circlePoly(21, 24), h: 6, style: "stone" });
    this.prism({ x: x - 34, z: z + 8, poly: rectPoly(30, 40), h: 14, style: "stone" });
  }

  addPeninsula(x, z) {
    this.reserve(x, z, 70, 60);
    const c = new THREE.Color(1, 0.97, 0.9);
    this.prism({ x: x - 24, z, poly: rectPoly(16, 50), h: 26, style: "stone", color: c });
    this.prism({ x: x + 24, z, poly: rectPoly(16, 50), h: 26, style: "stone", color: c });
    this.prism({ x, z: z + 18, poly: rectPoly(64, 16), h: 26, style: "stone", color: c });
    this.prism({ x, z: z + 18, poly: rectPoly(30, 20), h: 82, y0: 0, style: "stone", color: c });
    this.box("green", x, 82, z + 18, 31, 2, 21);
  }

  addVictoriaDockside(x, z) {
    this.reserve(x, z, 60, 50);
    this.prism({ x, z, poly: rectPoly(60, 44), h: 22, style: "dark" });
    this.prism({ x: x + 6, z: z + 6, poly: chamferPoly(32, 30, 0.1), h: 168, y0: 22, style: "dark", color: new THREE.Color(0.8, 0.84, 0.9) });
    for (const [sx, sz] of [[-1, -1], [1, -1]]) this.box("amber", x + 6 + sx * 16.3, 22, z + 6 + sz * 15.3, 0.7, 168, 0.7);
    this.beam(x + 6, 192, z + 6, 0xffe08a, 4.4, -1);
  }

  addPeakTower(x, z) {
    const y = islandGround(x, z);
    this.solid("concrete", new THREE.BoxGeometry(22, 16, 22), x, y + 8, z);
    const wok = new THREE.CylinderGeometry(24, 14, 8, 24);
    this.solid("white", wok, x, y + 22, z);
    for (const sx of [-9, 9]) this.solid("concrete", new THREE.BoxGeometry(3, 10, 3), x + sx, y + 13, z);
  }

  addStarPier(x, z, facing, label) {
    this.reserve(x, z, 50, 40, 2);
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    group.rotation.y = facing < 0 ? 0 : Math.PI;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(44, 1.6, 30), this.mat.white);
    deck.position.y = 0.2;
    deck.castShadow = true;
    group.add(deck);
    const hall = new THREE.Mesh(new THREE.BoxGeometry(30, 9, 20), this.mat.green);
    hall.position.y = 4.9;
    hall.castShadow = true;
    group.add(hall);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(32, 1.4, 22), this.mat.white);
    trim.position.y = 9.8;
    group.add(trim);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(34, 3, 24), this.mat.green);
    roof.position.y = 12;
    group.add(roof);
    const tower = new THREE.Mesh(new THREE.BoxGeometry(6, 10, 6), this.mat.white);
    tower.position.set(10, 17, 0);
    group.add(tower);
    const canvas = document.createElement("canvas");
    canvas.width = 512; canvas.height = 128;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#0d2a22"; ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = "#d4a45c"; ctx.lineWidth = 4; ctx.strokeRect(6, 6, 500, 116);
    ctx.fillStyle = "#f1e8d6"; ctx.font = "bold 54px 'Microsoft JhengHei', sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(label, 256, 54);
    ctx.fillStyle = "#d4a45c"; ctx.font = "24px 'Bahnschrift', sans-serif";
    ctx.fillText("STAR FERRY PIER", 256, 96);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(26, 6.5), new THREE.MeshBasicMaterial({ map: canvasTexture(canvas), side: THREE.DoubleSide }));
    sign.position.set(0, 6.5, 11.1);
    group.add(sign);
    this.group.add(group);
  }

  // A mid-rise with a classic Hong Kong rooftop neon billboard facing the harbour.
  addBillboard(x, z, w, h, text, sub, color, style = "stone") {
    this.reserve(x, z, w + 4, 28);
    const facing = z > 0 ? -1 : 1;
    this.prism({ x, z, poly: rectPoly(w, 24), h, style });
    const canvas = document.createElement("canvas");
    canvas.width = 1024; canvas.height = 256;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#06080c";
    ctx.fillRect(0, 0, 1024, 256);
    ctx.strokeStyle = color; ctx.lineWidth = 10; ctx.strokeRect(10, 10, 1004, 236);
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.shadowColor = color; ctx.shadowBlur = 30;
    ctx.fillStyle = color;
    ctx.font = "bold 120px 'Noto Sans CJK TC', 'Microsoft JhengHei', 'WenQuanYi Zen Hei', 'Bahnschrift', sans-serif";
    ctx.fillText(text, 512, 112);
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#f4ecdc";
    ctx.font = "bold 44px 'Bahnschrift', 'Noto Sans CJK TC', 'Microsoft JhengHei', sans-serif";
    ctx.fillText(sub, 512, 204);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x000000, emissive: 0xffffff, emissiveMap: canvasTexture(canvas), emissiveIntensity: 0.6, map: canvasTexture(canvas), roughness: 0.6,
    });
    const sw = w * 0.92;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(sw, sw / 4), mat);
    sign.position.set(x, h + sw / 8 + 2, z + facing * 2);
    sign.rotation.y = facing > 0 ? 0 : Math.PI;
    this.group.add(sign);
    this.box("metal", x, h, z + facing * 2.6, sw, 2, 0.6);
    this.signs.push(mat);
  }

  buildLandmarks() {
    const S = WORLD.starPiers;
    // ---- Hong Kong Island, west (+X) to east (-X) ----
    this.addShunTak(560, -420);
    this.addTheCenter(440, -540);
    this.addExchangeSquare(300, -430);
    this.addIFC(195, -420);
    this.addJardine(110, -470);
    this.addStarPier(S.central.x, -318, 1, "中環天星碼頭");
    this.addHSBC(70, -580);
    this.addCheungKong(12, -620);
    this.addFerrisWheel(-45, -394);
    this.addBOC(-60, -600);
    this.addTamar(-150, -430);
    this.addLippo(-170, -610);
    this.addHKCEC(-300, -400);
    this.addCentralPlaza(-330, -540);
    this.addHopewell(-420, -660, islandGround(-420, -660) - 3);
    this.addBillboard(-650, -400, 60, 34, "香港", "HONG KONG · 東方之珠", "#ff6f8e");
    this.addBillboard(-860, -410, 54, 30, "維多利亞港", "VICTORIA HARBOUR", "#6fe8ff");
    this.addPeakTower(250, -1180);

    // ---- Kowloon, west (+X) to east (-X) ----
    this.addICC(285, 485);
    this.addUnionSquare(250, 600);
    this.addMPlus(190, 410);
    this.addOceanTerminal(60, 400);
    this.addStarPier(S.tst.x, 318, -1, "尖沙咀天星碼頭");
    this.addClockTower(-122, 340);
    this.addCulturalCentre(-210, 405);
    this.addSpaceMuseum(-300, 400);
    this.addPeninsula(-230, 500);
    this.addVictoriaDockside(-390, 420);
    this.addBillboard(-500, 400, 56, 36, "尖沙咀", "TSIM SHA TSUI", "#ffd36a");
    this.addBillboard(-610, 405, 52, 30, "天星小輪", "STAR FERRY · 1888", "#7fffb0");
    this.addBillboard(-740, 400, 60, 38, "九龍", "KOWLOON", "#ff8a5a");
  }

  // ---------- generated districts ----------

  district({ xMin, xMax, zMin, zMax, cell, fill, seed, ground = () => 0, maxSlope = Infinity, spec }) {
    const rand = mulberry32(seed);
    for (let cx = xMin; cx <= xMax; cx += cell) {
      for (let cz = zMin; cz <= zMax; cz += cell) {
        if (rand() > fill) continue;
        const x = cx + (rand() - 0.5) * cell * 0.3;
        const z = cz + (rand() - 0.5) * cell * 0.3;
        const s = spec(x, z, rand);
        if (!s) continue;
        const w = Math.min(s.w, cell * 0.82);
        const d = Math.min(s.d, cell * 0.82);
        if (!this.isFree(x, z, w, d)) continue;
        let y0 = 0;
        const g = ground(x, z);
        if (g > 0) {
          const g2 = Math.max(ground(x - w / 2, z - d / 2), ground(x + w / 2, z + d / 2));
          if (Math.abs(g2 - g) > maxSlope) continue;
          y0 = Math.min(g, g2) - 4;
        }
        this.reserve(x, z, w, d, 3);
        this.tower({ ...s, x, z, w, d, y0, h: s.h + (g > 0 ? 4 : 0), rand });
      }
    }
  }

  buildDistricts() {
    const low = this.quality === "low";
    const k = low ? 0.6 : 1;
    const resiTint = (rand) => new THREE.Color(RESI_TINTS[Math.floor(rand() * RESI_TINTS.length)]);
    const officeTint = (rand) => new THREE.Color().setHSL(0.55 + rand() * 0.08, 0.15 + rand() * 0.2, 0.86 + rand() * 0.1);
    const officeStyle = (rand) => ["glass", "glass", "dark", "stone", "bronze"][Math.floor(rand() * 5)];

    // Keep clear of the container terminal and the Wan Chai construction site.
    this.reserved.push({ minX: 335, maxX: 965, minZ: 370, maxZ: 500 });
    this.reserved.push({ minX: -580, maxX: -450, minZ: -485, maxZ: -405 });

    // Option D: place curated / OSM Victoria Harbour waterfront buildings first (all merged into the 6 shared batches).
    const styleNames = ["glass", "dark", "bronze", "stone", "resi"];
    const planNames = ["box", "chamfer", "cross"];
    const osmRand = mulberry32(4207);
    const osmLimit = low ? Math.floor(OSM_HARBOUR_BUILDINGS.length * 0.6) : OSM_HARBOUR_BUILDINGS.length;
    for (let idx = 0; idx < osmLimit; idx += 1) {
      const [x, z, w, d, h, styleIdx, planIdx, podiumFlag, setbackFlag] = OSM_HARBOUR_BUILDINGS[idx];
      if (!this.isFree(x, z, w, d)) continue;
      const groundFn = z < 0 ? islandGround : kowloonGround;
      const g = groundFn(x, z);
      const y0 = g > 0 ? g - 4 : 0;
      const style = styleNames[styleIdx] || "glass";
      const plan = planNames[planIdx] || "box";
      this.reserve(x, z, w, d, 2.5);
      this.tower({
        x,
        z,
        w,
        d,
        y0,
        h: h + (g > 0 ? 4 : 0),
        style,
        plan,
        color: style === "resi" ? resiTint(osmRand) : officeTint(osmRand),
        podium: podiumFlag === 1,
        setback: setbackFlag === 1,
        rand: osmRand,
      });
    }

    // Hong Kong Island waterfront strip (lightweight gap fill behind curated/OSM waterfront).
    this.district({
      xMin: -1150, xMax: 1150, zMin: -560, zMax: -392, cell: 42, fill: 0.42 * k, seed: 101,
      spec: (x, z, rand) => {
        const central = Math.exp(-(((x - 150) / 330) ** 2));
        const wanchai = Math.exp(-(((x + 360) / 260) ** 2));
        const tall = Math.max(central, wanchai * 0.8);
        const resi = x > 650 || x < -820 || rand() < 0.25;
        const h = resi ? 60 + rand() * 70 : 55 + rand() * 60 + tall * (50 + rand() * 70);
        return resi
          ? { w: 20 + rand() * 8, d: 18 + rand() * 8, h, style: "resi", plan: rand() < 0.4 ? "chamfer" : "box", color: resiTint(rand) }
          : { w: 24 + rand() * 12, d: 22 + rand() * 10, h, style: officeStyle(rand), plan: rand() < 0.2 ? "chamfer" : "box", color: officeTint(rand), podium: rand() < 0.5, setback: rand() < 0.35 };
      },
    });

    // Mid-Levels: slender residential towers climbing the slope below the Peak.
    this.district({
      xMin: -1050, xMax: 1050, zMin: -960, zMax: -575, cell: 40, fill: 0.72 * k, seed: 202,
      ground: islandGround, maxSlope: 14,
      spec: (x, z, rand) => {
        const g = islandGround(x, z);
        if (g > 210) return null;
        const h = 55 + rand() * 90 - g * 0.12;
        return { w: 20 + rand() * 6, d: 20 + rand() * 6, h: Math.max(36, h), style: "resi", plan: rand() < 0.45 ? "cross" : "chamfer", color: resiTint(rand) };
      },
    });

    // Kowloon: dense tower blocks from the waterfront to the hills.
    this.district({
      xMin: -1150, xMax: 1150, zMin: 392, zMax: 1080, cell: 37, fill: 0.86 * k, seed: 303,
      ground: kowloonGround, maxSlope: 14,
      spec: (x, z, rand) => {
        const depth = (z - 392) / 690;
        const tst = Math.exp(-(((x + 250) / 300) ** 2)) * Math.exp(-(((z - 450) / 140) ** 2));
        const westK = Math.exp(-(((x - 260) / 140) ** 2)) * Math.exp(-(((z - 620) / 200) ** 2));
        const office = tst > 0.35 && rand() < 0.65;
        if (office) {
          return { w: 24 + rand() * 10, d: 22 + rand() * 8, h: 50 + rand() * 60 + tst * 40, style: officeStyle(rand), color: officeTint(rand), podium: rand() < 0.5, setback: rand() < 0.25 };
        }
        const h = 42 + rand() * 50 + depth * 20 + westK * (60 + rand() * 60);
        const plan = rand() < 0.35 ? "cross" : rand() < 0.5 ? "chamfer" : "box";
        return { w: 20 + rand() * 9, d: 18 + rand() * 9, h, style: "resi", plan, color: resiTint(rand), podium: plan === "box" && rand() < 0.3 };
      },
    });
  }

  finalize() {
    for (const key of Object.keys(STYLES)) {
      const mesh = this.batches[key].build(this.materials[key], `facade-${key}`);
      if (mesh) this.group.add(mesh);
    }
    const roof = this.roofBatch.build(this.mat.roof, "roofs", { castShadow: false });
    if (roof) this.group.add(roof);
    for (const [material, geos] of this.solids) {
      const merged = mergeGeometries(geos, false);
      for (const g of geos) g.dispose();
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, material);
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
    this.solids.clear();
  }

  update(dt, nightFactor = 0, time = 0) {
    const n = nightFactor;
    this.night = n;
    for (const key of Object.keys(STYLES)) {
      this.materials[key].emissiveIntensity = n * 1.7;
    }
    const ledOn = 0.1 + n * 2.6;
    for (const m of Object.values(this.led)) m.emissiveIntensity = ledOn;
    this.led.red.emissiveIntensity = (0.4 + n * 2.2) * (Math.sin(time * 3.1) > 0.2 ? 1 : 0.25);
    this.mat.gold.emissiveIntensity = 0.06 + n * 0.5;
    if (this.wheelMats) {
      this.wheelMats[0].emissiveIntensity = 0.05 + n * 1.6;
      this.wheelMats[1].emissiveIntensity = 0.05 + n * 1.1;
    }
    if (this.clockMat) this.clockMat.emissiveIntensity = 0.05 + n * 0.9;
    if (this.hkcecGlass) this.hkcecGlass.emissiveIntensity = n * 0.7;
    for (const s of this.signs) s.emissiveIntensity = 0.35 + n * 1.4;
    for (const w of this.wheels) w.group.rotation.z += w.speed * dt;
    for (const f of this.ledFacades) {
      const hue = (f.hueOffset + time * f.speed) % 1;
      f.mat.emissive.setHSL(hue, 0.85, 0.55);
      f.mat.emissiveIntensity = 0.12 + n * 1.5;
    }
    // Symphony of Lights: searchlights sweep over the harbour after dark.
    const show = smoothstep(0.55, 0.95, n);
    for (const b of this.beams) {
      b.pivot.visible = show > 0.01;
      if (!b.pivot.visible) continue;
      b.mat.opacity = 0.055 * show;
      b.pivot.rotation.x = b.lean * (0.45 + Math.sin(time * 0.31 + b.phase) * 0.3);
      b.pivot.rotation.z = Math.sin(time * 0.23 + b.phase * 1.7) * 0.55;
    }
  }
}
