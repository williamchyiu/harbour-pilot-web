import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { VESSELS } from "./config.js";
import { assetDisplayName } from "./display-names.js";

export const POLY_IDS = [
  // coast & boardwalk
  "boardwalk-deck-run-c1f678", "boardwalk-railing-run-4851f1", "promenade-paving-tile-5656ce",
  "promenade-shelter-788f46", "seafront-lamp-post-28bada", "back-to-back-promenade-8c153b",
  "pier-head-platform-63662b", "sea-wall-run-91e459", "rock-armour-revetment-aea1ca",
  "mooring-bollard-2d4bc9", "lifebuoy-on-a-post-57421b", "boat-shed-74c94f",
  "beach-cafe-kiosk-9e8f6d", "promenade-bandstand-1a71b5", "seafront-wayfinding-post-67fc84",
  "tide-post-11a866", "net-pile-0bd489", "lobster-pot-stack-d870f0",
  "fisherman-in-waders-6dc25e", "slipway-ramp-1e595f", "rowing-dinghy-022673",
  // city
  "office-tower-8d148a", "cast-iron-loft-d05908", "brick-tenement-5257e9",
  "brownstone-row-house-e58392", "corner-shop-db18e2", "street-lamp-136745",
  "park-bench-dc8b62", "globe-lamp-346cb6", "bus-shelter-f786b4", "street-tree-0d33f3",
  "plaza-tile-23b48e", "sidewalk-tile-4dfa7b", "yellow-cab-8df4a0", "city-bus-49fd97",
  "delivery-truck-a9537e", "hot-dog-cart-115192", "newsstand-6dfd65", "traffic-light-b217a2",
  "fire-hydrant-b68b17", "rooftop-water-tower-b38362", "movie-theater-8c710a",
  // port
  "dock-cargo-crane-ccd97f", "yard-crane-316e4a", "dock-warehouse-bf0967",
  "brick-depot-warehouse-3dd642", "modular-freight-container-412fd5", "cargo-container-fd73bc",
  "dock-cargo-barge-69dc4b", "cargo-freighter-d89fdc", "old-lighthouse-48ca6c",
  "nav-beacon-1211c9", "dive-marker-buoy-21beb7", "loading-gantry-34460f",
  "cargo-loader-a3da44", "flatbed-delivery-lorry-571458", "container-snack-kiosk-7036e5",
  "market-stall-94937d", "mercado-stall-6e6ba3", "wooden-crate-e46521", "barrel-8d63c4",
  "freight-crate-and-sack-f49cbb", "drying-net-rack-93ec3b",
  // construction
  "tower-crane-mast-1784a3", "tower-crane-top-d8d9c9", "mobile-crane-671d3f",
  "site-cabin-e9ee10", "steel-frame-bay-91d3b6", "site-lighting-tower-674c45",
  "concrete-core-section-39af7c", "scaffold-bay-4e051b",
  // nature
  "broadleaf-oak-997c22", "tall-pine-tree-ab4108", "round-bush-cd2ac0",
  "large-boulder-a29b99", "medium-rock-e08405", "grass-tuft-a40a08", "fern-plant-1559b8",
  "maple-tree-65fa12", "birch-tree-181b33",
];

const BOAT_KEYS = Object.keys(VESSELS);

function prepareScene(scene, { shadows = true, isBoat = false } = {}) {
  scene.traverse((obj) => {
    if (!obj.isMesh) return;
    if (shadows) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!mat) continue;
      if (mat.map) mat.map.anisotropy = isBoat ? 8 : 4;
      if (mat.emissiveMap) mat.emissiveMap.anisotropy = 4;
      // Boats get crisp maritime reflections; shore/city props stay more matte so they don't look plastic.
      mat.envMapIntensity = isBoat ? 1.15 : 0.62;
      if (typeof mat.roughness === "number") {
        if (isBoat) mat.roughness = Math.max(0.26, mat.roughness);
        else mat.roughness = Math.max(0.54, mat.roughness);
      }
      if (mat.transparent && mat.opacity >= 1) mat.transparent = false;
    }
    obj.frustumCulled = true;
  });
  return scene;
}

export class AssetLibrary {
  constructor() {
    this.loader = new GLTFLoader();
    this.poly = new Map();
    this.boats = new Map();
    this.errors = [];
    this.manifest = new Map();
    this._inflight = new Map();
  }

  has(id) {
    return this.poly.has(id);
  }

  get(id) {
    return this.poly.get(id) || null;
  }

  boat(key) {
    return this.boats.get(key) || null;
  }

