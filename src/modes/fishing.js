import * as THREE from "three";
import { FISHING, WORLD } from "../config.js";
import {
  marketDistance, rollCatch, sellQuote, totalWeight,
} from "../rules.js";

function netTexture() {
  const c = document.createElement("canvas");
  c.width = 128; c.height = 128;
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, 128, 128);
  ctx.strokeStyle = "rgba(210,240,235,0.6)";
  ctx.lineWidth = 1;
  for (let i = 0; i <= 8; i += 1) {
    const p = (i / 8) * 128;
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, 128); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(128, p); ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class FishingMode {
  constructor(game) {
    this.game = game;
    this.id = "fishing";
    this.hold = [];
    this.netDeployed = false;
    this.catchTimer = 0;
    this.tradeCooldown = 0;
    this.tradedMarket = null;
    this.capacity = 100;
    this.sonar = false;
    this.controlsLocked = false;
    this.lastNearSchool = false;
    this.lastFullWarn = -10;
    this.elapsed = 0;
    this.netGroup = null;
    this.netMesh = null;
    this.ropes = null;
    this.floaters = [];
    this.netTexture = null;
  }

  start() {
    const game = this.game;
    game.world.setMode("fishing");
    game.world.setTrafficPaused(false);
    game.world.setTrafficVisible(true);
    game.cameraMode = "chase";
    game.playerBoat.reset(0, -50, Math.PI / 2);
    game.playerBoat.setNight(game.world.night);
    this.hold = [];
    this.netDeployed = false;
    this.catchTimer = 0;
    this.tradeCooldown = 1.5;
    this.tradedMarket = null;
    this.capacity = game.upgrades.holdTier2 ? FISHING.holdTier2 : FISHING.capacity;
    this.sonar = !!game.upgrades.sonar;
    this.controlsLocked = false;
    this.elapsed = 0;
    this.lastFullWarn = -10;
    this.buildNet();
    game.hud.setKicker("fishing");
    game.hud.setObjective("按 F 放下拖網，低速穿越魚群");
    game.hud.setRadio("漁業電台：三個魚市場：筲箕灣收所有魚，香港仔只收稀有，大澳可換船塢升級。");
    game.hud.setCue("按 F 放下拖網");
    game.hud.setCountdown(null);
    game.hud.setFog(false);
    game.hud.setFishing(this.fishingState());
  }

  buildNet() {
    if (this.netGroup) return;
    const group = new THREE.Group();
    group.visible = false;
    this.netTexture = netTexture();
    const mat = new THREE.MeshBasicMaterial({
      map: this.netTexture,
      color: 0xb8e8df,
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(26, 19), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.renderOrder = 3;
    group.add(mesh);
    this.netMesh = mesh;

    const ropeMat = new THREE.LineBasicMaterial({ color: 0xd8d2bc, transparent: true, opacity: 0.65 });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(4 * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const ropes = new THREE.LineSegments(geo, ropeMat);
    ropes.frustumCulled = false;
    group.add(ropes);
    this.ropes = ropes;

    for (const side of [-1, 1]) {
      const f = new THREE.Mesh(new THREE.SphereGeometry(0.55, 8, 6), new THREE.MeshStandardMaterial({
        color: 0xd66a32, emissive: 0xe2604a, emissiveIntensity: 0.6, roughness: 0.5,
      }));
      group.add(f);
      this.floaters.push(f);
    }
    this.game.scene.add(group);
    this.netGroup = group;
  }

  updateNet() {
    if (!this.netGroup) return;
    const boat = this.game.playerBoat;
    const spec = boat.spec;
    const fx = Math.sin(boat.yaw);
    const fz = Math.cos(boat.yaw);
    const rx = Math.cos(boat.yaw);
    const rz = -Math.sin(boat.yaw);
    const backDist = spec.length * 0.5 + 14;
    const cx = boat.x - fx * backDist;
    const cz = boat.z - fz * backDist;
    this.netGroup.position.set(cx, 0.22, cz);
    this.netGroup.rotation.y = boat.yaw;
    this.netGroup.visible = this.netDeployed;
    if (!this.netDeployed) return;
    const back = backDist;
    const arr = this.ropes.geometry.attributes.position.array;
    arr[0] = -1.4; arr[1] = 1.2; arr[2] = back;
    arr[3] = -12.5; arr[4] = 0.28; arr[5] = 0;
    arr[6] = 1.4; arr[7] = 1.2; arr[8] = back;
    arr[9] = 12.5; arr[10] = 0.28; arr[11] = 0;
    this.ropes.geometry.attributes.position.needsUpdate = true;
    this.floaters[0].position.set(-12.5, 0.6, 0);
    this.floaters[1].position.set(12.5, 0.6, 0);
  }

  getMaxKnots() {
    return this.netDeployed ? FISHING.trawlSpeedKnots : this.game.playerBoat.spec.maxKnots;
  }

  toggleNet() {
    const game = this.game;
    if (this.holdFull()) {
      game.hud.toast("貨艙已滿，先前往市場卸貨。", "bad");
      return;
    }
    this.netDeployed = !this.netDeployed;
    this.catchTimer = 0;
    game.audio.click();
    if (this.netDeployed) {
      game.hud.toast("拖網已放下 · 速度上限 14 節", "info");
      game.hud.setRadio("漁業電台：拖網已放下。低速穿越魚群，漁獲會自動入艙。");
    } else {
      game.hud.toast("拖網已收起", "info");
      game.hud.setRadio("漁業電台：拖網已收起，全速航行。");
    }
    this.updateNet();
    this.updateHud();
  }

  holdFull() {
    return totalWeight(this.hold) >= this.capacity - 0.01;
  }

  nearestMarket() {
    const boat = this.game.playerBoat;
    let best = null;
    let bestD = Infinity;
    for (const m of Object.values(WORLD.markets)) {
      const d = marketDistance(boat.x, boat.z, m);
      if (d < m.radius && d < bestD) { best = m; bestD = d; }
    }
    return best ? { market: best, dist: bestD } : null;
  }

  guideMarket() {
    const boat = this.game.playerBoat;
    if (!boat) return null;
    let best = null;
    let bestD = Infinity;
    for (const market of Object.values(WORLD.markets)) {
      const dist = marketDistance(boat.x, boat.z, market);
      if (dist < bestD) { best = market; bestD = dist; }
    }
    return best ? { market: best, dist: bestD } : null;
  }

  nearestSchool() {
    const boat = this.game.playerBoat;
    let best = null;
    let bestD = Infinity;
    for (const s of this.game.world.schools) {
      const d = Math.hypot(boat.x - s.x, boat.z - s.z);
      if (d < bestD) { bestD = d; best = s; }
    }
    return { school: best, dist: bestD };
  }

  catchFish(school = null) {
    const game = this.game;
    const fish = rollCatch(FISHING.species, { sonar: this.sonar }, school?.species ?? null);
    const used = totalWeight(this.hold);
    if (used + fish.kg > this.capacity) {
      this.netDeployed = false;
      this.updateNet();
      game.hud.toast("貨艙已滿，拖網自動收起。前往魚市場卸貨。", "bad");
      game.audio.warn();
      this.updateHud();
      return;
    }
    this.hold.push({ ...fish, caughtAt: performance.now() });
    game.audio.splash();
    game.audio.coin();
    const rarityLabel = fish.rarity === "legendary" ? "傳奇" : fish.rarity === "rare" ? "稀有" : "普通";
    game.hud.toast(`${rarityLabel} · ${fish.name} ${fish.kg.toFixed(1)} kg 入艙`, "good");
    if (this.holdFull()) {
      this.netDeployed = false;
      this.updateNet();
      game.hud.toast("貨艙已滿，拖網自動收起。", "info");
    }
    this.updateHud();
  }

  update(dt) {
    const game = this.game;
    const boat = game.playerBoat;
    this.elapsed += dt;
    this.tradeCooldown = Math.max(0, this.tradeCooldown - dt);
    const speed = Math.abs(boat.knots);
    const nearMarket = this.nearestMarket();
    const nearSchool = this.nearestSchool();
    this.updateNet();

    if (this.netDeployed && speed > FISHING.trawlSpeedKnots + 1.2) {
      game.hud.setRadio("漁業電台：拖網時速度上限 14 節，請減速。");
      game.hud.setCue("拖網中 — 減速到 14 節以下");
    } else if (nearMarket && this.hold.length) {
      game.hud.setCue(`進入 ${nearMarket.market.short} · 減速至 5 節以下自動交易`);
    } else if (this.netDeployed && nearSchool.dist < FISHING.schoolRadius + 26) {
      game.hud.setCue("魚群就在前方 — 保持低速穿越");
    } else if (this.netDeployed) {
      game.hud.setCue("拖網中 — 尋找魚群");
    } else {
      game.hud.setCue(this.holdFull() ? "貨艙已滿 — 前往魚市場" : "按 F 放下拖網");
    }

    // auto trade on arrival, but only once per visit
    if (nearMarket && !this.tradedMarket && this.tradeCooldown <= 0 && this.hold.length && speed < 5) {
      this.tradedMarket = nearMarket.market.id;
      this.trade(nearMarket.market);
      return;
    }
    if (!nearMarket) this.tradedMarket = null;

    // fishing
    if (this.netDeployed) {
      const inside = nearSchool.dist < FISHING.schoolRadius + 18;
      if (inside && speed >= 1.2 && speed <= FISHING.trawlSpeedKnots + 1.2) {
        this.catchTimer += dt;
        if (this.catchTimer >= FISHING.catchInterval) {
          this.catchTimer = 0;
          this.catchFish(nearSchool.school);
        }
      } else {
        this.catchTimer = Math.max(0, this.catchTimer - dt * 0.55);
      }
      if (!inside && this.elapsed - this.lastFullWarn > 16) {
        this.lastFullWarn = this.elapsed;
        game.hud.setRadio("漁業電台：這一帶沒有魚群。雷達上的光點是魚群位置。");
      }
    }

    game.hud.setObjective(
      nearMarket
        ? `${nearMarket.market.name} · ${Math.round(nearMarket.dist)} m · ${this.hold.length ? "減速交易" : "市場"}` 
        : this.netDeployed
          ? `拖網中 · 貨艙 ${totalWeight(this.hold).toFixed(1)} / ${this.capacity} kg`
          : `按 F 放下拖網 · 貨艙 ${totalWeight(this.hold).toFixed(1)} / ${this.capacity} kg`,
    );
    game.hud.setSpeed(speed, boat.throttle, this.netDeployed ? "TRAWL · 14 KN LIMIT" : "FISHING · 18 KN", speed > FISHING.trawlSpeedKnots + 1 && this.netDeployed);
    game.hud.setHeading(boat.yaw);
    game.hud.setCoins(game.coins);
    const guide = this.guideMarket();
    game.hud.setFishing(this.fishingState());
    game.hud.drawRadar({
      player: { x: boat.x, z: boat.z, yaw: boat.yaw },
      ai: game.world.traffic.map((t) => ({ x: t.boat.x, z: t.boat.z })),
      markets: Object.values(WORLD.markets),
      fish: game.world.schools
        .filter((s) => this.sonar || s.species.rarity === "common")
        .map((s) => ({ x: s.x, z: s.z, rarity: s.species.rarity, name: s.species.name })),
      gates: [],
      waypoint: null,
      guide: guide && {
        id: guide.market.id,
        name: guide.market.short,
        x: guide.market.x,
        z: guide.market.z,
        dist: guide.dist,
        color: guide.market.color,
      },
    });
  }

  trade(market) {
    const game = this.game;
    const quote = sellQuote(market.id, this.hold, game.upgrades);
    if (quote.upgrade) {
      if (quote.upgrade === "holdTier2") {
        game.upgrades.holdTier2 = true;
        this.capacity = FISHING.holdTier2;
      } else if (quote.upgrade === "sonar") {
        game.upgrades.sonar = true;
        this.sonar = true;
      }
      game.save();
      this.hold = [];
      game.audio.success();
      game.hud.toast(quote.upgrade === "holdTier2" ? "二級貨艙已安裝 · 250 kg" : "深海聲納已安裝", "good");
      this.showTradeModal(market, {
        title: quote.upgrade === "holdTier2" ? "船塢升級 · 二級貨艙" : "船塢升級 · 深海聲納",
        lines: [
          ["以漁獲交換", quote.upgrade === "holdTier2" ? "二級貨艙 250 kg" : "深海聲納"],
          ["貨艙", "已清空"],
          ["新容量", `${this.capacity} kg`],
        ],
        message: quote.message,
        coins: 0,
      });
      this.updateHud();
      return;
    }
    if (quote.coins > 0) {
      game.addCoins(quote.coins, true);
      game.audio.coin();
    } else {
      game.audio.warn();
    }
    this.hold = quote.rejected.slice();
    game.hud.toast(quote.coins > 0 ? `售出漁獲 · +${quote.coins} coins` : quote.message, quote.coins > 0 ? "good" : "info");
    game.hud.setRadio(quote.message);
    const lines = [
      ["市場", market.name],
      ["成交", `${quote.accepted.length} 箱`],
      ["退回", `${quote.rejected.length} 箱`],
      ["收入", `+${quote.coins} coins`],
    ];
    if (quote.upgrade) lines.push(["船塢升級", quote.upgrade]);
    this.showTradeModal(market, {
      title: `${market.short} · 交易完成`,
      lines,
      message: quote.message,
      coins: quote.coins,
    });
    this.updateHud();
  }

  showTradeModal(market, { title, lines, message, coins }) {
    const game = this.game;
    const rows = lines.map(([a, b]) => `<div class="receipt__row"><span>${a}</span><b>${b}</b></div>`).join("");
    const body = `
      <p>${message}</p>
      <div class="receipt">${rows}</div>
      <p class="mp-note">${this.hold.length ? `艙內仍有 ${this.hold.length} 箱漁獲。` : "貨艙已清空，可以再次出海。"}</p>
    `;
    game.hud.showModal({
      kicker: `FISH MARKET · ${market.en}`,
      title,
      body,
      actions: [
        { label: "繼續捕魚", value: "continue", primary: true },
        { label: "回到主選單", value: "menu", cancel: true },
      ],
      onAction: (value) => {
        if (value === "menu") game.toMenu();
        else {
          this.tradeCooldown = 4;
          this.updateHud();
        }
      },
    });
  }

  fishingState() {
    const guide = this.guideMarket();
    return {
      hold: totalWeight(this.hold),
      capacity: this.capacity,
      net: this.netDeployed,
      marketName: guide ? `魚市場 ${guide.market.short} · ${Math.round(guide.dist)} m` : "魚市場",
      marketDist: guide ? guide.dist : null,
      holdTier2: this.game.upgrades.holdTier2,
      sonar: this.sonar,
    };
  }

  updateHud() {
    this.game.hud.setFishing(this.fishingState());
  }

  dispose() {
    if (this.netGroup) {
      this.game.scene.remove(this.netGroup);
      this.netGroup.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          if (o.material.map) o.material.map.dispose();
          o.material.dispose();
        }
      });
      this.netGroup = null;
      this.netMesh = null;
      this.ropes = null;
      this.floaters = [];
    }
    this.game.hud.setCue(null);
  }
}
