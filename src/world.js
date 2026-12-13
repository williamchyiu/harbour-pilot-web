import * as THREE from "three";
import { FISHING, RACE, TIME_PRESETS, TRAFFIC, WORLD } from "./config.js";
import { buildInstances } from "./assets.js";
import { City } from "./city.js";
import { Sky } from "./sky.js";
import { HarbourWater, ShoreFoam } from "./water.js";
import { Boat } from "./boats.js";
import { avoidance, resolveBoatCollisions } from "./collisions.js";
import { raceGatePoints } from "./rules.js";
import {
  asphaltTexture, concreteTexture, glowTexture, labelTexture, questionTexture, woodTexture,
} from "./textures.js";

const QUAY_Y = WORLD.quayY;
const HALF = 1300;

function cloneMaterial(mat) {
  const m = mat.clone();
  m.needsUpdate = true;
  return m;
}

function texCopy(tex, rx, ry) {
  const t = tex.clone();
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.needsUpdate = true;
  return t;
}

function nextDir(a, b) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dz) || 1;
  return { x: dx / len, z: dz / len };
}

function gateLabelTexture(number, isStart) {
  const c = document.createElement("canvas");
  c.width = 512; c.height = 256;
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, 512, 256);
  const color = isStart ? "#ffd36a" : "#8df5e9";
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(14, 14, 484, 228, 22) : ctx.rect(14, 14, 484, 228);
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.shadowColor = color;
  ctx.shadowBlur = 26;
  ctx.fillStyle = color;
  ctx.font = "bold 150px 'Bahnschrift', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(number, 256, 122);
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#f1e8d6";
  ctx.font = "bold 30px 'Bahnschrift', 'Noto Sans CJK TC', 'Microsoft JhengHei', 'WenQuanYi Zen Hei', sans-serif";
  ctx.fillText(isStart ? "START / FINISH" : "GATE", 256, 216);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function checkerTexture() {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 64;
  const ctx = c.getContext("2d");
  for (let y = 0; y < 2; y += 1) {
    for (let x = 0; x < 8; x += 1) {
      ctx.fillStyle = (x + y) % 2 ? "#0b1a20" : "#e9e1cd";
      ctx.fillRect(x * 32, y * 32, 32, 32);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.repeat.set(3, 1);
  return t;
}

function makeEnvTexture(preset) {
  const c = document.createElement("canvas");
  c.width = 1024; c.height = 512;
  const ctx = c.getContext("2d");
  const top = `#${new THREE.Color(preset.skyTop).getHexString()}`;
  const horizon = `#${new THREE.Color(preset.skyHorizon).getHexString()}`;
  const fog = `#${new THREE.Color(preset.fog).getHexString()}`;
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, top);
  g.addColorStop(0.72, horizon);
  g.addColorStop(1, fog);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1024, 256);
  const wg = ctx.createLinearGradient(0, 256, 0, 512);
  wg.addColorStop(0, `#${new THREE.Color(preset.waterShallow).getHexString()}`);
  wg.addColorStop(1, "#02080c");
  ctx.fillStyle = wg;
  ctx.fillRect(0, 256, 1024, 256);
  // sun glow placed roughly west
  const sx = preset.id === "night" ? 840 : 760;
  const sy = preset.id === "day" ? 90 : 205;
  const sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, 190);
  sg.addColorStop(0, `rgba(255,236,200,1)`);
  sg.addColorStop(0.12, `rgba(255,200,140,0.7)`);
  sg.addColorStop(0.5, `rgba(255,160,100,0.16)`);
  sg.addColorStop(1, "rgba(255,140,90,0)");
  ctx.fillStyle = sg;
  ctx.fillRect(0, 0, 1024, 512);
  // distant city silhouette
  ctx.fillStyle = preset.id === "night" ? "#0b1b24" : "rgba(35,50,58,0.6)";
  for (let i = 0; i < 70; i += 1) {
    const w = 5 + Math.random() * 16;
    const h = 6 + Math.random() * 42;
    const x = Math.random() * 1024;
    ctx.fillRect(x, 256 - h, w, h);
  }
  if (preset.id !== "day") {
    for (let i = 0; i < 140; i += 1) {
      const x = Math.random() * 1024;
      const y = 256 - Math.random() * 30;
      ctx.fillStyle = Math.random() < 0.7 ? "rgba(255,200,120,0.65)" : "rgba(160,220,255,0.55)";
      ctx.fillRect(x, y, 1.5, 1.5);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

class FishSchool {
  constructor(x, z, speciesIndex, kind) {
    this.x = x;
    this.z = z;
    this.active = true;
    this.group = new THREE.Group();
    this.group.position.set(x, 0.08, z);
    this.kind = kind;
    const color = kind === "legendary" ? 0xff9a62 : kind === "rare" ? 0xffd36a : 0x76e2d4;
    this.color = color;
    this.ringMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    for (let i = 0; i < 3; i += 1) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(6.5 + i * 4.2, 7.4 + i * 4.2, 48), this.ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.userData.phase = i * 2.1;
      this.group.add(ring);
    }
    this.splash = new THREE.Mesh(
      new THREE.CircleGeometry(5, 24),
      new THREE.MeshBasicMaterial({ color: 0xdff6ef, transparent: true, opacity: 0.25, depthWrite: false }),
    );
    this.splash.rotation.x = -Math.PI / 2;
    this.splash.position.y = 0.01;
    this.group.add(this.splash);

    const fishMat = new THREE.MeshStandardMaterial({ color: 0xb8d4d8, metalness: 0.65, roughness: 0.3 });
    this.fish = [];
    for (let i = 0; i < 5; i += 1) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1.5, 5), fishMat);
      body.rotation.x = Math.PI / 2;
      g.add(body);
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.7, 3), fishMat);
      tail.position.z = -1.0;
      tail.rotation.x = -Math.PI / 2;
      g.add(tail);
      g.visible = false;
      this.group.add(g);
      this.fish.push({ group: g, t: Math.random() * -6, duration: 1.2, sx: 0, sz: 0, ex: 0, ez: 0, height: 3 + Math.random() * 4 });
    }
    this.group.visible = false;
  }

  update(dt, time, visible) {
    this.group.visible = visible;
    if (!visible) return;
    this.group.rotation.y += dt * 0.035;
    this.ringMat.opacity = 0.2 + Math.sin(time * 1.3) * 0.07;
    this.splash.material.opacity = 0.12 + Math.sin(time * 1.7) * 0.05;
    for (const f of this.fish) {
      if (f.t < 0) {
        f.t += dt;
        if (f.t >= 0) {
          const a = Math.random() * Math.PI * 2;
          const r = 4 + Math.random() * 11;
          f.sx = this.x + Math.cos(a) * r;
          f.sz = this.z + Math.sin(a) * r;
          const b = a + (Math.random() - 0.5) * 1.2;
          f.ex = this.x + Math.cos(b) * (r + 4 + Math.random() * 8);
          f.ez = this.z + Math.sin(b) * (r + 4 + Math.random() * 8);
          f.group.position.set(f.sx, 0.2, f.sz);
          f.group.visible = true;
        }
        continue;
      }
      f.t += dt;
      const p = f.t / f.duration;
      if (p >= 1) {
        f.t = -Math.random() * 4 - 1;
        f.group.visible = false;
        continue;
      }
      f.group.position.set(
        THREE.MathUtils.lerp(f.sx, f.ex, p),
        0.2 + Math.sin(p * Math.PI) * f.height,
        THREE.MathUtils.lerp(f.sz, f.ez, p),
      );
      f.group.rotation.y = Math.atan2(f.ex - f.sx, f.ez - f.sz);
      f.group.rotation.x = Math.cos(p * Math.PI) * 0.7;
    }
  }
}

export class World {
  constructor(scene, renderer, assets, quality = "high") {
    this.scene = scene;
    this.renderer = renderer;
    this.assets = assets;
    this.quality = quality;
    this.timeId = "sunset";
    this.night = 0.35;
    this.trafficPaused = false;
    this.raceActive = false;
    this.raceGateIndex = 0;
    this.quality = quality;
    this.vehicles = [];
    this.traffic = [];
    this.glows = [];
    this.boats = [];
    this.buoys = [];
    this.colliders = [];
    this.marketMarkers = [];
    this.berths = {};
    this.gates = [];
    this.crates = [];
    this.schools = [];
    this.birds = [];
    this.wheels = [];
    this.lanterns = [];
    this._deferredInsts = new Map();
    this._deferredClones = new Map();
    this._buoysHydrated = false;
    this._vehiclesHydrated = false;
    this._trafficHydrated = false;
    this.raceGroup = new THREE.Group();
    this.raceGroup.name = "race-course";
    this.berthGroup = new THREE.Group();
    this.berthGroup.name = "berths";
    this.marketGroup = new THREE.Group();
    this.marketGroup.name = "market-markers";
    this.buoyGroup = new THREE.Group();
    this.buoyGroup.name = "buoys";
    this.vehicleGroup = new THREE.Group();
    this.vehicleGroup.name = "traffic";
    this.fishGroup = new THREE.Group();
    this.fishGroup.name = "fishing-grounds";
    this.birdGroup = new THREE.Group();
    this.birdGroup.name = "gulls";
    scene.add(this.raceGroup, this.berthGroup, this.marketGroup, this.buoyGroup, this.vehicleGroup, this.fishGroup, this.birdGroup);

    this.materials = this.createMaterials();
    this.sky = new Sky(scene);
    this.water = new HarbourWater(renderer);
    scene.add(this.water);
    this.foam = new ShoreFoam();
    scene.add(this.foam.group);
    this.city = new City(scene, { quality });
    this.city.group.position.y = QUAY_Y;

    this.buildLand();
    this.buildPromenades();
    this.buildPiers();
    this.buildCentralPiers();
    this.buildContainerTerminal();
    this.buildMarkets();
    this.buildLighthouses();
    this.buildMountains();
    this.buildWaterfrontBuildings();
    this.buildPromenadeProps();
    this.buildBuoys();
    this.buildBerths();
    this.buildRaceCourse();
    this.buildFishSchools();
    this.buildBirds();
    this.buildTraffic();
    this.buildVehicles();
    this.buildConstruction();

    this.setQuality(quality);
    this.setTime("sunset");
    this.setMode("menu");
  }