  async _loadWithRetry(url) {
    let lastError;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const target = attempt === 0 ? url : `${url}${url.includes("?") ? "&" : "?"}retry=${attempt}`;
        return await this.loader.loadAsync(target);
      } catch (error) {
        lastError = error;
        await new Promise((resolve) => setTimeout(resolve, 350 * (attempt + 1)));
      }
    }
    throw lastError;
  }

  async loadBoat(key) {
    if (this.boats.has(key)) return this.boats.get(key);
    const spec = VESSELS[key];
    if (!spec) return null;
    const inflightKey = `boat:${key}`;
    if (this._inflight.has(inflightKey)) return this._inflight.get(inflightKey);
    const url = `./assets/models/boats/${spec.file}.glb`;
    const p = this._loadWithRetry(url).then((gltf) => {
      gltf.scene.name = inflightKey;
      prepareScene(gltf.scene, { shadows: true, isBoat: true });
      this.boats.set(key, gltf.scene);
      return gltf.scene;
    }).catch((error) => {
      this.errors.push({ type: "boat", key, url, error: String(error?.message || error) });
      console.warn("Asset failed", url, error);
      return null;
    }).finally(() => {
      this._inflight.delete(inflightKey);
    });
    this._inflight.set(inflightKey, p);
    return p;
  }

  async loadPoly(id) {
    if (this.poly.has(id)) return this.poly.get(id);
    const inflightKey = `poly:${id}`;
    if (this._inflight.has(inflightKey)) return this._inflight.get(inflightKey);
    const url = `./assets/models/polyfork/${id}.glb`;
    const p = this._loadWithRetry(url).then((gltf) => {
      gltf.scene.name = inflightKey;
      prepareScene(gltf.scene, { shadows: true, isBoat: false });
      this.poly.set(id, gltf.scene);
      this.manifest.set(id, { type: "poly", key: id, label: assetDisplayName(id), url });
      return gltf.scene;
    }).catch((error) => {
      this.errors.push({ type: "poly", key: id, url, error: String(error?.message || error) });
      console.warn("Asset failed", url, error);
      return null;
    }).finally(() => {
      this._inflight.delete(inflightKey);
    });
    this._inflight.set(inflightKey, p);
    return p;
  }

  // Phase 1: fast boot — load only the initial hero vessel so the 3D menu appears in 1-2s.
  async loadEssential(heroKey = "sunreef", onProgress = () => {}) {
    const key = VESSELS[heroKey] ? heroKey : "sunreef";
    onProgress(0.2, `碼頭船塢 · ${assetDisplayName(key)}`);
    const scene = await this.loadBoat(key);
    onProgress(1, `碼頭船塢 · ${assetDisplayName(key)}`);
    if (!scene && this.boats.size === 0) {
      throw new Error("船模載入失敗；請確認以「開始遊戲.bat」、「開始遊戲.sh」或 python3 server.py 經本機伺服器開啟。");
    }
    return this;
  }

  // Phase 2: stream remaining boats and Polyfork shore props in the background without blocking play.
  async loadBackground({ onBoatLoaded = () => {}, onPolyLoaded = () => {}, onProgress = () => {} } = {}) {
    const boatJobs = BOAT_KEYS.filter((k) => !this.boats.has(k)).map((key) => ({ type: "boat", key }));
    const polyJobs = POLY_IDS.filter((id) => !this.poly.has(id)).map((key) => ({ type: "poly", key }));
    const jobs = [...boatJobs, ...polyJobs];
    let done = 0;
    const total = jobs.length || 1;

    let cursor = 0;
    const runners = Array.from({ length: 3 }, async () => {
      while (cursor < jobs.length) {
        const job = jobs[cursor];
        cursor += 1;
        if (job.type === "boat") {
          const s = await this.loadBoat(job.key);
          if (s) onBoatLoaded(job.key);
        } else {
          const s = await this.loadPoly(job.key);
          if (s) onPolyLoaded(job.key);
        }
        done += 1;
        onProgress(done / total, job);
      }
    });
    await Promise.all(runners);
    return this;
  }

  async loadAll(onProgress = () => {}) {
    await this.loadEssential("sunreef", (f, l) => onProgress(f * 0.1, l));
    await this.loadBackground({
      onProgress: (f, job) => {
        const group = job.type === "boat" ? "碼頭船塢" : "維港岸線";
        onProgress(0.1 + f * 0.9, `${group} · ${assetDisplayName(job.key)}`);
      },
    });
    return this;
  }
}

// Builds one InstancedMesh per primitive of a scene template.
// `placements` = [{ x, y, z, ry = 0, s = 1, color? }, ...]
export function buildInstances(template, placements, {
  castShadow = true,
  receiveShadow = true,
  name = "instances",
} = {}) {
  template.updateMatrixWorld(true);
  const sceneInv = new THREE.Matrix4().copy(template.matrixWorld).invert();
  const meshes = [];
  template.traverse((obj) => {
    if (!obj.isMesh) return;
    const relative = new THREE.Matrix4().multiplyMatrices(sceneInv, obj.matrixWorld);
    const material = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    meshes.push({ geometry: obj.geometry, material, relative });
  });

  const group = new THREE.Group();
  group.name = name;
  const dummy = new THREE.Object3D();
  for (const { geometry, material, relative } of meshes) {
    const inst = new THREE.InstancedMesh(geometry, material, placements.length);
    inst.castShadow = castShadow;
    inst.receiveShadow = receiveShadow;
    inst.frustumCulled = false;
    inst.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    placements.forEach((p, i) => {
      dummy.position.set(p.x, p.y ?? 0, p.z);
      dummy.rotation.set(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0);
      const s = p.s ?? 1;
      dummy.scale.set(p.sx ?? s, p.sy ?? s, p.sz ?? s);
      dummy.updateMatrix();
      const m = new THREE.Matrix4().multiplyMatrices(dummy.matrix, relative);
      inst.setMatrixAt(i, m);
      if (p.color) inst.setColorAt(i, new THREE.Color(p.color));
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    group.add(inst);
  }
  return group;
}
