// Capture console and runtime failures so automated checks can see them.
window.__harborErrors = [];
const __origError = console.error.bind(console);
const __origWarn = console.warn.bind(console);
console.error = (...args) => {
  try { window.__harborErrors.push(args.map((a) => (a && a.stack) ? a.stack : String(a)).join(" ")); } catch { /* noop */ }
  __origError(...args);
};
console.warn = (...args) => {
  try { window.__harborErrors.push("WARN " + args.map((a) => String(a)).join(" ")); } catch { /* noop */ }
  __origWarn(...args);
};
window.addEventListener("error", (event) => {
  window.__harborErrors.push("ERROR " + (event.error?.stack || event.message || "unknown"));
});
window.addEventListener("unhandledrejection", (event) => {
  window.__harborErrors.push("REJECTION " + (event.reason?.stack || String(event.reason)));
});

import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { TIME_PRESETS, VESSELS, BOAT_ORDER, RACE_ROSTER, STORAGE_PREFIX, LEGACY_STORAGE_PREFIX } from "./config.js";
import { AssetLibrary } from "./assets.js";
import { World } from "./world.js";
import { Boat } from "./boats.js";
import { Hud } from "./hud.js";
import { Input } from "./input.js";
import { audio } from "./audio.js";
import { HarborMode } from "./modes/harbor.js";
import { RaceMode } from "./modes/race.js";
import { FishingMode } from "./modes/fishing.js";
import { FreeMode } from "./modes/free.js";
import { TutorialMode } from "./tutorial.js";
import { LOADING_TIPS, tutorialCoach } from "./ui-copy.js";

const params = new URLSearchParams(window.location.search);
const canvas = document.getElementById("scene");
const hud = new Hud();
const input = new Input();
const isCoarse = window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 800;

// Saves are namespaced per edition; an older Harbour Pilot 2 save is only ever read, never overwritten.
function readStored(key) {
  const own = localStorage.getItem(STORAGE_PREFIX + key);
  return own !== null ? own : localStorage.getItem(LEGACY_STORAGE_PREFIX + key);
}

function readNumber(key, fallback) {
  try {
    const raw = readStored(key);
    if (raw === null) return fallback;
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
  } catch { return fallback; }
}