  createMaterials() {
    const concrete = concreteTexture();
    const asphalt = asphaltTexture();
    const wood = woodTexture();
    return {
      concreteBase: concrete,
      concreteWide: new THREE.MeshStandardMaterial({
        map: texCopy(concrete, 80, 24),
        color: 0xa3a197,
        roughness: 0.9,
        metalness: 0.02,
      }),
      concretePromenade: new THREE.MeshStandardMaterial({
        map: texCopy(concrete, 60, 3),
        color: 0xb1ad9f,
        roughness: 0.82,
        metalness: 0.04,
      }),
      concretePier: new THREE.MeshStandardMaterial({
        map: texCopy(concrete, 3, 26),
        color: 0xaaa79b,
        roughness: 0.86,
        metalness: 0.04,
      }),
      concreteWall: new THREE.MeshStandardMaterial({
        map: texCopy(concrete, 46, 1),
        color: 0x8b8a80,
        roughness: 0.95,
        metalness: 0.02,
      }),
      asphalt: new THREE.MeshStandardMaterial({
        map: texCopy(asphalt, 80, 2),
        color: 0x8b9296,
        roughness: 0.94,
        metalness: 0.02,
      }),
      wood: new THREE.MeshStandardMaterial({
        map: texCopy(wood, 3, 24),
        color: 0xb08b64,
        roughness: 0.88,
        metalness: 0.02,
      }),
      woodWide: new THREE.MeshStandardMaterial({
        map: texCopy(wood, 8, 3),
        color: 0xc39a70,
        roughness: 0.85,
        metalness: 0.02,
      }),
      steel: new THREE.MeshStandardMaterial({ color: 0x3b474c, roughness: 0.42, metalness: 0.72 }),
      steelLight: new THREE.MeshStandardMaterial({ color: 0x85989d, roughness: 0.38, metalness: 0.66 }),
      darkRubber: new THREE.MeshStandardMaterial({ color: 0x14191c, roughness: 0.92, metalness: 0.05 }),
      brass: new THREE.MeshStandardMaterial({ color: 0xc9984e, roughness: 0.32, metalness: 0.85 }),
      green: new THREE.MeshStandardMaterial({ color: 0x235c49, emissive: 0x0d3a2c, emissiveIntensity: 0.2, roughness: 0.5 }),
      orange: new THREE.MeshStandardMaterial({ color: 0xd2602e, roughness: 0.58, metalness: 0.2 }),
      white: new THREE.MeshStandardMaterial({ color: 0xd9d6c8, roughness: 0.72, metalness: 0.04 }),
      rock: new THREE.MeshStandardMaterial({ color: 0x5f625a, roughness: 0.96, metalness: 0.02, flatShading: true }),
      windowWarm: new THREE.MeshStandardMaterial({ color: 0x2b2a24, emissive: 0xffc277, emissiveIntensity: 0.3, roughness: 0.4 }),
      glowGreen: new THREE.MeshBasicMaterial({ color: 0x53ffa6, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }),
      glowRed: new THREE.MeshBasicMaterial({ color: 0xff5a4a, transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending, depthWrite: false }),
      glowCyan: new THREE.MeshBasicMaterial({ color: 0x69e8e2, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }),
    };
  }

  buildLand() {
    const mat = this.materials.concreteWide;
    for (const sign of [1, -1]) {
      const land = new THREE.Mesh(new THREE.BoxGeometry(2600, 8, 1240), mat);
      land.position.set(0, 0, sign * (WORLD.northShoreZ + 620));
      land.receiveShadow = true;
      land.castShadow = false;
      this.scene.add(land);
      // seawall face
      const wall = new THREE.Mesh(new THREE.BoxGeometry(2600, 8, 3.6), this.materials.concreteWall);
      wall.position.set(0, 0, sign * (WORLD.northShoreZ - 1.8));
      wall.receiveShadow = true;
      this.scene.add(wall);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(2600, 0.45, 1.2), this.materials.brass);
      trim.position.set(0, QUAY_Y + 0.1, sign * (WORLD.northShoreZ - 1.1));
      this.scene.add(trim);
      // foam line
      this.foam.addStrip(0, sign * (WORLD.northShoreZ - 3.4), 7.5, 2600);
    }

    // animated foam at the big piers too
    for (const p of Object.values(WORLD.piers)) {
      this.foam.addStrip(p.x - p.width / 2 - 2, p.z, p.length, 5.2);
      this.foam.addStrip(p.x + p.width / 2 + 2, p.z, p.length, 5.2);
    }
  }

  buildPromenades() {
    const add = (geo, mat, x, y, z, ry = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.y = ry;
      m.receiveShadow = true;
      this.scene.add(m);
      return m;
    };
    for (const sign of [1, -1]) {
      // raised promenade
      add(new THREE.BoxGeometry(2600, 0.5, 36), this.materials.concretePromenade, 0, QUAY_Y + 0.2, sign * (WORLD.northShoreZ + 18));
      add(new THREE.BoxGeometry(2600, 0.12, 1.1), this.materials.steelLight, 0, QUAY_Y + 0.5, sign * (WORLD.northShoreZ + 0.8));
      // road
      add(new THREE.BoxGeometry(2600, 0.22, 19), this.materials.asphalt, 0, QUAY_Y + 0.09, sign * (WORLD.northShoreZ + 48));
      add(new THREE.BoxGeometry(2600, 0.26, 3), this.materials.concretePromenade, 0, QUAY_Y + 0.18, sign * (WORLD.northShoreZ + 36));
      add(new THREE.BoxGeometry(2600, 0.24, 3), this.materials.concretePromenade, 0, QUAY_Y + 0.18, sign * (WORLD.northShoreZ + 60));
      // centre line
      const lineMat = new THREE.MeshStandardMaterial({ color: 0xd8c37b, roughness: 0.7, metalness: 0.05 });
      for (let x = -1200; x < 1200; x += 24) {
        add(new THREE.BoxGeometry(10, 0.04, 0.35), lineMat, x, QUAY_Y + 0.22, sign * (WORLD.northShoreZ + 48));
      }
    }

    // railings along the water edge (skip where piers meet the promenade)
    const openings = { 1: [], [-1]: [] };
    for (const p of Object.values(WORLD.piers)) openings[Math.sign(p.z)].push([p.x - p.width / 2 - 2, p.x + p.width / 2 + 2]);
    for (const p of Object.values(WORLD.starPiers)) openings[Math.sign(p.z)].push([p.x - 25, p.x + 25]);
    for (const m of Object.values(WORLD.markets)) openings[Math.sign(m.z)].push([m.x - 22 - 14, m.x - 22 + 14]);
    for (const sign of [1, -1]) {
      const placements = [];
      for (let x = -1200; x <= 1200; x += 4) {
        const blocked = openings[sign].some(([a, b]) => x > a && x < b);
        if (blocked) continue;
        placements.push({ x, y: QUAY_Y + 0.12, z: sign * (WORLD.northShoreZ - 2.4), s: 1 });
      }
      this.inst("boardwalk-railing-run-4851f1", placements);
    }

    // pedestrian lights along the water edge
    for (const sign of [1, -1]) {
      const placements = [];
      const lampGlows = [];
      for (let x = -1140; x <= 1140; x += 48) {
        if (Math.abs(x) < 130 || (x > 700 && x < 930) || (x > -930 && x < -700)) continue;
        placements.push({ x, y: QUAY_Y + 0.3, z: sign * (WORLD.northShoreZ + 8), s: 1.1 });
        lampGlows.push({ x, z: sign * (WORLD.northShoreZ + 8) });
      }
      this.inst("seafront-lamp-post-28bada", placements);
      for (const l of lampGlows) {
        this.addGlow(l.x, QUAY_Y + 4.9, l.z, 0xffcf8a, 6.5, 0.55);
      }
    }

    // benches facing the water
    for (const sign of [1, -1]) {
      const placements = [];
      for (let x = -1080; x <= 1080; x += 96) {
        if (Math.abs(x) < 150) continue;
        placements.push({ x, y: QUAY_Y + 0.35, z: sign * (WORLD.northShoreZ + 12), ry: sign > 0 ? Math.PI : 0, s: 1 });
      }
      this.inst("back-to-back-promenade-8c153b", placements);
    }
  }

  addGlow(x, y, z, color, scale = 10, opacity = 0.5, parent = null) {
    const mat = new THREE.SpriteMaterial({
      map: glowTexture(),
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(x, y, z);
    sprite.scale.set(scale, scale, 1);
    (parent || this.scene).add(sprite);
    this.glows.push({ sprite, base: opacity });
    return sprite;
  }

  inst(id, placements, opts = {}) {
    const template = this.assets.get(id);
    if (!template) {
      if (!this._deferredInsts.has(id)) this._deferredInsts.set(id, []);
      this._deferredInsts.get(id).push({ placements, opts });
      return null;
    }
    const group = buildInstances(template, placements, {
      castShadow: opts.castShadow ?? true,
      receiveShadow: opts.receiveShadow ?? true,
      name: id,
    });
    this.scene.add(group);
    return group;
  }

  cloneAsset(id, opts = {}) {
    const {
      x = 0, y = QUAY_Y, z = 0, ry = 0, rx = 0, rz = 0, s = 1, sx, sy, sz, castShadow = true,
    } = opts;
    const template = this.assets.get(id);
    if (!template) {
      if (!this._deferredClones.has(id)) this._deferredClones.set(id, []);
      this._deferredClones.get(id).push(opts);
      return null;
    }
    const obj = template.clone(true);
    obj.position.set(x, y, z);
    obj.rotation.set(rx, ry, rz);
    obj.scale.set(sx ?? s, sy ?? s, sz ?? s);
    obj.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = castShadow;
        o.receiveShadow = true;
      }
    });
    this.scene.add(obj);
    return obj;
  }

  hydratePolyAsset(id) {
    if (!this.assets.get(id)) return;
    if (this._deferredInsts.has(id)) {
      const list = this._deferredInsts.get(id);
      this._deferredInsts.delete(id);
      for (const item of list) this.inst(id, item.placements, item.opts);
    }
    if (this._deferredClones.has(id)) {
      const list = this._deferredClones.get(id);
      this._deferredClones.delete(id);
      for (const opts of list) this.cloneAsset(id, opts);
    }
    if (id === "nav-beacon-1211c9" && !this._buoysHydrated) {
      this.buildBuoys();
    }
    if (!this._vehiclesHydrated && ["yellow-cab-8df4a0", "city-bus-49fd97", "delivery-truck-a9537e"].every((k) => this.assets.has(k))) {
      this.buildVehicles();
    }
  }

  hydrateTraffic() {
    if (this._trafficHydrated) return;
    const ready = TRAFFIC.every((t) => this.assets.boat(t.key));
    if (!ready) return;
    this.buildTraffic();
    this.setTrafficVisible(!this.raceActive);
    for (const t of this.traffic) t.boat.setNight(this.night);
  }

  addCollider(minX, maxX, minZ, maxZ) {
    this.colliders.push({ minX, maxX, minZ, maxZ });
  }

  makeSign({ title, subtitle, x, y, z, width = 18, height = 6.8, ry = 0, accent = "#76e2d4" }) {
    const tex = labelTexture({ title, subtitle, accent });
    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.rotation.y = ry;
    const geo = new THREE.PlaneGeometry(width, height);
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.FrontSide });
    const front = new THREE.Mesh(geo, mat);
    front.position.z = 0.08;
    group.add(front);
    const back = new THREE.Mesh(geo, mat);
    back.position.z = -0.08;
    back.rotation.y = Math.PI;
    group.add(back);
    // thin frame so the panel reads as a sign instead of a glowing decal
    const frameMat = this.materials.steel;
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.35, height * 0.95, 0.35), frameMat);
      post.position.set(side * (width / 2 - 0.2), 0, 0);
      group.add(post);
    }
    const top = new THREE.Mesh(new THREE.BoxGeometry(width, 0.35, 0.35), frameMat);
    top.position.y = height / 2 - 0.2;
    group.add(top);
    this.scene.add(group);
    return group;
  }

  buildPiers() {
    for (const [id, dock] of Object.entries(WORLD.docks)) {
      const p = WORLD.piers[id];
      // Side of the pier that faces its berth.
      const sign = Math.sign(dock.x - p.x);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(p.width, 2.2, p.length), this.materials.concretePier);
      deck.position.set(p.x, QUAY_Y - 1.1, p.z);
      deck.castShadow = true;
      deck.receiveShadow = true;
      this.scene.add(deck);
      this.addCollider(p.x - p.width / 2, p.x + p.width / 2, p.z - p.length / 2, p.z + p.length / 2);

      for (const side of [-1, 1]) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.55, p.length), this.materials.steel);
        beam.position.set(p.x + side * (p.width / 2 - 0.3), QUAY_Y + 0.15, p.z);
        this.scene.add(beam);
      }
      for (let z = p.z - p.length / 2 + 8; z < p.z + p.length / 2; z += 17) {
        for (const side of [-1, 1]) {
          const pile = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.25, 7.2, 8), this.materials.steel);
          pile.position.set(p.x + side * (p.width / 2 - 2.2), -1.4, z);
          this.scene.add(pile);
        }
      }

      const bollards = [];
      for (let z = p.z - p.length / 2 + 12; z < p.z + p.length / 2 - 4; z += 18) {
        bollards.push({ x: p.x - p.width / 2 + 2.1, y: QUAY_Y + 0.2, z, s: 1.1 });
        bollards.push({ x: p.x + p.width / 2 - 2.1, y: QUAY_Y + 0.2, z, s: 1.1 });
        const fx = p.x + sign * (p.width / 2 + 0.4);
        const f = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 5, 10), this.materials.darkRubber);
        f.position.set(fx, 1.8, z);
        this.scene.add(f);
      }
      this.inst("mooring-bollard-2d4bc9", bollards);

      this.cloneAsset("dock-warehouse-bf0967", { x: p.x, y: QUAY_Y, z: p.z - p.length / 2 + 24, ry: sign * Math.PI / 2, s: 1.45 });
      this.cloneAsset("site-cabin-e9ee10", { x: p.x - 8, y: QUAY_Y, z: p.z + 40, ry: Math.PI / 2, s: 1.1 });
      this.inst("wooden-crate-e46521", [
        { x: p.x + 9, y: QUAY_Y, z: p.z + 22, s: 1.1 },
        { x: p.x + 7.5, y: QUAY_Y, z: p.z + 24, s: 0.9 },
        { x: p.x + 8.4, y: QUAY_Y + 0.6, z: p.z + 23, s: 0.8 },
        { x: p.x - 9, y: QUAY_Y, z: p.z + 10, s: 0.9 },
      ]);
      this.inst("barrel-8d63c4", [
        { x: p.x - 8, y: QUAY_Y, z: p.z + 6, s: 1 },
        { x: p.x - 7, y: QUAY_Y, z: p.z + 8, s: 0.9 },
      ]);

      for (const z of [p.z - 56, p.z, p.z + 58]) {
        this.cloneAsset("seafront-lamp-post-28bada", { x: p.x - p.width / 2 + 3, y: QUAY_Y, z, s: 1.2 });
        this.addGlow(p.x - p.width / 2 + 3, QUAY_Y + 4.8, z, 0xffcf8a, 6, 0.55);
      }
      const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 3.6, 6), this.materials.glowGreen);
      beacon.position.set(dock.x - sign * 7, 2.6, dock.z - 21);
      this.scene.add(beacon);
      this.addGlow(beacon.position.x, 4.5, beacon.position.z, 0x53ffa6, 7, 0.7);

      this.makeSign({
        title: `PIER ${id}`,
        subtitle: `${dock.name} · ${id === "A" ? "WEST" : "EAST"} BERTH`,
        x: p.x,
        y: 9,
        z: p.z + p.length / 2 + 1.5,
        width: 12,
        height: 4.5,
        accent: "#69d69a",
      });

      this.inst("lifebuoy-on-a-post-57421b", [
        { x: dock.x + sign * -5, y: QUAY_Y, z: dock.z + 8, s: 1.2, ry: sign > 0 ? Math.PI : 0 },
        { x: dock.x + sign * -5, y: QUAY_Y, z: dock.z - 12, s: 1.2, ry: sign > 0 ? Math.PI : 0 },
      ]);
    }
  }

  buildCentralPiers() {
    const build = (x, z, sign, label, sub) => {
      const deck = new THREE.Mesh(new THREE.BoxGeometry(46, 2, 62), this.materials.concretePier);
      deck.position.set(x, QUAY_Y - 1, z);
      deck.castShadow = true;
      deck.receiveShadow = true;
      this.scene.add(deck);
      this.addCollider(x - 23, x + 23, z - 31, z + 31);
      const apron = new THREE.Mesh(new THREE.BoxGeometry(40, 0.5, 54), this.materials.woodWide);
      apron.position.set(x, QUAY_Y + 0.15, z);
      this.scene.add(apron);
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(39, 0.8, 24), this.materials.green);
      canopy.position.set(x, QUAY_Y + 6.4, z - sign * 8);
      canopy.rotation.x = sign * 0.045;
      canopy.castShadow = true;
      this.scene.add(canopy);
      for (const side of [-1, 1]) {
        for (let i = -1; i <= 1; i += 1) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.4, 6, 6), this.materials.steel);
          post.position.set(x + side * 17, QUAY_Y + 3.2, z - sign * 8 + i * 9);
          this.scene.add(post);
        }
      }
      for (let i = -1; i <= 1; i += 1) {
        this.cloneAsset("seafront-lamp-post-28bada", { x: x + i * 16, y: QUAY_Y, z: z + sign * 18, s: 1 });
        this.addGlow(x + i * 16, QUAY_Y + 4.4, z + sign * 18, 0xffd49a, 5, 0.5);
      }
      this.inst("mooring-bollard-2d4bc9", [
        { x: x - 18, y: QUAY_Y, z: z - sign * 24, s: 1 },
        { x: x + 18, y: QUAY_Y, z: z - sign * 24, s: 1 },
        { x: x - 18, y: QUAY_Y, z: z + sign * 24, s: 1 },
        { x: x + 18, y: QUAY_Y, z: z + sign * 24, s: 1 },
      ]);
      this.makeSign({ title: label, subtitle: sub, x, y: QUAY_Y + 8.5, z: z + sign * 30, width: 13, height: 4.6, ry: sign < 0 ? 0 : Math.PI, accent: "#d4a45c" });
    };
    const { tst, central } = WORLD.starPiers;
    build(tst.x, tst.z, 1, "尖沙咀", "TSIM SHA TSUI · STAR FERRY");
    build(central.x, central.z, -1, "中環", "CENTRAL · STAR FERRY");
  }

  buildGantryCrane() {
    const g = new THREE.Group();
    const orange = this.materials.orange;
    const steel = this.materials.steelLight;
    const legPositions = [[-8, 0], [8, 0], [-8, 36], [8, 36]];
    for (const [x, z] of legPositions) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(1.6, 35, 1.6), orange);
      leg.position.set(x, 17.5, z);
      leg.castShadow = true;
      g.add(leg);
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.45, 16, 0.45), steel);
      brace.position.set(x, 10, z + (z === 0 ? 6 : -6));
      brace.rotation.x = z === 0 ? 0.45 : -0.45;
      g.add(brace);
    }
    for (const y of [9, 22]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(18, 1.2, 1.2), steel);
      beam.position.set(0, y, 0);
      g.add(beam);
    }
    const topFrame = new THREE.Mesh(new THREE.BoxGeometry(20, 2.2, 38), steel);
    topFrame.position.set(0, 35.5, 18);
    g.add(topFrame);
    const boom = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.4, 90), orange);
    boom.position.set(0, 34, 10);
    g.add(boom);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(4.2, 4.2, 5.4), this.materials.white);
    cab.position.set(0, 30.5, 34);
    cab.castShadow = true;
    g.add(cab);
    const trolley = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.8, 4.2), steel);
    trolley.position.set(0, 32, -9);
    g.add(trolley);
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 18, 4), this.materials.darkRubber);
    cable.position.set(0, 22.6, -9);
    g.add(cable);
    const spreader = new THREE.Mesh(new THREE.BoxGeometry(12, 0.6, 2.6), orange);
    spreader.position.set(0, 13.5, -9);
    g.add(spreader);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.6, 6, 5), this.materials.glowRed);
    tip.position.set(0, 36.8, 36);
    g.add(tip);
    return g;
  }

  buildContainerTerminal() {
    const baseX = WORLD.terminal.x;
    const apron = new THREE.Mesh(new THREE.BoxGeometry(600, 0.35, 165), this.materials.concretePier);
    apron.position.set(baseX, QUAY_Y + 0.18, 392);
    apron.receiveShadow = true;
    this.scene.add(apron);

    for (let x = 380; x <= 920; x += 26) {
      const f = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 6, 10), this.materials.darkRubber);
      f.position.set(x, 1.6, WORLD.northShoreZ - 3.2);
      this.scene.add(f);
    }
    const bollards = [];
    for (let x = 390; x <= 910; x += 22) bollards.push({ x, y: QUAY_Y + 0.2, z: WORLD.northShoreZ - 7, s: 1.3 });
    this.inst("mooring-bollard-2d4bc9", bollards);

    const gantryTemplate = this.buildGantryCrane();
    for (const x of [420, 535, 650, 765, 880]) {
      const crane = gantryTemplate.clone(true);
      crane.position.set(x, QUAY_Y, 318);
      crane.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      this.scene.add(crane);
      this.addGlow(x, QUAY_Y + 37, 354, 0xff5a4a, 5, 0.65);
      this.addGlow(x, QUAY_Y + 36.8, 282, 0xfff0c0, 4, 0.6);
    }
    gantryTemplate.removeFromParent();

    const colors = [0xffb0a0, 0xa8d0ff, 0xa8ffc0, 0xffd0a0, 0xf0f0f0, 0xc8b8ff, 0xffe0a0];
    const placements = [];
    const cols = this.quality === "low" ? 22 : 36;
    const rows = this.quality === "low" ? 4 : 7;
    for (let c = 0; c < cols; c += 1) {
      for (let r = 0; r < rows; r += 1) {
        const stack = 1 + Math.floor(Math.random() * (this.quality === "low" ? 2 : 3));
        for (let s = 0; s < stack; s += 1) {
          placements.push({
            x: 410 + c * 7.4 + (r % 2) * 1.5,
            y: QUAY_Y + s * 2.02,
            z: 362 + r * 3.1,
            ry: Math.PI / 2,
            s: 1,
            color: colors[Math.floor(Math.random() * colors.length)],
          });
        }
      }
    }
    this.inst("modular-freight-container-412fd5", placements, { castShadow: true });

    this.cloneAsset("dock-warehouse-bf0967", { x: 420, y: QUAY_Y, z: 438, ry: Math.PI / 2, s: 3.2 });
    this.cloneAsset("dock-warehouse-bf0967", { x: 900, y: QUAY_Y, z: 438, ry: -Math.PI / 2, s: 2.8 });
    this.cloneAsset("brick-depot-warehouse-3dd642", { x: 730, y: QUAY_Y, z: 458, ry: Math.PI / 2, s: 2.4 });
    this.cloneAsset("yard-crane-316e4a", { x: 455, y: QUAY_Y, z: 410, ry: Math.PI / 2, s: 2.3 });
    this.cloneAsset("yard-crane-316e4a", { x: 770, y: QUAY_Y, z: 410, ry: Math.PI / 2, s: 2.3 });
    this.cloneAsset("cargo-loader-a3da44", { x: 540, y: QUAY_Y, z: 406, ry: Math.PI / 2, s: 1.2 });
    this.cloneAsset("flatbed-delivery-lorry-571458", { x: 880, y: QUAY_Y, z: 402, ry: -Math.PI / 2, s: 1.1 });
    this.cloneAsset("site-cabin-e9ee10", { x: 950, y: QUAY_Y, z: 360, ry: 0, s: 1.2 });
    this.cloneAsset("cargo-container-fd73bc", { x: 360, y: QUAY_Y, z: 340, ry: -Math.PI / 2, s: 1.4 });

    for (const [x, z] of [[520, 470], [820, 475]]) {
      this.cloneAsset("tower-crane-mast-1784a3", { x, y: QUAY_Y, z, s: 2.2 });
      this.cloneAsset("tower-crane-top-d8d9c9", { x, y: QUAY_Y + 33, z, s: 1.05 });
      this.addGlow(x, QUAY_Y + 50, z, 0xff5a4a, 5, 0.7);
    }
    for (const [x, z] of [[390, 340], [930, 340]]) {
      this.cloneAsset("site-lighting-tower-674c45", { x, y: QUAY_Y, z, s: 1.3 });
      this.addGlow(x, QUAY_Y + 12, z, 0xfff0c0, 12, 0.6);
    }

    this.cloneAsset("cargo-freighter-d89fdc", { x: 650, y: -0.45, z: 282, ry: Math.PI / 2, s: 3.1 });
    this.addCollider(604, 696, 250, 304);
    this.cloneAsset("dock-cargo-barge-69dc4b", { x: 940, y: -0.2, z: 250, ry: Math.PI / 2, s: 2.8 });
    this.addCollider(912, 968, 234, 266);

    const lineMat = new THREE.LineBasicMaterial({ color: 0x1b1f20 });
    for (const off of [-25, 0, 25]) {
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(650 + off, 8, 302),
        new THREE.Vector3(650 + off * 1.3, 4.4, 306),
      ]);
      this.scene.add(new THREE.Line(geo, lineMat));
    }
  }

  addLanternString(x1, z1, x2, z2, y = QUAY_Y + 6.5) {
    const mat = new THREE.MeshStandardMaterial({ color: 0x2a2118, emissive: 0xffc277, emissiveIntensity: 0.9, roughness: 0.5 });
    const n = 9;
    const pts = [];
    for (let i = 0; i <= n; i += 1) {
      const t = i / n;
      const sag = Math.sin(t * Math.PI) * 1.3;
      const x = THREE.MathUtils.lerp(x1, x2, t);
      const z = THREE.MathUtils.lerp(z1, z2, t);
      pts.push(new THREE.Vector3(x, y - sag, z));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(30)), new THREE.LineBasicMaterial({ color: 0x201c18 }));
    this.scene.add(line);
    for (let i = 1; i < n; i += 1) {
      const p = pts[i];
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.32, 6, 5), mat);
      bulb.position.copy(p);
      this.scene.add(bulb);
      if (i % 2 === 0) this.addGlow(p.x, p.y, p.z, 0xffc277, 4.2, 0.6);
    }
  }

  buildMarkets() {
    for (const market of Object.values(WORLD.markets)) {
      const sign = market.z > 0 ? 1 : -1;
      const pierZ = sign * 215;
      const pierX = market.x - 22;
      const deck = new THREE.Mesh(new THREE.BoxGeometry(24, 1.7, 190), this.materials.wood);
      deck.position.set(pierX, QUAY_Y - 0.8, pierZ);
      deck.castShadow = true;
      deck.receiveShadow = true;
      this.scene.add(deck);
      this.addCollider(pierX - 12, pierX + 12, pierZ - 95, pierZ + 95);
      for (let z = pierZ - 88; z < pierZ + 90; z += 13) {
        for (const side of [-1, 1]) {
          const pile = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.72, 5.4, 6), this.materials.darkRubber);
          pile.position.set(pierX + side * 9.8, -0.7, z);
          this.scene.add(pile);
        }
      }
      const rails = [];
      for (let z = pierZ - 88; z <= pierZ + 88; z += 4) {
        rails.push({ x: pierX - 11.4, y: QUAY_Y, z, s: 1, ry: Math.PI / 2 });
        rails.push({ x: pierX + 11.4, y: QUAY_Y, z, s: 1, ry: Math.PI / 2 });
      }
      this.inst("boardwalk-railing-run-4851f1", rails, { castShadow: false });

      this.cloneAsset("boat-shed-74c94f", {
        x: pierX, y: QUAY_Y, z: sign * 270, ry: sign > 0 ? Math.PI : 0, s: 1.75,
      });
      const stalls = [];
      for (let i = 0; i < 4; i += 1) {
        stalls.push({
          x: pierX - 5.2 + (i % 2) * 10,
          y: QUAY_Y,
          z: sign * (188 - Math.floor(i / 2) * 21),
          ry: sign > 0 ? 0 : Math.PI,
          s: 1.4,
        });
      }
      this.inst("mercado-stall-6e6ba3", stalls);
      this.inst("market-stall-94937d", [
        { x: pierX, y: QUAY_Y, z: sign * 145, ry: sign > 0 ? 0 : Math.PI, s: 2 },
      ]);
      this.inst("wooden-crate-e46521", [
        { x: pierX - 8, y: QUAY_Y, z: sign * 158, s: 1.2 },
        { x: pierX - 6.4, y: QUAY_Y, z: sign * 160, s: 0.8 },
        { x: pierX + 8, y: QUAY_Y, z: sign * 166, s: 1.1 },
        { x: pierX + 8, y: QUAY_Y, z: sign * 171, s: 0.7 },
      ]);
      this.inst("barrel-8d63c4", [
        { x: pierX + 7, y: QUAY_Y, z: sign * 177, s: 1.1 },
        { x: pierX - 7.5, y: QUAY_Y, z: sign * 181, s: 1 },
      ]);
      this.cloneAsset("drying-net-rack-93ec3b", { x: pierX, y: QUAY_Y, z: sign * 200, ry: sign > 0 ? 0 : Math.PI, s: 1.7 });
      this.cloneAsset("net-pile-0bd489", { x: pierX - 4, y: QUAY_Y, z: sign * 205, s: 1.4 });
      this.cloneAsset("fisherman-in-waders-6dc25e", { x: pierX + 5, y: QUAY_Y, z: sign * 190, ry: sign > 0 ? Math.PI : 0, s: 1.1 });
      this.cloneAsset("small-fishing-boat-4ac0e3", { x: market.x + 20, y: -0.3, z: sign * 150, ry: 0.3, s: 1.7 });
      this.cloneAsset("small-fishing-boat-4ac0e3", { x: market.x + 34, y: -0.3, z: sign * 172, ry: Math.PI - 0.4, s: 1.5 });
      this.cloneAsset("rowing-dinghy-022673", { x: market.x + 27, y: 0.05, z: sign * 210, ry: -0.5, s: 1.2 });
      this.addCollider(market.x + 21, market.x + 33, sign * 210 - 6, sign * 210 + 6);

      for (const z of [pierZ - 60, pierZ + 10, pierZ + 70]) {
        this.cloneAsset("seafront-lamp-post-28bada", { x: pierX - 9, y: QUAY_Y, z, s: 1.1 });
        this.addGlow(pierX - 9, QUAY_Y + 4.6, z, 0xffcf8a, 5.5, 0.55);
      }
      this.addLanternString(pierX - 10, sign * 185, pierX + 10, sign * 185, QUAY_Y + 6.2);
      this.addLanternString(pierX - 10, sign * 225, pierX + 10, sign * 225, QUAY_Y + 6.2);

      this.makeSign({
        title: market.name,
        subtitle: `${market.en} · FISH MARKET`,
        x: pierX,
        y: QUAY_Y + 10,
        z: sign * 134,
        width: 17,
        height: 5.4,
        ry: sign > 0 ? Math.PI : 0,
        accent: "#ffcf78",
      });

      const ringMat = new THREE.MeshBasicMaterial({
        color: market.color,
        transparent: true,
        opacity: 0.3,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(new THREE.RingGeometry(22, 30, 48), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(market.x, 0.09, market.z);
      this.marketGroup.add(ring);
      const inner = new THREE.Mesh(new THREE.RingGeometry(8, 10, 32), ringMat);
      inner.rotation.x = -Math.PI / 2;
      inner.position.set(market.x, 0.1, market.z);
      this.marketGroup.add(inner);
      const label = new THREE.Sprite(new THREE.SpriteMaterial({
        map: labelTexture({ title: market.short, subtitle: market.en, width: 512, height: 192, accent: `#${new THREE.Color(market.color).getHexString()}` }),
        transparent: true,
        depthWrite: false,
      }));
      label.position.set(market.x, 12, market.z);
      label.scale.set(18, 6.75, 1);
      this.marketGroup.add(label);
      this.marketMarkers.push({ ring, inner, label, x: market.x, z: market.z, id: market.id });
      this.addGlow(market.x, 3.5, market.z, market.color, 16, 0.25, this.marketGroup);
    }
  }

  buildLighthouses() {
    this.lighthouseBeams = [];
    for (const x of [-1012, 1012]) {
      const island = new THREE.Mesh(new THREE.CylinderGeometry(26, 32, 9, 9), this.materials.rock);
      island.position.set(x, -1.5, 0);
      island.castShadow = true;
      island.receiveShadow = true;
      this.scene.add(island);
      this.addCollider(x - 29, x + 29, -29, 29);
      this.inst("large-boulder-a29b99", [
        { x: x - 22, y: 1.5, z: 8, s: 1.6, ry: 0.4 },
        { x: x + 18, y: 1.2, z: -10, s: 1.3, ry: 2.1 },
        { x: x + 4, y: 2.2, z: 20, s: 1.2, ry: 1.4 },
        { x: x - 14, y: 1.0, z: -18, s: 1.1, ry: 0.8 },
      ]);
      this.cloneAsset("old-lighthouse-48ca6c", { x, y: 2.5, z: 0, ry: Math.PI / 4, s: 0.88 });
      const lampY = 2.5 + 13.88 * 0.88;
      this.addGlow(x, lampY, 0, 0xfff0c0, 16, 0.8);
      this.addGlow(x, 5, 0, 0x53ffa6, 12, 0.25);
      const beamMat = new THREE.MeshBasicMaterial({
        color: 0xfff0c0,
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 14, 120, 14, 1, true), beamMat);
      beam.rotation.z = Math.PI / 2;
      beam.position.set(x, lampY, 0);
      this.scene.add(beam);
      this.lighthouseBeams.push({ beam, mat: beamMat, phase: x > 0 ? 0 : Math.PI });
      this.cloneAsset("nav-beacon-1211c9", { x: x + (x > 0 ? -18 : 18), y: 2, z: 22, s: 1 });
    }
  }

  buildMountains() {
    const makeRidge = (zBase, height, seed, colorBottom, colorTop, width = 4200, segments = 90) => {
      let a = seed;
      const rand = () => {
        a = (a * 1664525 + 1013904223) >>> 0;
        return a / 4294967296;
      };
      const pos = [];
      const col = [];
      const idx = [];
      const cb = new THREE.Color(colorBottom);
      const ct = new THREE.Color(colorTop);
      for (let i = 0; i <= segments; i += 1) {
        const t = i / segments;
        const x = -width / 2 + t * width;
        const h = height * (
          0.35
          + Math.sin(t * Math.PI * 3.1 + seed) * 0.1
          + Math.sin(t * Math.PI * 7.3 + seed * 0.7) * 0.06
          + Math.sin(t * Math.PI * 17.0 + seed * 1.7) * 0.035
        ) + height * 0.22 * Math.max(0, Math.sin(t * Math.PI * 2.2 + seed * 0.4));
        const hh = Math.max(18, h + (rand() - 0.5) * height * 0.08);
        pos.push(x, -5, zBase, x, hh, zBase);
        const c = cb.clone().lerp(ct, THREE.MathUtils.clamp(hh / height, 0, 1));
        col.push(cb.r, cb.g, cb.b, c.r, c.g, c.b);
        if (i < segments) {
          const k = i * 2;
          idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      const mat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 1,
        metalness: 0,
        side: THREE.DoubleSide,
        flatShading: true,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      this.scene.add(mesh);
      return mesh;
    };
    // Near hills are real terrain in city.js; these are only the distant hazy ranges.
    makeRidge(-1650, 470, 27, 0x2c4436, 0x6f8a7c);
    makeRidge(1780, 520, 33, 0x2e4538, 0x75897e);
  }

  buildWaterfrontBuildings() {
    // The skyline itself is generated in city.js; this only dresses the harbourfront road.
    const carts = [
      { id: "hot-dog-cart-115192", x: -210, z: 354 },
      { id: "hot-dog-cart-115192", x: 170, z: -354 },
      { id: "newsstand-6dfd65", x: -460, z: -350 },
      { id: "newsstand-6dfd65", x: 420, z: 352 },
      { id: "bus-shelter-f786b4", x: -120, z: 356 },
      { id: "bus-shelter-f786b4", x: 250, z: -356 },
    ];
    for (const c of carts) {
      this.cloneAsset(c.id, { x: c.x, y: QUAY_Y + 0.25, z: c.z, ry: c.z > 0 ? Math.PI / 2 : -Math.PI / 2, s: 1.2 });
    }
    this.inst("traffic-light-b217a2", [
      { x: -330, y: QUAY_Y + 0.2, z: 346, s: 1.2 },
      { x: 330, y: QUAY_Y + 0.2, z: -346, s: 1.2 },
      { x: -330, y: QUAY_Y + 0.2, z: -346, s: 1.2 },
      { x: 330, y: QUAY_Y + 0.2, z: 346, s: 1.2 },
    ]);
    this.inst("fire-hydrant-b68b17", [
      { x: -260, y: QUAY_Y + 0.2, z: 342, s: 1 },
      { x: 140, y: QUAY_Y + 0.2, z: -342, s: 1 },
      { x: 470, y: QUAY_Y + 0.2, z: 342, s: 1 },
    ]);

    this.cloneAsset("concrete-core-section-39af7c", { x: -520, y: QUAY_Y, z: -430, ry: Math.PI / 2, s: 3.2 });
    this.cloneAsset("steel-frame-bay-91d3b6", { x: -520, y: QUAY_Y, z: -445, ry: 0, s: 4 });
    this.cloneAsset("mobile-crane-671d3f", { x: -490, y: QUAY_Y + 0.2, z: -446, ry: Math.PI * 0.85, s: 1.4 });
    this.cloneAsset("site-cabin-e9ee10", { x: -556, y: QUAY_Y + 0.2, z: -462, ry: Math.PI / 2, s: 1.2 });
  }

  buildPromenadeProps() {
    const treeSpecs = [
      ["broadleaf-oak-997c22", 1.1],
      ["maple-tree-65fa12", 1.15],
      ["birch-tree-181b33", 1.0],
      ["tall-pine-tree-ab4108", 0.85],
    ];
    for (let i = 0; i < treeSpecs.length; i += 1) {
      const [id, baseScale] = treeSpecs[i];
      const placements = [];
      for (const sign of [1, -1]) {
        for (let x = -1160 + i * 27; x <= 1160; x += 58) {
          if (Math.abs(x) < 150 || (x > 700 && x < 930) || (x > -930 && x < -700)) continue;
          placements.push({
            x: x + (Math.random() - 0.5) * 8,
            y: QUAY_Y + 0.35,
            z: sign * (WORLD.northShoreZ + 27 + Math.random() * 3),
            ry: Math.random() * Math.PI * 2,
            s: baseScale * (0.85 + Math.random() * 0.35),
          });
        }
      }
      if (placements.length) this.inst(id, placements, { castShadow: true });
    }
    const bushes = [];
    for (const sign of [1, -1]) {
      for (let x = -1120; x <= 1120; x += 34) {
        if (Math.abs(x) < 150) continue;
        bushes.push({ x, y: QUAY_Y + 0.35, z: sign * (WORLD.northShoreZ + 22 + Math.random() * 4), s: 0.8 + Math.random() * 0.5, ry: Math.random() * 6 });
      }
    }
    this.inst("round-bush-cd2ac0", bushes, { castShadow: false });
    this.inst("grass-tuft-a40a08", [
      { x: -600, y: QUAY_Y + 0.3, z: 335, s: 3.5 },
      { x: 620, y: QUAY_Y + 0.3, z: -335, s: 3.2 },
      { x: -860, y: QUAY_Y + 0.3, z: -334, s: 2.8 },
      { x: 980, y: QUAY_Y + 0.3, z: 334, s: 3.0 },
    ], { castShadow: false });

    const streetTrees = [];
    for (const sign of [1, -1]) {
      for (let x = -1150; x <= 1150; x += 46) {
        if (Math.abs(x) < 170) continue;
        streetTrees.push({ x, y: QUAY_Y + 0.3, z: sign * (WORLD.northShoreZ + 40), s: 1.2, ry: Math.random() * 6 });
      }
    }
    this.inst("street-tree-0d33f3", streetTrees, { castShadow: true });

    this.cloneAsset("fisherman-in-waders-6dc25e", { x: 150, y: QUAY_Y + 0.4, z: -302, ry: Math.PI, s: 1.05 });
    this.cloneAsset("fisherman-in-waders-6dc25e", { x: -180, y: QUAY_Y + 0.4, z: 302, ry: 0, s: 1.05 });
    this.cloneAsset("fisherman-in-waders-6dc25e", { x: 940, y: QUAY_Y + 0.4, z: -302, ry: Math.PI, s: 1.05 });
  }


  buildBuoys() {
    if (this._buoysHydrated) return;
    const points = [
      [990, 90, 0], [990, -90, 1], [760, 120, 0], [760, -120, 1],
      [430, 142, 0], [430, -142, 1], [-430, 142, 0], [-430, -142, 1],
      [-760, 120, 0], [-760, -120, 1], [-990, 90, 0], [-990, -90, 1],
    ];
    if (!this._buoyCollidersAdded) {
      this._buoyCollidersAdded = true;
      for (const [x, z] of points) this.addCollider(x - 2.6, x + 2.6, z - 2.6, z + 2.6);
    }
    if (!this.assets.get("nav-beacon-1211c9")) return;
    this._buoysHydrated = true;
    for (const [x, z, red] of points) {
      const obj = this.cloneAsset("nav-beacon-1211c9", { x, y: 0, z, ry: Math.random() * 6, s: 1.15, castShadow: false });
      if (!obj) continue;
      const parent = new THREE.Group();
      parent.position.set(x, 0, z);
      this.buoyGroup.add(parent);
      parent.add(obj);
      obj.position.set(0, 0, 0);
      this.addGlow(0, 3.4, 0, red ? 0xff5a4a : 0x53ffa6, 5, 0.5, parent);
      this.buoys.push({ group: parent, phase: Math.random() * 6, base: 0 });
    }
  }

  buildBerths() {
    for (const [id, dock] of Object.entries(WORLD.docks)) {
      const group = new THREE.Group();
      group.position.set(dock.x, 0, dock.z);
      const mat = new THREE.MeshBasicMaterial({
        color: 0x53ffa6,
        transparent: true,
        opacity: 0.07,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const pad = new THREE.Mesh(new THREE.PlaneGeometry(17, 46), mat);
      pad.rotation.x = -Math.PI / 2;
      pad.position.y = 0.07;
      group.add(pad);
      const edgeMat = new THREE.MeshBasicMaterial({ color: 0x69ffb4, transparent: true, opacity: 0.42, depthWrite: false });
      for (const side of [-1, 1]) {
        const edge = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 46), edgeMat);
        edge.position.set(side * 8.4, 0.1, 0);
        group.add(edge);
      }
      for (const side of [-1, 1]) {
        const edge = new THREE.Mesh(new THREE.BoxGeometry(17, 0.06, 0.5), edgeMat);
        edge.position.set(0, 0.1, side * 22.8);
        group.add(edge);
      }
      const ring = new THREE.Mesh(new THREE.RingGeometry(5.6, 7.2, 40), mat.clone());
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.11;
      group.add(ring);
      for (const [sx, sz] of [[-9, -24], [9, -24], [-9, 24], [9, 24]]) {
        const buoy = new THREE.Mesh(new THREE.SphereGeometry(0.7, 8, 6), this.materials.glowGreen);
        buoy.position.set(sx, 0.8, sz);
        group.add(buoy);
        this.addGlow(sx, 1.1, sz, 0x53ffa6, 3.2, 0.45, group);
      }
      this.berthGroup.add(group);
      this.berths[id] = { group, mat, edgeMat, ring, pad };
    }
  }

  buildRaceCourse() {
    const pts = raceGatePoints();
    for (let i = 0; i < pts.length; i += 1) {
      const p = pts[i];
      const next = pts[(i + 1) % pts.length];
      const prev = pts[(i - 1 + pts.length) % pts.length];
      const yaw = Math.atan2(next.x - prev.x, next.z - prev.z);
      const group = new THREE.Group();
      group.position.set(p.x, 0, p.z);
      group.visible = false;
      const isStart = i === 0;
      const ringMat = new THREE.MeshBasicMaterial({
        color: isStart ? 0xffd36a : 0x76e2d4,
        transparent: true,
        opacity: isStart ? 0.55 : 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(RACE.ringRadius, 0.5, 6, 64), ringMat);
      ring.position.y = 8.6;
      ring.rotation.y = yaw;
      group.add(ring);
      const beamMat = new THREE.MeshBasicMaterial({
        color: isStart ? 0xffd36a : 0x76e2d4,
        transparent: true,
        opacity: 0.05,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 44, 12, 1, true), beamMat);
      beam.position.y = 22;
      group.add(beam);
      const label = new THREE.Sprite(new THREE.SpriteMaterial({
        map: gateLabelTexture(String(i + 1).padStart(2, "0"), isStart),
        transparent: true,
        depthWrite: false,
        depthTest: false,
      }));
      label.position.y = 8.6 + RACE.ringRadius + 5.5;
      label.scale.set(10, 5, 1);
      label.renderOrder = 5;
      group.add(label);
      for (const side of [-1, 1]) {
        const buoy = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), isStart ? this.materials.brass : this.materials.glowCyan);
        buoy.position.set(side * RACE.ringRadius * 0.82, 0.9, 0);
        group.add(buoy);
      }
      if (isStart) {
        const lineTex = checkerTexture();
        const lineMat = new THREE.MeshBasicMaterial({ map: lineTex, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false });
        const line = new THREE.Mesh(new THREE.PlaneGeometry(34, 5.2), lineMat);
        line.rotation.x = -Math.PI / 2;
        line.rotation.z = yaw;
        line.position.y = 0.09;
        group.add(line);
      }
      this.raceGroup.add(group);
      this.gates.push({ index: i, group, ring, ringMat, beam, beamMat, label, x: p.x, z: p.z, yaw });
    }

    const crateMat = new THREE.MeshStandardMaterial({
      map: questionTexture(),
      emissiveMap: questionTexture(),
      emissive: 0xffb84a,
      emissiveIntensity: 0.85,
      metalness: 0.25,
      roughness: 0.42,
    });
    const crateGeo = new THREE.BoxGeometry(4.2, 4.2, 4.2);
    const spots = [1, 2, 3, 5, 6, 7];
    spots.forEach((gateIndex, i) => {
      const p = pts[gateIndex];
      const tx = nextDir(pts[gateIndex - 1] || pts[pts.length - 1], p);
      const side = i % 2 === 0 ? 1 : -1;
      const mesh = new THREE.Mesh(crateGeo, crateMat);
      mesh.position.set(p.x + tx.z * side * 19, 4.4, p.z - tx.x * side * 19);
      mesh.castShadow = true;
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTexture(), color: 0xffc36a, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending,
      }));
      glow.scale.set(12, 12, 1);
      mesh.add(glow);
      mesh.visible = false;
      this.raceGroup.add(mesh);
      this.crates.push({ mesh, active: true, cooldown: 0, baseY: 4.4, phase: Math.random() * 6 });
    });
  }

  buildFishSchools() {
    for (const s of FISHING.schools) {
      const species = FISHING.species[s.species];
      const school = new FishSchool(s.x, s.z, s.species, species.rarity);
      school.species = species;
      this.fishGroup.add(school.group);
      this.schools.push(school);
    }
  }

  buildBirds() {
    const mat = new THREE.MeshStandardMaterial({ color: 0xe2ebe7, roughness: 0.82, metalness: 0, side: THREE.DoubleSide });
    const wingGeo = new THREE.BufferGeometry();
    wingGeo.setAttribute("position", new THREE.Float32BufferAttribute([
      0, 0, 0, 2.3, 0.15, 0.25, 0, 0, 1.1,
    ], 3));
    wingGeo.computeVertexNormals();
    for (let i = 0; i < 11; i += 1) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.4, 5), mat);
      body.rotation.x = Math.PI / 2;
      g.add(body);
      const leftPivot = new THREE.Group();
      const rightPivot = new THREE.Group();
      const left = new THREE.Mesh(wingGeo, mat);
      left.scale.x = -1;
      leftPivot.add(left);
      const right = new THREE.Mesh(wingGeo, mat);
      rightPivot.add(right);
      g.add(leftPivot, rightPivot);
      const cx = -500 + Math.random() * 1000;
      const cz = -180 + Math.random() * 360;
      const angle = Math.random() * Math.PI * 2;
      const radius = 30 + Math.random() * 90;
      const speed = 0.08 + Math.random() * 0.08;
      const height = 18 + Math.random() * 26;
      g.scale.setScalar(1.1 + Math.random() * 0.8);
      this.birdGroup.add(g);
      this.birds.push({ group: g, left: leftPivot, right: rightPivot, cx, cz, angle, radius, speed, height, phase: Math.random() * 6 });
    }
  }

  buildTraffic() {
    if (this._trafficHydrated || !TRAFFIC.every((t) => this.assets.boat(t.key))) return;
    this._trafficHydrated = true;
    for (const spec of TRAFFIC) {
      if (!this.assets.boat(spec.key)) {
        console.warn(`Traffic model missing, skipping: ${spec.key}`);
        continue;
      }
      const [x, z] = spec.route[0];
      const [nx, nz] = spec.route[1];
      try {
        const boat = new Boat(this.assets, spec.key, { isPlayer: false, x, z, yaw: Math.atan2(nx - x, nz - z) });
        boat.attach(this.scene);
        boat.setNight(this.night);
        this.boats.push(boat);
        this.traffic.push({
          boat,
          spec,
          target: 1,
          route: spec.route,
          maxKnots: spec.speed,
          wait: 0,
        });
      } catch (error) {
        console.warn(`Traffic model failed, skipping: ${spec.key}`, error);
      }
    }
  }

  setRaceBoats(boats) {
    this.raceBoats = boats;
  }

  setHeroBoat(boat) {
    this.hero = boat;
  }

  // Every hull that should physically interact this frame.
  collisionBoats() {
    const list = [];
    for (const t of this.traffic) if (t.boat.root.visible) list.push(t.boat);
    if (this.player) list.push(this.player);
    if (this.hero && this.hero.root.parent) list.push(this.hero);
    if (this.raceBoats) list.push(...this.raceBoats);
    return list;
  }

  // Moves AI traffic and separates any overlapping hulls. Returns collision events.
  simulate(dt, time) {
    this.updateTraffic(dt, time);
    return resolveBoatCollisions(this.collisionBoats(), time);
  }

  buildVehicles() {
    if (this._vehiclesHydrated || !["yellow-cab-8df4a0", "city-bus-49fd97", "delivery-truck-a9537e"].every((k) => this.assets.has(k))) return;
    this._vehiclesHydrated = true;
    const add = (id, x, z, dir, speed, length) => {
      const obj = this.cloneAsset(id, { x, y: QUAY_Y + 0.24, z, ry: dir > 0 ? Math.PI / 2 : -Math.PI / 2, s: 1.05, castShadow: true });
      if (!obj) return;
      const head = [];
      const tail = [];
      for (const side of [-1, 1]) {
        const h = new THREE.Sprite(new THREE.SpriteMaterial({
          map: glowTexture(), color: 0xfff0c0, transparent: true, opacity: 0.1, depthWrite: false, blending: THREE.AdditiveBlending,
        }));
        h.position.set(side * 0.7, 0.8, length * 0.47);
        h.scale.set(2.4, 2.4, 1);
        obj.add(h);
        head.push(h.material);
        const t = new THREE.Sprite(new THREE.SpriteMaterial({
          map: glowTexture(), color: 0xff3b30, transparent: true, opacity: 0.1, depthWrite: false, blending: THREE.AdditiveBlending,
        }));
        t.position.set(side * 0.7, 0.8, -length * 0.47);
        t.scale.set(1.8, 1.8, 1);
        obj.add(t);
        tail.push(t.material);
      }
      this.vehicleGroup.add(obj);
      this.vehicles.push({ obj, x, z, dir, speed, head, tail, half: length / 2 });
    };
    add("yellow-cab-8df4a0", -420, -352, 1, 9, 4.6);
    add("city-bus-49fd97", -320, 352, 1, 6.5, 11);
    add("delivery-truck-a9537e", 180, -352, 1, 7, 6);
    add("yellow-cab-8df4a0", 640, 352, -1, 9.5, 4.6);
    add("city-bus-49fd97", 860, -352, -1, 6, 11);
    add("delivery-truck-a9537e", -800, 352, -1, 7.2, 6);
  }

  buildConstruction() {
    this.cloneAsset("tower-crane-mast-1784a3", { x: -520, y: QUAY_Y, z: -466, s: 2.6 });
    this.cloneAsset("tower-crane-top-d8d9c9", { x: -520, y: QUAY_Y + 39, z: -466, s: 1.25 });
    this.addGlow(-520, QUAY_Y + 58, -466, 0xff5a4a, 5, 0.65);
    this.cloneAsset("scaffold-bay-4e051b", { x: -475, y: QUAY_Y, z: -442, s: 1.6 });
    this.cloneAsset("scaffold-bay-4e051b", { x: -475, y: QUAY_Y + 5, z: -442, s: 1.6 });
    this.inst("site-traffic-cone-d3ce94", [
      { x: -500, y: QUAY_Y + 0.2, z: -430, s: 1.2 },
      { x: -495, y: QUAY_Y + 0.2, z: -425, s: 1.2 },
      { x: -485, y: QUAY_Y + 0.2, z: -430, s: 1.2 },
    ]);
  }

  setTime(id) {
    const preset = TIME_PRESETS[id] || TIME_PRESETS.sunset;
    this.timeId = id in TIME_PRESETS ? id : "sunset";
    this.night = preset.night;
    this.preset = preset;
    this.scene.fog = new THREE.FogExp2(preset.fog, preset.fogDensity);
    this.sky.setPreset(this.timeId);
    this.water.setPreset(this.timeId);
    this.water.setSun(this.sky.sunDir);
    this.foam.setPreset(preset);
    this.city.update(0, preset.night);

    try {
      const tex = makeEnvTexture(preset);
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const rt = pmrem.fromEquirectangular(tex);
      if (this.envRT) this.envRT.dispose();
      this.envRT = rt;
      this.scene.environment = rt.texture;
      this.scene.environmentIntensity = id === "night" ? 0.38 : id === "day" ? 0.7 : 0.62;
      tex.dispose();
      pmrem.dispose();
    } catch (error) {
      console.warn("Environment map unavailable", error);
    }

    for (const b of this.boats) b.setNight(preset.night);
    for (const v of this.vehicles) {
      for (const m of v.head) m.opacity = 0.08 + preset.night * 0.9;
      for (const m of v.tail) m.opacity = 0.06 + preset.night * 0.8;
    }
    for (const be of this.lighthouseBeams) be.mat.opacity = preset.night * 0.075;
    this.updateGlowIntensity();
    return preset;
  }

  updateGlowIntensity() {
    const n = this.night;
    for (let i = 0; i < this.glows.length; i += 1) {
      const g = this.glows[i];
      g.sprite.material.opacity = g.base * (0.28 + n * 1.1);
    }
  }

  setMode(modeId) {
    this.modeId = modeId;
    const race = modeId === "race";
    this.raceActive = race;
    this.raceGroup.visible = race;
    this.berthGroup.visible = modeId === "harbor" || modeId === "free";
    this.marketGroup.visible = modeId === "fishing" || modeId === "harbor" || modeId === "free";
    this.fishGroup.visible = modeId === "fishing";
    this.setTrafficVisible(!race);
    for (const g of this.gates) g.group.visible = false;
    for (const c of this.crates) c.mesh.visible = false;
    if (race) this.setRaceGate(0);
  }

  setRaceGate(index) {
    this.raceGateIndex = index;
    for (const g of this.gates) {
      g.group.visible = g.index === index;
      g.beam.visible = g.index === index;
    }
  }

  setRaceCourseVisible(visible) {
    this.raceGroup.visible = visible;
    if (!visible) for (const g of this.gates) g.group.visible = false;
  }

  setTrafficVisible(visible) {
    for (const t of this.traffic) t.boat.setVisible(visible);
  }

  setTrafficPaused(paused) {
    this.trafficPaused = paused;
  }

  setQuality(level) {
    this.quality = level;
    this.sky.setQuality(level);
    this.water.setQuality(level);
    this.city.group.traverse((o) => {
      if (o.isMesh) o.castShadow = level !== "low";
    });
  }

  updateTraffic(dt, time) {
    if (this.trafficPaused) return;
    const others = this.collisionBoats();
    for (const t of this.traffic) {
      if (!t.boat.root.visible) continue;
      const boat = t.boat;
      if (t.wait > 0) {
        t.wait -= dt;
        boat.update(dt, { throttle: 0, steer: 0, colliders: this.colliders, time });
        if (t.wait <= 0 && t.spec.shuttle) {
          // The Star Ferry is double-ended: it never turns round, it just changes which end leads.
          boat.yaw = (boat.yaw + Math.PI) % (Math.PI * 2);
          boat.speed = 0;
        }
        continue;
      }
      const route = t.route;
      const target = route[t.target];
      const dist = Math.hypot(target[0] - boat.x, target[1] - boat.z);
      if (dist < (t.spec.shuttle ? 10 : 30)) {
        t.target = (t.target + 1) % route.length;
        if (t.spec.shuttle) {
          t.wait = t.spec.dwell || 6;
          continue;
        }
      }
      const tgt = route[t.target];
      const avoid = avoidance(boat, others);
      boat.steerTo(tgt[0], tgt[1], dt, {
        throttle: 0.85,
        maxKnots: t.maxKnots,
        arriveRadius: t.spec.shuttle ? 60 : 12,
        colliders: this.colliders,
        time,
        avoidSteer: avoid.steer,
        avoidThrottle: avoid.throttle,
      });
    }
  }

  updateVehicles(dt, time) {
    for (const v of this.vehicles) {
      v.x += v.dir * v.speed * dt;
      if (v.x > 1180) v.x = -1180;
      if (v.x < -1180) v.x = 1180;
      v.obj.position.x = v.x;
      v.obj.position.z = v.z;
    }
  }

  updateGates(time) {
    const active = this.gates[this.raceGateIndex];
    for (const g of this.gates) {
      if (!g.group.visible) continue;
      g.ringMat.opacity = 0.34 + Math.sin(time * 2.2) * 0.12 + (g.index === 0 ? 0.12 : 0);
      g.label.position.y = 8.6 + RACE.ringRadius + 5.5 + Math.sin(time * 1.4 + g.index) * 0.5;
      g.ring.rotation.z = time * 0.08;
    }
    if (active) active.beamMat.opacity = 0.035 + Math.sin(time * 1.8) * 0.02;
  }

  updateCrates(time) {
    for (const c of this.crates) {
      if (!c.mesh.visible) continue;
      c.mesh.position.y = c.baseY + Math.sin(time * 1.4 + c.phase) * 0.7;
      c.mesh.rotation.y = time * 0.6 + c.phase;
    }
  }

  updateBuoys(time, dt) {
    for (const b of this.buoys) {
      b.group.position.y = Math.sin(time * 0.85 + b.phase) * 0.18;
      b.group.rotation.z = Math.sin(time * 0.6 + b.phase) * 0.025;
    }
  }

  updateBirds(dt, time) {
    for (const b of this.birds) {
      b.angle += b.speed * dt;
      const x = b.cx + Math.cos(b.angle) * b.radius;
      const z = b.cz + Math.sin(b.angle) * b.radius;
      const y = b.height + Math.sin(time * 0.5 + b.phase) * 2.5;
      b.group.position.set(x, y, z);
      b.group.rotation.y = -b.angle;
      const flap = 0.55 + Math.sin(time * 5.4 + b.phase) * 0.35;
      b.left.rotation.z = flap;
      b.right.rotation.z = -flap;
    }
  }

  update(dt, time, camera) {
    this.sky.update(dt, time, camera);
    this.water.update(time);
    this.foam.update(time);
    this.city.update(dt, this.night, time);
    this.updateVehicles(dt, time);
    this.updateGates(time);
    this.updateCrates(time);
    this.updateBuoys(time, dt);
    this.updateBirds(dt, time);
    for (const s of this.schools) s.update(dt, time, this.fishGroup.visible);

    // lamp / city glow flicker
    const flicker = 0.94 + Math.sin(time * 2.3) * 0.04;
    for (let i = 0; i < this.glows.length; i += 1) {
      const g = this.glows[i];
      g.sprite.material.opacity = g.base * (0.28 + this.night * 1.1) * flicker;
    }

    // berth panels breathe
    for (const b of Object.values(this.berths)) {
      const pulse = 0.09 + Math.sin(time * 1.6) * 0.035;
      b.mat.opacity = pulse;
      b.ring.rotation.z = time * 0.2;
    }
    for (const m of this.marketMarkers) {
      m.ring.rotation.z = time * 0.08;
      m.inner.rotation.z = -time * 0.13;
      m.label.position.y = 12 + Math.sin(time * 1.2) * 0.5;
    }
    for (const be of this.lighthouseBeams) {
      be.beam.rotation.y += dt * 0.55;
      be.beam.rotation.y = be.beam.rotation.y % (Math.PI * 2);
    }
  }

  getRadarData() {
    return {
      traffic: this.traffic.map((t) => ({ x: t.boat.x, z: t.boat.z, key: t.spec.key })),
      markets: Object.values(WORLD.markets),
      fish: this.schools.map((s) => ({ x: s.x, z: s.z, rarity: s.species.rarity, name: s.species.name })),
      gates: this.gates.map((g) => ({ x: g.x, z: g.z, index: g.index })),
    };
  }

  setPlayerBoat(boat) {
    this.player = boat;
  }

  dispose() {
    if (this.envRT) this.envRT.dispose();
  }

}