function readJSON(key, fallback) {
  try {
    const raw = readStored(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch { return fallback; }
}

// Clamps HDR colour before bloom: a single NaN/Inf pixel (e.g. a specular spike in a
// half-float target) would otherwise be smeared over the whole frame as a black or white flash.
const SanitizeShader = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    varying vec2 vUv;
    // Exponent bits all set = Inf or NaN. Bit tests survive compilers that assume
    // IEEE-unsafe maths and would fold isnan()/isinf() away (ANGLE on D3D does).
    bool bad(float v) { return (floatBitsToUint(v) & 0x7f800000u) == 0x7f800000u; }
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      if (bad(c.r) || bad(c.g) || bad(c.b)) c = vec4(0.0, 0.0, 0.0, 1.0);
      gl_FragColor = vec4(clamp(c.rgb, 0.0, 48.0), 1.0);
    }`,
};

class Game {
  constructor() {
    this.canvas = canvas;
    this.hud = hud;
    this.input = input;
    this.audio = audio;
    this.coins = readNumber("coins", 0);
    const upgrades = readJSON("upgrades", {});
    this.upgrades = { holdTier2: upgrades?.holdTier2 === true, sonar: upgrades?.sonar === true };
    this.bestRace = readJSON("best-race", null);
    this.selectedVessel = VESSELS[params.get("vessel")] ? params.get("vessel") : "sunreef";
    let storedTime = null;
    try { storedTime = localStorage.getItem(`${STORAGE_PREFIX}time`); } catch { /* private mode */ }
    this.timePreset = TIME_PRESETS[params.get("time")] ? params.get("time")
      : TIME_PRESETS[storedTime] ? storedTime : "sunset";
    this.time = 0;
    this.contextLost = false;
    this.quality = params.get("quality") || (isCoarse ? "medium" : "high");
    this.fixedQuality = params.has("quality");
    this.renderScale = 1;
    this.mode = null;
    this.playerBoat = null;
    this.hero = null;
    this.world = null;
    this.running = false;
    this.paused = false;
    this.cameraMode = "menu";
    this.currentModeId = null;
    this.ready = false;
    this.menuPhase = 0;
    this.menuOrbitAngle = 0.45;
    this.menuDragging = false;
    this.menuDragX = 0;
    this.menuDragUntil = 0;
    this.lookTarget = new THREE.Vector3(0, 5, -22);
    this._projVec = new THREE.Vector3();
    this.debug = params.get("debug") === "1";
    this.lastDebug = 0;
    this._fps = 60;

    this.hud.setCoins(this.coins);
    this.hud.setMuted(audio.muted);
    this.hud.setSelectedVessel(this.selectedVessel);
    this.hud.setTimeLabel(TIME_PRESETS[this.timePreset]);

    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        powerPreference: "high-performance",
        preserveDrawingBuffer: false,
        alpha: false,
        stencil: false,
      });
    } catch (error) {
      hud.showError(`WebGL 無法啟動：${error.message}`);
      throw error;
    }
    const r = this.renderer;
    r.setPixelRatio(this.pixelRatio());
    r.setSize(window.innerWidth, window.innerHeight);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = TIME_PRESETS[this.timePreset].exposure;
    r.shadowMap.enabled = this.quality !== "low";
    r.shadowMap.type = THREE.PCFShadowMap;
    // Shadows are refreshed once per frame by the loop, not again for the water reflection pass.
    r.shadowMap.autoUpdate = false;
    r.setClearColor(0x040c14, 1);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 1.2, 6200);
    this.camera.layers.enable(1);
    this.camera.position.set(0, 18, 40);

    const size = r.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, {
      type: THREE.HalfFloatType,
      samples: this.quality === "high" ? 4 : this.quality === "medium" ? 2 : 0,
    });
    this.composer = new EffectComposer(r, rt);
    this.composer.setPixelRatio(1);
    this.composer.setSize(size.x, size.y);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.sanitizePass = new ShaderPass(SanitizeShader);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.55, 0.62, 0.78);
    this.outputPass = new OutputPass();
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.sanitizePass);
    this.composer.addPass(this.bloom);
    this.composer.addPass(this.outputPass);

    this.bindEvents();
    this.setBloomForTime(this.timePreset);
  }

  pixelRatio() {
    const dpr = window.devicePixelRatio || 1;
    const scale = this.renderScale ?? 1;
    if (this.quality === "high") return Math.min(dpr, 1.5) * scale;
    if (this.quality === "medium") return Math.min(dpr, 1.15) * scale;
    return scale;
  }

  // Weak GPUs: if the frame rate stays low, render fewer pixels. Only ever steps
  // down (at most twice) so the canvas never oscillates between sizes.
  adaptResolution(dt, now) {
    if (this.fixedQuality || document.hidden || dt <= 0) return;
    const p = this.perf || (this.perf = { since: now, frames: 0, time: 0 });
    if (now - p.since < 6000) {
      p.frames = 0;
      p.time = 0;
      return;
    }
    p.frames += 1;
    p.time += dt;
    if (p.time < 4) return;
    const fps = p.frames / p.time;
    p.frames = 0;
    p.time = 0;
    if (fps >= 32 || (this.renderScale ?? 1) <= 0.72) return;
    this.renderScale = Math.max(0.7, (this.renderScale ?? 1) - 0.15);
    p.since = now;
    this.resize();
  }

  setBloomForTime(id) {
    if (!this.bloom) return;
    const values = {
      day: [0.22, 0.5, 0.9],
      sunset: [0.52, 0.62, 0.78],
      night: [0.42, 0.55, 0.84],
    };
    const [strength, radius, threshold] = values[id] || values.sunset;
    this.bloom.strength = this.quality === "low" ? strength * 0.7 : strength;
    this.bloom.radius = radius;
    this.bloom.threshold = threshold;
  }

  bindEvents() {
    this.hud.onMode = (mode) => this.onModeSelected(mode);
    this.hud.onVessel = (key) => this.selectVessel(key);
    this.hud.onTime = (id) => this.setTime(id);
    this.hud.onMute = () => {
      this.audio.ensure();
      this.audio.toggleMuted();
      this.hud.setMuted(this.audio.muted);
    };
    this.hud.onHelp = () => this.showHelp();
    this.hud.onPause = () => this.pauseMenu();

    document.addEventListener("pointerdown", () => this.audio.ensure(), { once: true });
    // 360-degree interactive orbit drag around the hero boat on the main menu
    const isInteractiveUi = (el) => !!el?.closest?.("button, a, input, .dock, .voyages, .topbar, .modal, .openmap");
    window.addEventListener("pointerdown", (event) => {
      if (this.running || !this.ready || this.hud.isModalOpen() || isInteractiveUi(event.target)) return;
      this.menuDragging = true;
      this.menuDragX = event.clientX;
      document.body.classList.add("is-orbiting");
    });
    window.addEventListener("pointermove", (event) => {
      if (!this.menuDragging || this.running) return;
      const dx = event.clientX - this.menuDragX;
      this.menuDragX = event.clientX;
      this.menuOrbitAngle -= dx * 0.0085;
      this.menuDragUntil = performance.now() + 2600;
    });
    const endOrbit = () => {
      if (!this.menuDragging) return;
      this.menuDragging = false;
      document.body.classList.remove("is-orbiting");
    };
    window.addEventListener("pointerup", endOrbit);
    window.addEventListener("pointercancel", endOrbit);
    window.addEventListener("resize", () => this.resize());
    window.addEventListener("keydown", (event) => {
      if (this.running || this.hud.isModalOpen()) return;
      const map = { Digit1: "harbor", Digit2: "race", Digit3: "fishing", Digit4: "free" };
      if (map[event.code]) {
        event.preventDefault();
        this.startMode(map[event.code]);
      }
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        this.audio.setEngine(0, false);
      }
    });
    // If the GPU driver resets, stop rendering instead of flashing garbage frames,
    // and reload once the context is back (progress lives in localStorage).
    this.canvas.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      this.contextLost = true;
      this.hud.toast("顯示卡暫時重置，正在恢復畫面…", "bad");
    });
    this.canvas.addEventListener("webglcontextrestored", () => {
      this.save();
      window.location.reload();
    });
  }

  async boot() {
    this.hud.startBootTips(LOADING_TIPS);
    this.hud.bootProgress(0.08, "正在接通維港船塢…");
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const assets = new AssetLibrary();
    try {
      await assets.loadEssential(this.selectedVessel, (fraction, label) => {
        this.hud.bootProgress(0.12 + fraction * 0.42, label);
      });
    } catch (error) {
      this.hud.showError(`素材載入失敗：${error.message}\n請以「開始遊戲.bat」（Windows）、「開始遊戲.sh」（Linux）或 python3 server.py 啟動本機伺服器。`);
      return;
    }
    this.assets = assets;
    this.hud.bootProgress(0.62, "正在建置 3D 維多利亞港與海面…");
    await new Promise((resolve) => requestAnimationFrame(resolve));

    try {
      this.world = new World(this.scene, this.renderer, assets, this.quality);
    } catch (error) {
      console.error(error);
      this.hud.showError(`3D 場景建置失敗：${error.message}`);
      return;
    }
    this.world.setTime(this.timePreset);
    this.hud.setRadarObstacles(this.world.colliders);
    {
      const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
      this.world.water.onResize(size.x, size.y);
    }
    this.renderer.toneMappingExposure = TIME_PRESETS[this.timePreset].exposure;
    this.setBloomForTime(this.timePreset);
    this.hud.setTimeLabel(TIME_PRESETS[this.timePreset]);
    this.hud.setCoins(this.coins);

    const first = this.resolveVessel(this.selectedVessel);
    this.selectedVessel = first;
    this.hud.setSelectedVessel(first);
    this.hud.bootProgress(0.84, "正在停泊主角船隻與燈光…");
    this.spawnHero(first);
    this.placeMenuCamera(true);

    this.hud.bootProgress(0.94, "正在預繪維港海面…");
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    try { this.renderer.compile(this.scene, this.camera); } catch (error) { console.warn(error); }
    this.lastFrame = performance.now();
    for (let i = 0; i < 2; i += 1) {
      this.world.update(0.016, this.time, this.camera);
      this.composer.render();
    }

    this.hud.bootProgress(1, "準備出航。");
    this.hud.showMenu();
    this.ready = true;
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
    window.setTimeout(() => this.hud.bootDone(), 160);

    // Phase 2: stream remaining 11 vessels and 80 Polyfork shore props silently in the background.
    this.hud.setBackgroundLoad(0.01);
    assets.loadBackground({
      onBoatLoaded: () => {
        this.world?.hydrateTraffic();
      },
      onPolyLoaded: (id) => {
        this.world?.hydratePolyAsset(id);
      },
      onProgress: (fraction) => {
        this.hud.setBackgroundLoad(fraction);
      },
    }).then(() => {
      this.world?.hydrateTraffic();
      this.hud.setBackgroundLoad(1);
      if (assets.errors.length) console.warn("Missing assets", assets.errors);
    });

    window.__harborGame = this;
    window.__harbor = {
      game: this, scene: this.scene, camera: this.camera, renderer: this.renderer,
      world: this.world, composer: this.composer, assets,
    };
    window.__harborReady = true;

    if (this.debug) this.createDebugPanel();
    const autoMode = params.get("mode");
    if (["harbor", "race", "fishing", "free", "tutorial"].includes(autoMode)) {
      window.setTimeout(() => this.startMode(autoMode), 900);
    }
  }

  resolveVessel(key) {
    if (this.assets?.boat(key)) return key;
    for (const k of [...BOAT_ORDER, ...Object.keys(VESSELS)]) {
      if (this.assets?.boat(k)) return k;
    }
    return key;
  }

  spawnHero(key) {
    if (this.hero) {
      this.hero.dispose();
      this.hero = null;
    }
    const resolved = this.resolveVessel(key);
    try {
      this.hero = new Boat(this.assets, resolved, {
        x: 0,
        z: -22,
        yaw: Math.PI * 0.52,
        lights: true,
      });
      this.hero.attach(this.scene);
      this.hero.setNight(this.world?.night || 0.35);
      this.hero.setVisible(true);
      this.world?.setHeroBoat(this.hero);
    } catch (error) {
      console.error("Hero boat", error);
    }
  }

  onModeSelected(modeId) {
    this.audio.ensure();
    this.audio.click();
    if (this.running) return;
    this.tutorialArmed = false;
    this.hud.setTutorialDock(false);
    this.hud.clearCoach();
    this.startMode(modeId);
  }

  async startMode(modeId) {
    if (!this.ready) return;
    if (!["harbor", "race", "fishing", "free", "tutorial"].includes(modeId)) return;
    if (modeId !== "tutorial") {
      this.tutorialArmed = false;
      this.hud.setTutorialDock(false);
      this.hud.clearCoach();
    }
    this.hud.closeOpenMap();
    this.hud.closeModal();

    let vessel = this.selectedVessel;
    if (modeId === "fishing" || modeId === "tutorial") vessel = "trawler";
    else if (modeId === "race" && !VESSELS[vessel]?.race) {
      vessel = "sunreef";
      this.hud.toast("此船不適合 Harbour GP，已改用 Sunreef 70。", "info");
    }

    // Ensure the required vessel(s) are loaded even if background streaming is still in progress.
    if (!this.assets.boat(vessel)) {
      this.hud.toast(`正在載入 ${VESSELS[vessel]?.short || vessel}…`, "info");
      await this.assets.loadBoat(vessel);
    }
    if (modeId === "race") {
      const missing = RACE_ROSTER.filter((k) => !this.assets.boat(k));
      if (missing.length) {
        this.hud.toast("正在準備 Harbour GP 參賽船隻…", "info");
        await Promise.all(missing.map((k) => this.assets.loadBoat(k)));
      }
    }

    if (this.mode) {
      this.mode.dispose();
      this.mode = null;
    }
    if (this.playerBoat) {
      this.playerBoat.dispose();
      this.playerBoat = null;
    }
    if (this.hero) {
      this.hero.dispose();
      this.hero = null;
    }
    this.paused = false;
    this.hud.setFog(false);
    this.hud.setCountdown(null);
    this.hud.setCue(null);
    this.input.clear();

    vessel = this.resolveVessel(vessel);

    this.currentModeId = modeId;
    this.world.setPlayerBoat(null);
    try {
      this.playerBoat = new Boat(this.assets, vessel, { isPlayer: true, x: 0, z: 0, yaw: 0 });
      this.playerBoat.attach(this.scene);
      this.playerBoat.setNight(this.world.night);
      this.world.setPlayerBoat(this.playerBoat);
    } catch (error) {
      console.error(error);
      this.hud.showError(`無法建立 ${vessel} 船模：${error.message}`);
      return;
    }
    this.running = true;
    this.cameraMode = "chase";
    this.hud.showHud(modeId);
    this.hud.setCoins(this.coins);
    this.hud.setMuted(this.audio.muted);
    this.hud.setTimeLabel(TIME_PRESETS[this.timePreset]);
    this.world.setTrafficPaused(false);
    this.world.setTrafficVisible(modeId !== "race");
    this.renderer.toneMappingExposure = TIME_PRESETS[this.timePreset].exposure;

    if (modeId === "harbor") this.mode = new HarborMode(this);
    else if (modeId === "race") this.mode = new RaceMode(this);
    else if (modeId === "fishing") this.mode = new FishingMode(this);
    else if (modeId === "tutorial") this.mode = new TutorialMode(this);
    else this.mode = new FreeMode(this);

    this.mode.start();
    this.snapChaseCamera();
    this.audio.ensure();
    this.audio.setEngine(0, true);
  }

  restartMode() {
    if (!this.currentModeId) return;
    this.startMode(this.currentModeId);
  }

  toMenu() {
    if (this.mode) {
      this.mode.dispose();
      this.mode = null;
    }
    if (this.playerBoat) {
      this.playerBoat.dispose();
      this.playerBoat = null;
    }
    this.running = false;
    this.paused = false;
    this.currentModeId = null;
    this.cameraMode = "menu";
    this.world?.setMode("menu");
    this.world?.setTrafficPaused(false);
    this.world?.setTrafficVisible(true);
    this.tutorialArmed = false;
    this.hud.setTutorialDock(false);
    this.hud.clearCoach();
    this.hud.closeOpenMap();
    this.hud.closeModal();
    this.hud.showMenu();
    this.hud.setCoins(this.coins);
    this.hud.setMuted(this.audio.muted);
    this.hud.setCountdown(null);
    this.hud.setFog(false);
    this.hud.setCue(null);
    this.audio.setEngine(0, false);
    this.input.clear();
    this.spawnHero(this.selectedVessel);
    this.snapMenuCamera();
  }

  pauseMenu() {
    if (!this.running || this.hud.isModalOpen()) return;
    this.paused = true;
    this.world.setTrafficPaused(true);
    this.audio.setEngine(0, false);
    const body = `
      <p>海面已暫停。${this.currentModeId === "race" ? "比賽計時亦已停止。" : "維港的船隻會在原地等待。"}</p>
      <div class="help-grid">
        <div><span>前進 / 後退</span><kbd>W</kbd><kbd>S</kbd></div>
        <div><span>左 / 右轉</span><kbd>A</kbd><kbd>D</kbd></div>
        <div><span>道具 / 拖網</span><kbd>E</kbd><kbd>F</kbd></div>
        <div><span>汽笛 / 視角</span><kbd>H</kbd><kbd>C</kbd></div>
        <div><span>燈光 / 靜音</span><kbd>T</kbd><kbd>M</kbd></div>
        <div><span>返回主選單</span><kbd>Esc</kbd></div>
      </div>
    `;
    this.hud.showModal({
      kicker: "PAUSED · VOYAGE ON HOLD",
      title: "暫時停航",
      body,
      actions: [
        { label: "繼續航行", value: "resume", primary: true, cancel: true },
        { label: "回到主選單", value: "menu" },
      ],
      onAction: (value) => {
        if (value === "resume") {
          this.paused = false;
          this.world.setTrafficPaused(this.currentModeId === "race");
          this.audio.setEngine(0, true);
        } else {
          this.toMenu();
        }
      },
    });
  }

  showHelp() {
    const wasRunning = this.running;
    if (wasRunning && !this.hud.isModalOpen()) {
      this.paused = true;
      this.world.setTrafficPaused(true);
      this.audio.setEngine(0, false);
    }
    const body = `
      <p>在維多利亞港選一艘船出航。領航、比賽、商業捕魚、教學與自由巡航共用同一片海。</p>
      <div class="help-grid">
        <div><span>油門</span><kbd>W</kbd><kbd>S</kbd></div>
        <div><span>轉向</span><kbd>A</kbd><kbd>D</kbd></div>
        <div><span>使用道具（GP）</span><kbd>E</kbd></div>
        <div><span>放下 / 收起拖網</span><kbd>F</kbd></div>
        <div><span>汽笛</span><kbd>H</kbd></div>
        <div><span>切換視角</span><kbd>C</kbd></div>
        <div><span>日間 / 黃昏 / 夜晚（或右上角選擇）</span><kbd>T</kbd></div>
        <div><span>暫停 / 返回</span><kbd>Esc</kbd></div>
      </div>
      <p><strong>教學航程</strong>：先選船，再航行、捕魚、按小地圖前往魚市場，減速賣魚。<strong>VTS 領航</strong>：由 PIER A 出發，沿航道前往 PIER B 的綠色泊位，泊位內降到 2 節以下並對準碼頭軸線。<strong>Harbour GP</strong>：3 圈、8 個閘門，問號箱提供加速或濃霧。<strong>商業捕魚</strong>：拖網穿過魚群，再把漁獲賣到筲箕灣、香港仔或大澳。</p>
      <p style="color:var(--faint);font-size:10px">© 2026 港灣領航</p>
    `;
    this.hud.showModal({
      kicker: "CAPTAIN'S MANUAL",
      title: "操作與航程",
      body,
      actions: [{ label: wasRunning ? "繼續航行" : "關閉", value: "close", primary: true, cancel: true }],
      onAction: () => {
        if (wasRunning) {
          this.paused = false;
          this.world.setTrafficPaused(this.currentModeId === "race");
          this.audio.setEngine(0, true);
        }
      },
    });
  }

  cycleTime() {
    const order = ["day", "sunset", "night"];
    const i = order.indexOf(this.timePreset);
    this.setTime(order[(i + 1) % order.length]);
  }

  setTime(id) {
    if (!TIME_PRESETS[id]) return;
    this.audio.ensure();
    this.audio.click();
    if (id === this.timePreset && this.world?.timeId === id) return;
    this.timePreset = id;
    try { localStorage.setItem(`${STORAGE_PREFIX}time`, id); } catch { /* private mode */ }
    if (!this.world) {
      this.hud.setTimeLabel(TIME_PRESETS[id]);
      return;
    }
    this.applyTime();
  }

  applyTime() {
    const preset = TIME_PRESETS[this.timePreset];
    this.world.setTime(this.timePreset);
    this.renderer.toneMappingExposure = preset.exposure;
    this.setBloomForTime(this.timePreset);
    this.hud.setTimeLabel(preset);
    this.playerBoat?.setNight(preset.night);
    this.hero?.setNight(preset.night);
    this.mode?.bots?.forEach((b) => b.boat.setNight(preset.night));
    this.hud.toast(`時段：${preset.label} · ${preset.clock}`, "info");
  }

  async selectVessel(key) {
    if (this.running) {
      this.hud.toast("航行中不能換船。回到主選單再選。", "info");
      this.hud.setSelectedVessel(this.selectedVessel);
      return;
    }
    this.selectedVessel = key;
    this.hud.setSelectedVessel(key);
    this.audio.ensure();
    this.audio.click();
    if (!this.assets?.boat(key)) {
      this.hud.toast(`正在載入 ${VESSELS[key]?.short || key}…`, "info");
      await this.assets?.loadBoat(key);
      if (this.running || this.selectedVessel !== key) return;
    }
    this.spawnHero(key);
  }

  cycleCamera() {
    if (!this.running) return;
    const order = ["chase", "high", "cinematic"];
    this.cameraMode = order[(order.indexOf(this.cameraMode) + 1) % order.length];
    const labels = { chase: "追蹤視角", high: "高處視角", cinematic: "電影環繞" };
    this.hud.toast(`視角：${labels[this.cameraMode]}`, "info");
    this.audio.click();
  }

  addCoins(amount, silent = false) {
    const value = Math.max(0, Math.round(amount));
    if (!value) return;
    this.coins += value;
    this.save();
    this.hud.setCoins(this.coins);
    if (!silent) this.hud.toast(`+${value} coins`, "good");
  }

  save() {
    try {
      localStorage.setItem(`${STORAGE_PREFIX}coins`, String(this.coins));
      localStorage.setItem(`${STORAGE_PREFIX}upgrades`, JSON.stringify(this.upgrades));
      if (this.bestRace) localStorage.setItem(`${STORAGE_PREFIX}best-race`, JSON.stringify(this.bestRace));
    } catch { /* private mode */ }
  }

  recordRace(place, time) {
    if (!this.bestRace || time < this.bestRace.time) {
      this.bestRace = { place, time };
      this.save();
      this.hud.toast(`最佳完賽時間：${time.toFixed(1)} 秒`, "good");
    }
  }

  snapMenuCamera() {
    this.menuPhase = 0;
    this.placeMenuCamera(true);
  }

  placeMenuCamera(snap = false) {
    const spec = VESSELS[this.selectedVessel] || VESSELS.sunreef;
    const dist = 30 + spec.length * 1.1;
    const angle = this.menuOrbitAngle;
    const target = new THREE.Vector3(
      Math.sin(angle) * dist,
      9.5 + spec.length * 0.12,
      -22 + Math.cos(angle) * dist,
    );
    if (snap) this.camera.position.copy(target);
    else this.camera.position.lerp(target, this.menuDragging ? 0.22 : 0.08);
    this.lookTarget.set(0, 4.6, -22);
    this.camera.lookAt(this.lookTarget);
    this.camera.fov += (50 - this.camera.fov) * 0.08;
    this.camera.updateProjectionMatrix();
  }

  snapChaseCamera() {
    if (!this.playerBoat) return;
    const boat = this.playerBoat;
    if (boat.lastWrapDeltaX) {
      this.camera.position.x += boat.lastWrapDeltaX;
      boat.lastWrapDeltaX = 0;
    }
    const spec = boat.spec;
    const forward = boat.forward;
    const right = boat.right;
    const dist = Math.min(84, Math.max(38, spec.length * 1.35 + 16));
    this.camera.position.set(
      boat.x - forward.x * dist + right.x * 4,
      10 + spec.length * 0.2,
      boat.z - forward.z * dist + right.z * 4,
    );
    this.camera.lookAt(boat.x + forward.x * (spec.length * 0.45), 4.2, boat.z + forward.z * (spec.length * 0.45));
    this.camera.fov = 50;
    this.camera.updateProjectionMatrix();
  }

  updateCamera(dt, time) {
    if (!this.running || !this.playerBoat) {
      if (!this.menuDragging && performance.now() > this.menuDragUntil) {
        this.menuOrbitAngle += dt * 0.14;
      }
      this.placeMenuCamera(false);
      return;
    }
    const boat = this.playerBoat;
    if (boat.lastWrapDeltaX) {
      this.camera.position.x += boat.lastWrapDeltaX;
      boat.lastWrapDeltaX = 0;
    }
    const spec = boat.spec;
    const ratio = Math.min(1.25, boat.speedRatio);
    if (this.cameraMode === "cinematic") {
      const radius = Math.max(44, spec.length * 2.4 + 20);
      const angle = time * 0.16;
      const target = new THREE.Vector3(
        boat.x + Math.sin(angle) * radius,
        14 + spec.length * 0.18,
        boat.z + Math.cos(angle) * radius,
      );
      this.camera.position.lerp(target, 1 - Math.exp(-2.2 * dt));
      this.camera.lookAt(boat.x, 4.5, boat.z);
      const fov = 44 + ratio * 5;
      this.camera.fov += (fov - this.camera.fov) * (1 - Math.exp(-3 * dt));
    } else {
      const forward = boat.forward;
      const right = boat.right;
      const high = this.cameraMode === "high";
      const dist = Math.min(90, Math.max(38, spec.length * 1.32 + 15)) * (high ? 1.6 : 1);
      const height = (9.4 + spec.length * 0.17 + ratio * 3.4) * (high ? 1.55 : 1);
      const target = new THREE.Vector3(
        boat.x - forward.x * dist + right.x * 4.2,
        height,
        boat.z - forward.z * dist + right.z * 4.2,
      );
      this.camera.position.lerp(target, 1 - Math.exp(-3.6 * dt));
      const look = new THREE.Vector3(
        boat.x + forward.x * (spec.length * 0.42),
        3.8 + spec.length * 0.08,
        boat.z + forward.z * (spec.length * 0.42),
      );
      this.keepCameraClear(dt);
      this.camera.lookAt(look);
      const fov = (high ? 55 : 49) + ratio * 9;
      this.camera.fov += (fov - this.camera.fov) * (1 - Math.exp(-2.6 * dt));
    }
    if (this.camera.position.y < 3.2) this.camera.position.y = 3.2;
    this.camera.updateProjectionMatrix();
  }

  // Lifts the chase camera over anything it would otherwise clip into (other hulls,
  // piers, the promenade), which used to fill the screen with a flash of solid colour.
  keepCameraClear(dt) {
    const cam = this.camera.position;
    let minY = 3.2;
    for (const other of this.world.collisionBoats()) {
      if (other === this.playerBoat) continue;
      const reach = other.spec.length * 0.6 + 6;
      const d = Math.hypot(cam.x - other.x, cam.z - other.z);
      if (d < reach) minY = Math.max(minY, other.spec.height + 5 - (d / reach) * 3);
    }
    for (const c of this.world.colliders) {
      if (cam.x > c.minX - 8 && cam.x < c.maxX + 8 && cam.z > c.minZ - 8 && cam.z < c.maxZ + 8) {
        minY = Math.max(minY, 16);
      }
    }
    const shore = 306;
    if (Math.abs(cam.z) > shore) minY = Math.max(minY, 14 + (Math.abs(cam.z) - shore) * 0.4);
    cam.z = THREE.MathUtils.clamp(cam.z, -340, 340);
    cam.x = THREE.MathUtils.clamp(cam.x, -1160, 1160);
    if (cam.y < minY) cam.y += (minY - cam.y) * (1 - Math.exp(-10 * dt));
    if (cam.y < minY - 6) cam.y = minY - 6;
  }

  handleOneShots() {
    if (this.hud.isModalOpen()) return;
    if (this.input.pressed("KeyN")) {
      this.audio.click();
      this.hud.toggleOpenMap();
      return;
    }
    if (this.input.pressed("Escape")) {
      if (this.hud.isOpenMapOpen()) {
        this.hud.closeOpenMap();
        return;
      }
      this.pauseMenu();
      return;
    }
    if (this.input.pressed("KeyT")) this.cycleTime();
    if (this.input.pressed("KeyC")) this.cycleCamera();
    if (this.input.pressed("KeyH")) { this.audio.ensure(); this.audio.horn(); }
    if (this.input.pressed("KeyF")) this.mode?.toggleNet?.();
    if (this.input.pressed("KeyE")) this.mode?.useItem?.();
    if (this.input.pressed("KeyM")) {
      this.audio.ensure();
      this.audio.toggleMuted();
      this.hud.setMuted(this.audio.muted);
    }
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setPixelRatio(this.pixelRatio());
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.composer.setSize(size.x, size.y);
    this.world?.water.onResize(size.x, size.y);
  }

  createDebugPanel() {
    const el = document.createElement("div");
    el.className = "debug-panel";
    el.id = "debugPanel";
    document.body.append(el);
    this.debugEl = el;
  }

  updateDebug(dt, now) {
    if (!this.debugEl) return;
    if (now - this.lastDebug < 0.3) return;
    this.lastDebug = now;
    const b = this.playerBoat;
    const info = this.renderer.info.render;
    this.debugEl.textContent = [
      `mode ${this.currentModeId || "menu"} / ${this.mode?.state || "-"} / ${this.cameraMode}`,
      `fps ${(1 / Math.max(dt, 0.001)).toFixed(0)} · calls ${info.calls} · tris ${(info.triangles / 1000).toFixed(0)}k`,
      b ? `x ${b.x.toFixed(1)} z ${b.z.toFixed(1)} yaw ${(b.yaw * 57.3 % 360).toFixed(0)}°` : "no player",
      b ? `kn ${b.knots.toFixed(1)} thr ${b.throttle.toFixed(2)}` : "",
      `coins ${this.coins}`,
    ].join("\n");
  }

  getObjectiveTarget() {
    if (!this.running || !this.mode || !this.playerBoat) return null;
    if (this.currentModeId === "harbor" && this.mode.berth && !this.mode.completed) {
      return {
        x: this.mode.berth.x,
        y: 8,
        z: this.mode.berth.z,
        label: `PIER ${this.mode.destination}`,
        color: "#69d69a",
      };
    }
    if (this.currentModeId === "race" && !this.mode.playerFinished) {
      const gate = this.world.gates[this.mode.playerGate];
      if (gate) {
        return {
          x: gate.x,
          y: 12,
          z: gate.z,
          label: this.mode.playerGate === 0 ? "起終點" : `閘門 ${this.mode.playerGate + 1}`,
          color: this.mode.playerGate === 0 ? "#ffd36a" : "#76e2d4",
        };
      }
    }
    const fishMode = this.currentModeId === "fishing" ? this.mode : this.currentModeId === "tutorial" ? this.mode.fishing : null;
    if (fishMode) {
      if (fishMode.hold?.length > 0) {
        const g = fishMode.guideMarket?.();
        if (g?.market) {
          return {
            x: g.market.x,
            y: 10,
            z: g.market.z,
            label: g.market.short,
            color: `#${(g.market.color || 0x69d69a).toString(16).padStart(6, "0")}`,
          };
        }
      } else {
        const s = fishMode.nearestSchool?.();
        if (s?.school) {
          return {
            x: s.school.x,
            y: 5,
            z: s.school.z,
            label: "魚群",
            color: "#76e2d4",
          };
        }
      }
    }
    return null;
  }

  updateObjectiveMarker() {
    const target = this.getObjectiveTarget();
    if (!target || !this.playerBoat || this.hud.isOpenMapOpen() || this.hud.isModalOpen()) {
      this.hud.hideNavMarker();
      return;
    }
    const dist = Math.hypot(target.x - this.playerBoat.x, target.z - this.playerBoat.z);
    this._projVec.set(target.x, target.y, target.z).project(this.camera);
    const inFront = this._projVec.z < 1;
    let nx = this._projVec.x;
    let ny = this._projVec.y;
    if (!inFront) {
      nx = -nx;
      ny = -Math.abs(ny) - 0.85;
    }
    const w = window.innerWidth;
    const h = window.innerHeight;
    let sx = (nx * 0.5 + 0.5) * w;
    let sy = (-ny * 0.5 + 0.5) * h;
    const padX = 84;
    const padTop = 92;
    const padBottom = 160;
    const offscreen = !inFront || sx < padX || sx > w - padX || sy < padTop || sy > h - padBottom;
    let angleDeg = 0;
    if (offscreen) {
      const cx = w / 2;
      const cy = h / 2;
      const rad = Math.atan2(sy - cy, sx - cx);
      angleDeg = (rad * 180) / Math.PI + 90;
      sx = Math.max(padX, Math.min(w - padX, sx));
      sy = Math.max(padTop, Math.min(h - padBottom, sy));
    }
    this.hud.showNavMarker({
      x: sx,
      y: sy,
      label: target.label,
      dist: Math.round(dist),
      color: target.color,
      offscreen,
      angleDeg,
    });
  }

  loop(now) {
    // Schedule first: one bad frame must not freeze the game for good.
    requestAnimationFrame(this.loop);
    try {
      this.frame(now);
    } catch (err) {
      if (!this.loopErrorLogged) {
        this.loopErrorLogged = true;
        console.error(err);
      }
    }
  }

  frame(now) {
    const dt = Math.min(0.05, Math.max(0, (now - this.lastFrame) / 1000));
    this.lastFrame = now;
    const time = now / 1000;
    this.time = time;
    if (this.contextLost) return;

    const active = this.running && this.mode && this.playerBoat && !this.paused && !this.hud.isModalOpen();
    if (active) {
      const locked = this.mode.controlsLocked === true;
      const throttle = locked ? 0 : this.input.throttle;
      const steer = locked ? 0 : this.input.steer;
      this.playerBoat.update(dt, {
        throttle,
        steer,
        maxKnots: this.mode.getMaxKnots?.() ?? this.playerBoat.spec.maxKnots,
        boost: this.mode.isBoosting?.() === true,
        colliders: this.world.colliders,
        time,
      });
      this.mode.update(dt);
      this.handleOneShots();
      this.audio.setEngine(this.playerBoat.speedRatio, !locked);
    } else if (this.running) {
      this.audio.setEngine(0, false);
    } else if (this.hero) {
      this.hero.update(dt, { throttle: 0, steer: 0, maxKnots: 0, colliders: [], time });
    }

    if (this.world && (active || !this.running)) {
      const hits = this.world.simulate(dt, time);
      for (const hit of hits) {
        if (!this.playerBoat || (hit.a !== this.playerBoat && hit.b !== this.playerBoat)) continue;
        if (time - (this.lastBumpToast || 0) > 2.5) {
          this.lastBumpToast = time;
          this.audio.warn?.();
          this.hud.toast(hit.impact > 8 ? "碰撞！注意與其他船保持距離" : "輕微擦碰", "bad");
        }
      }
    }

    this.updateCamera(dt, time);
    this.updateObjectiveMarker();
    if (this.world) this.world.update(dt, time, this.camera);
    this.renderer.shadowMap.needsUpdate = true;
    this.composer.render();
    this.input.endFrame();
    this.updateDebug(dt, now);
    this.adaptResolution(dt, now);
  }
}

const game = new Game();
game.boot().catch((error) => {
  console.error(error);
  hud.showError(error?.message || String(error));
});
