import { BOAT_ORDER, TIME_PRESETS, VESSELS, WORLD } from "./config.js";
import { playerText } from "./ui-copy.js";

const $ = (id) => document.getElementById(id);

export class Hud {
  constructor() {
    this.el = {
      boot: $("boot"),
      bootBar: $("bootBar"),
      bootStatus: $("bootStatus"),
      bootTip: $("bootTip"),
      bootPct: $("bootPct"),
      coach: $("coach"),
      coachStep: $("coachStep"),
      coachTitle: $("coachTitle"),
      coachBody: $("coachBody"),
      menu: $("menu"),
      hud: $("hud"),
      touch: $("touch"),
      dockRail: $("vesselRail"),
      dockBoatName: $("dockBoatName"),
      dockBoatLen: $("dockBoatLen"),
      dockBoatTag: $("dockBoatTag"),
      dockBlurb: $("dockBlurb"),
      dockStats: $("dockStats"),
      timeButtons: [...document.querySelectorAll("[data-time]")],
      btnSound: $("btnSound"),
      btnHelp: $("btnHelp"),
      btnHudHelp: $("btnHudHelp"),
      btnMap: $("btnMap"),
      btnCloseMap: $("btnCloseMap"),
      btnPause: $("btnPause"),
      bgLoadPill: $("bgLoadPill"),
      gpBadge: $("gpBadge"),
      fishBadge: $("fishBadge"),
      navMarker: $("navMarker"),
      navMarkerArrow: $("navMarkerArrow"),
      navMarkerName: $("navMarkerName"),
      navMarkerDist: $("navMarkerDist"),
      openMap: $("openMap"),
      openMapCanvas: $("openMapCanvas"),
      openMapCoords: $("openMapCoords"),
      radarBox: $("radarBox"),
      missionKicker: $("hudKicker"),
      objective: $("hudObjective"),
      radio: $("hudRadio"),
      coins: $("hudCoins"),
      speed: $("hudSpeed"),
      speedArc: document.querySelector("#speedArc circle"),
      speedLabel: $("hudSpeedLabel"),
      throttle: $("hudThrottle"),
      throttleVal: $("hudThrottleVal"),
      speedMobile: $("hudSpeedMobile"),
      throttleMobile: $("hudThrottleMobile"),
      heading: $("hudHeading"),
      compassTape: $("compassTape"),
      modePanel: $("modePanel"),
      radar: $("radarCanvas"),
      radarCaption: $("radarCaption"),
      countdown: $("countdown"),
      cue: $("cue"),
      toasts: $("toasts"),
      modal: $("modal"),
      modalKicker: $("modalKicker"),
      modalTitle: $("modalTitle"),
      modalBody: $("modalBody"),
      modalActions: $("modalActions"),
      fatal: $("fatal"),
      fatalText: $("fatalText"),
    };
    this.onMode = null;
    this.onVessel = null;
    this.onTime = null;
    this.onMute = null;
    this.onHelp = null;
    this.onPause = null;
    this.onModalAction = null;
    this.selectedVessel = "sunreef";
    this.mode = null;
    this.lastSpeed = -1;
    this.lastThrottle = -2;
    this.lastHeading = -1;
    this.lastRadarAt = 0;
    this.lastCountdown = null;
    this.lastCoins = null;
    this.lastSpeedLabel = "";
    this._panelMode = null;
    this._panelAt = 0;
    this.modalHandler = null;
    this._lastFocus = null;
    this.bootTips = [];
    this.bootTipIndex = 0;
    this.bootTipBucket = -1;
    this.bootTipTimer = 0;
    this.tutorialSmallDefault = "選船 · 航行 · 捕魚 · 魚市場 · 賣魚";

    this.buildVesselRail();
    this.bind();
    this.updateVesselDetail(this.selectedVessel);
    this.ensureFogOverlay();
  }

  ensureFogOverlay() {
    if ($("fogOverlay")) return;
    const fog = document.createElement("div");
    fog.id = "fogOverlay";
    fog.className = "fog-overlay";
    fog.setAttribute("aria-hidden", "true");
    document.getElementById("app").append(fog);
    this.fog = fog;
  }

  bind() {
    document.querySelectorAll("[data-mode]").forEach((button) => {
      button.addEventListener("click", () => {
        this.onMode?.(button.dataset.mode);
      });
    });
    for (const button of this.el.timeButtons) {
      button.addEventListener("click", () => this.onTime?.(button.dataset.time));
    }
    this.el.btnSound?.addEventListener("click", () => this.onMute?.());
    this.el.btnHelp?.addEventListener("click", () => this.onHelp?.());
    this.el.btnHudHelp?.addEventListener("click", () => this.onHelp?.());
    this.el.btnMap?.addEventListener("click", () => this.toggleOpenMap());
    this.el.btnCloseMap?.addEventListener("click", () => this.closeOpenMap());
    this.el.radarBox?.addEventListener("click", () => this.toggleOpenMap());
    this.el.openMap?.addEventListener("click", (event) => {
      if (event.target === this.el.openMap) this.closeOpenMap();
    });
    this.el.btnPause?.addEventListener("click", () => this.onPause?.());
    this.el.modal?.addEventListener("click", (event) => {
      if (event.target === $("modalBackdrop")) {
        // Modal actions are explicit; the backdrop does not dismiss a race result.
      }
    });
    window.addEventListener("keydown", (event) => {
      if (!this.isModalOpen()) return;
      if (event.code === "Escape") {
        const cancel = this.modalActions?.find((a) => a.cancel);
        if (cancel) {
          this.runModalAction(cancel.value, cancel);
        }
      }
    });
  }

  buildVesselRail() {
    const order = [...BOAT_ORDER, ...Object.keys(VESSELS).filter((k) => !BOAT_ORDER.includes(k))];
    this.el.dockRail.innerHTML = "";
    for (const key of order) {
      const spec = VESSELS[key];
      if (!spec) continue;
      const card = document.createElement("button");
      card.type = "button";
      card.className = "vessel-card";
      card.dataset.vessel = key;
      card.setAttribute("role", "option");
      card.setAttribute("aria-label", `${spec.name}，最高 ${spec.maxKnots} 節`);
      card.innerHTML = `
        <span class="vessel-card__img"><img src="./assets/thumbnails/boats/${spec.file}.png" alt="" loading="lazy" decoding="async"></span>
        <span class="vessel-card__body"><b>${spec.short}</b><span>${spec.length.toFixed(1)} m</span></span>
      `;
      card.addEventListener("click", () => {
        this.setSelectedVessel(key);
        this.onVessel?.(key);
      });
      this.el.dockRail.append(card);
    }
  }

  setSelectedVessel(key) {
    this.selectedVessel = key;
    for (const card of this.el.dockRail.querySelectorAll(".vessel-card")) {
      const active = card.dataset.vessel === key;
      card.classList.toggle("is-active", active);
      card.setAttribute("aria-selected", active ? "true" : "false");
    }
    this.updateVesselDetail(key);
  }

  updateVesselDetail(key) {
    const spec = VESSELS[key];
    if (!spec) return;
    this.el.dockBoatName.textContent = spec.short;
    this.el.dockBoatLen.textContent = `${spec.length.toFixed(1)} M`;
    this.el.dockBoatTag.textContent = spec.race ? "GP" : "FLEET";
    this.el.dockBlurb.textContent = spec.blurb;
    const speed = Math.round((spec.maxKnots / 42) * 100);
    const turn = Math.round((spec.turn / 2.1) * 100);
    const length = Math.round((spec.length / 42) * 100);
    this.el.dockStats.innerHTML = `
      <span class="stat">速度 <i><b style="width:${Math.min(100, speed)}%"></b></i></span>
      <span class="stat">轉向 <i><b style="width:${Math.min(100, turn)}%"></b></i></span>
      <span class="stat">船長 <i><b style="width:${Math.min(100, length)}%"></b></i></span>
    `;
    if (this.el.gpBadge) {
      if (spec.race) {
        this.el.gpBadge.textContent = `✓ ${spec.short} 可參賽`;
        this.el.gpBadge.className = "voyage__badge is-ok";
      } else {
        this.el.gpBadge.textContent = "非 GP 船 · 出航改用 Sunreef 70";
        this.el.gpBadge.className = "voyage__badge is-warn";
      }
    }
    if (this.el.fishBadge) {
      if (key === "trawler") {
        this.el.fishBadge.textContent = "✓ 拖網漁船就緒";
        this.el.fishBadge.className = "voyage__badge is-ok";
      } else {
        this.el.fishBadge.textContent = "出航自動配發拖網漁船";
        this.el.fishBadge.className = "voyage__badge";
      }
    }
  }

  setBackgroundLoad(fraction) {
    const el = this.el.bgLoadPill;
    if (!el) return;
    if (fraction >= 0.999) {
      el.classList.add("is-hidden");
      return;
    }
    el.classList.remove("is-hidden");
    el.textContent = `背景載入岸線細節 ${Math.max(1, Math.round(fraction * 100))}%`;
  }

  showNavMarker({ x, y, label, dist, color = "#76e2d4", offscreen = false, angleDeg = 0 }) {
    const el = this.el.navMarker;
    if (!el) return;
    el.classList.remove("is-hidden");
    el.classList.toggle("is-offscreen", offscreen);
    el.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
    el.style.setProperty("--marker-color", color);
    if (this.el.navMarkerName && this.el.navMarkerName.textContent !== label) {
      this.el.navMarkerName.textContent = label;
    }
    const distText = dist >= 1000 ? `${(dist / 1000).toFixed(2)} km` : `${dist} m`;
    if (this.el.navMarkerDist && this.el.navMarkerDist.textContent !== distText) {
      this.el.navMarkerDist.textContent = distText;
    }
    if (this.el.navMarkerArrow) {
      this.el.navMarkerArrow.style.transform = offscreen ? `rotate(${Math.round(angleDeg)}deg)` : "rotate(180deg)";
    }
  }

  hideNavMarker() {
    this.el.navMarker?.classList.add("is-hidden");
  }

  startBootTips(tips) {
    this.stopBootTips();
    this.bootTips = (tips || []).map((tip) => playerText(tip)).filter(Boolean);
    this.bootTipIndex = 0;
    this.bootTipBucket = -1;
    this.showBootTip();
    if (this.bootTips.length < 2) return;
    this.bootTipTimer = window.setInterval(() => {
      this.bootTipIndex = (this.bootTipIndex + 1) % this.bootTips.length;
      this.showBootTip();
    }, 4200);
  }

  stopBootTips() {
    if (this.bootTipTimer) window.clearInterval(this.bootTipTimer);
    this.bootTipTimer = 0;
  }

  showBootTip() {
    if (!this.el.bootTip || !this.bootTips.length) return;
    this.el.bootTip.textContent = this.bootTips[this.bootTipIndex % this.bootTips.length];
  }

  bootProgress(fraction, label) {
    const pct = Math.max(0, Math.min(100, Math.round(fraction * 100)));
    if (this.el.bootBar) this.el.bootBar.style.width = `${pct}%`;
    this.el.bootBar?.parentElement?.setAttribute("aria-valuenow", String(pct));
    if (this.el.bootPct) this.el.bootPct.textContent = `${pct}%`;
    if (label && this.el.bootStatus) this.el.bootStatus.textContent = playerText(label);
    const bucket = Math.floor(pct / 20);
    if (this.bootTips.length && bucket !== this.bootTipBucket) {
      this.bootTipBucket = bucket;
      this.bootTipIndex = bucket % this.bootTips.length;
      this.showBootTip();
    }
  }

  bootDone() {
    this.stopBootTips();
    if (this.el.bootBar) this.el.bootBar.style.width = "100%";
    if (this.el.bootPct) this.el.bootPct.textContent = "100%";
    this.el.boot.classList.add("boot--done");
    window.setTimeout(() => this.el.boot.classList.add("is-hidden"), 800);
  }

  showCoach(view) {
    if (!view || !this.el.coach) return;
    this.el.coach.classList.remove("is-hidden");
    this.el.coachStep.textContent = `第 ${view.step} / ${view.total} 步`;
    this.el.coachTitle.textContent = view.title;
    this.el.coachBody.textContent = view.body;
  }

  clearCoach() {
    this.el.coach?.classList.add("is-hidden");
  }

  setTutorialDock(on) {
    document.querySelector(".dock")?.classList.toggle("is-tutorial", !!on);
    const button = document.querySelector("[data-mode='tutorial']");
    button?.classList.toggle("is-armed", !!on);
    const small = button?.querySelector("small");
    if (small) small.textContent = on ? "再按一次，開始教學" : this.tutorialSmallDefault;
  }

  showMenu() {
    this.el.menu.classList.remove("is-hidden");
    this.el.hud.classList.add("is-hidden");
    this.el.touch.classList.add("is-hidden");
    this.closeModal();
    this.hideNavMarker();
    this.setCue(null);
    this.setCountdown(null);
  }

  showHud(mode) {
    this.mode = mode;
    this._panelMode = null;
    this._panelAt = 0;
    this.lastCoins = null;
    this.lastSpeedLabel = "";
    this.el.menu.classList.add("is-hidden");
    this.el.hud.classList.remove("is-hidden");
    const coarse = window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 920;
    this.el.touch.classList.toggle("is-hidden", !coarse);
    document.querySelectorAll("[data-touch-key]").forEach((button) => {
      const code = button.dataset.touchKey;
      const show = code === "KeyF" ? mode === "fishing" || mode === "tutorial" : code === "KeyE" ? mode === "race" : true;
      button.style.display = show ? "" : "none";
    });
    this.setKicker(mode);
    this.setFog(false);
  }

  hideHud() {
    this.el.hud.classList.add("is-hidden");
    this.el.touch.classList.add("is-hidden");
  }

  setKicker(mode) {
    const map = {
      harbor: ["VTS · HARBOUR CONTROL", "VTS · 領航"],
      race: ["HARBOUR GP · RACE CONTROL", "HARBOUR GP"],
      fishing: ["COMMERCIAL FISHING · FLEET", "商業捕魚"],
      tutorial: ["港灣領航 · 教學", "教學航程"],
      free: ["FREE PATROL · VICTORIA HARBOUR", "自由巡航"],
    };
    const item = map[mode] || map.harbor;
    this.el.missionKicker.textContent = item[0];
    this.el.radarCaption.textContent = mode === "race" ? "RACE RADAR · 點擊開海圖" : "HARBOUR RADAR · 點擊開海圖";
  }

  setObjective(text) {
    if (this.el.objective.textContent !== text) this.el.objective.textContent = text;
  }

  setRadio(text) {
    if (this.el.radio.textContent !== text) this.el.radio.textContent = text;
  }

  setCoins(value) {
    const rounded = Math.max(0, Math.round(value));
    if (rounded === this.lastCoins) return;
    this.lastCoins = rounded;
    this.el.coins.textContent = String(rounded);
  }

  panelTick(mode, interval = 120) {
    const now = performance.now();
    if (this._panelMode === mode && now - this._panelAt < interval) return false;
    this._panelMode = mode;
    this._panelAt = now;
    return true;
  }

  setTimeLabel(preset) {
    const app = document.getElementById("app");
    if (app && preset?.id) app.dataset.time = preset.id;
    for (const button of this.el.timeButtons) {
      const active = button.dataset.time === preset.id;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-checked", active ? "true" : "false");
    }
  }

  setRadarObstacles(rects) {
    this.radarObstacles = rects;
  }

  setMuted(muted) {
    this.el.btnSound.classList.toggle("is-off", muted);
    this.el.btnSound.setAttribute("aria-label", muted ? "開啟音效" : "關閉音效");
  }

  setSpeed(knots, throttle, label, overLimit = false) {
    const rounded = Math.round(knots * 10) / 10;
    if (rounded !== this.lastSpeed) {
      this.lastSpeed = rounded;
      this.el.speed.textContent = rounded.toFixed(1);
      if (this.el.speedMobile) this.el.speedMobile.textContent = rounded.toFixed(1);
    }
    const throttlePct = Math.round(Math.abs(throttle) * 100);
    if (throttlePct !== this.lastThrottle) {
      this.lastThrottle = throttlePct;
      this.el.throttle.style.width = `${throttlePct}%`;
      this.el.throttleVal.textContent = `${throttlePct}%`;
      if (this.el.throttleMobile) this.el.throttleMobile.style.width = `${throttlePct}%`;
    }
    if (label && label !== this.lastSpeedLabel) {
      this.lastSpeedLabel = label;
      this.el.speedLabel.textContent = label;
    }
    const match = label?.match(/(\d+)\s*KN/i);
    const max = match ? Number(match[1]) : 45;
    const ratio = Math.min(1, Math.abs(knots) / max);
    if (this.el.speedArc) {
      this.el.speedArc.setAttribute("stroke-dasharray", `${ratio * 300} 1000`);
      this.el.speedArc.setAttribute("stroke", overLimit ? "#e2604a" : "#76e2d4");
    }
    this.el.speed.style.color = overLimit ? "#ff9b8c" : "";
  }

  setHeading(yaw) {
    // yaw grows towards the west, compass bearings grow towards the east.
    const deg = (((-yaw * 180) / Math.PI) % 360 + 360) % 360;
    const rounded = Math.round(deg);
    if (rounded !== this.lastHeading) {
      this.lastHeading = rounded;
      this.el.heading.textContent = `${String(rounded).padStart(3, "0")}°`;
      if (this.el.compassTape) this.el.compassTape.style.backgroundPositionX = `${-rounded * 2}px`;
    }
  }

  setCountdown(value) {
    if (value === this.lastCountdown) return;
    this.lastCountdown = value;
    if (value === null || value === undefined) {
      this.el.countdown.classList.remove("is-on", "is-go");
      this.el.countdown.textContent = "";
      return;
    }
    this.el.countdown.classList.add("is-on");
    this.el.countdown.classList.toggle("is-go", value === "GO" || value === 0);
    this.el.countdown.textContent = value === "GO" ? "GO" : value === 0 ? "GO" : String(value);
  }

  setCue(text) {
    if (!text) {
      this.el.cue.classList.remove("is-on");
      this.el.cue.textContent = "";
      return;
    }
    this.el.cue.textContent = text;
    this.el.cue.classList.add("is-on");
  }

  setFog(on) {
    if (!this.fog) return;
    this.fog.classList.toggle("is-on", !!on);
  }

  setHarbor({ zone, berth, distance, align, dockProgress, hint, overLimit }) {
    if (!this.panelTick("harbor")) return;
    const dist = Math.max(0, Math.round(distance));
    const alignDeg = Math.round(align);
    const progress = Math.max(0, Math.min(1, dockProgress || 0));
    this.el.modePanel.innerHTML = `
      <div class="mp-head"><b>PIER ${berth} · ${zone}</b><span>${overLimit ? "SPEED ALERT" : "VTS CONTROL"}</span></div>
      <div class="mp-big"><b>${dist} m</b><span>距離泊位 · 對準 ${alignDeg}°</span></div>
      <div class="mp-row"><span>靠泊程序</span><div class="mp-bar green"><i style="width:${progress * 100}%"></i></div><b class="${progress > 0.98 ? "good" : ""}">${Math.round(progress * 100)}%</b></div>
      <p class="mp-note">${hint}</p>
    `;
  }

  setRace({ place, total, lap, laps, item, gap, progress, nextGate, gateIndex, gates }) {
    if (!this.panelTick("race", 100)) return;
    const itemLabel = item === "boost" ? "加速" : item === "fog" ? "濃霧" : "—";
    const itemClass = item ? "mp-chip is-on" : "mp-chip";
    const gateText = nextGate != null ? `閘門 ${gateIndex + 1}/${gates} · ${Math.round(nextGate)} m` : "完賽";
    this.el.modePanel.innerHTML = `
      <div class="mp-head"><b>HARBOUR GP · 第 ${lap} / ${laps} 圈</b><span>${gap || ""}</span></div>
      <div class="mp-big"><b>第 ${place}<small> / ${total} 名</small></b><span class="mp-gate">${gateText}</span></div>
      <div class="mp-row"><span>道具</span><div class="mp-chips"><span class="${itemClass}">${itemLabel}</span><span class="mp-chip">E 使用</span></div><b>${item ? "READY" : "—"}</b></div>
      <div class="mp-bar brass"><i style="width:${Math.round((progress || 0) * 100)}%"></i></div>
    `;
  }

  setFishing({ hold, capacity, net, marketName, marketDist, holdTier2, sonar }) {
    if (!this.panelTick("fishing", 140)) return;
    const pct = capacity > 0 ? Math.min(1, hold / capacity) : 0;
    this.el.modePanel.innerHTML = `
      <div class="mp-head"><b>商業捕魚 · ${net ? "拖網作業中" : "航行中"}</b><span>${marketName || "尋找魚群"}</span></div>
      <div class="mp-big"><b>${hold.toFixed(1)} kg</b><span>貨艙 ${hold.toFixed(1)} / ${capacity} kg</span></div>
      <div class="mp-row"><span>貨艙</span><div class="mp-bar ${pct > 0.9 ? "" : "green"}"><i style="width:${pct * 100}%"></i></div><b>${Math.round(pct * 100)}%</b></div>
      <div class="mp-row"><span>設備</span><div class="mp-chips"><span class="${holdTier2 ? "mp-chip is-on" : "mp-chip"}">二級貨艙</span><span class="${sonar ? "mp-chip is-on" : "mp-chip"}">深海聲納</span></div><b>${marketDist != null ? `${Math.round(marketDist)} m` : "F 拖網"}</b></div>
    `;
  }

  setFree({ spec, zone, timeLabel }) {
    if (!this.panelTick("free", 220)) return;
    this.el.modePanel.innerHTML = `
      <div class="mp-head"><b>自由巡航 · ${spec.short}</b><span>${zone} · ${timeLabel}</span></div>
      <div class="mp-big"><b>${spec.length.toFixed(1)}<small style="font-size:.42em;font-family:var(--mono);letter-spacing:.1em"> M</small></b><span>船長 · 最高 ${spec.maxKnots} 節</span></div>
      <p class="mp-note">沒有任務，沒有時限。C 切換視角，T 切換日間／黃昏／夜晚。維港就在前面。</p>
    `;
  }

  toast(text, type = "info") {
    const div = document.createElement("div");
    div.className = `toast toast--${type}`;
    div.textContent = text;
    this.el.toasts.append(div);
    while (this.el.toasts.children.length > 3) this.el.toasts.firstChild.remove();
    window.setTimeout(() => {
      div.style.opacity = "0";
      div.style.transform = "translateY(-5px)";
      div.style.transition = "opacity .35s, transform .35s";
      window.setTimeout(() => div.remove(), 370);
    }, 3200);
  }

  showModal({ kicker, title, body, actions = [], onAction = null }) {
    this._lastFocus = document.activeElement;
    this.el.modalKicker.textContent = kicker || "";
    this.el.modalTitle.textContent = title || "";
    this.el.modalBody.innerHTML = "";
    if (body instanceof Node) this.el.modalBody.append(body);
    else this.el.modalBody.innerHTML = body || "";
    this.el.modalActions.innerHTML = "";
    this.modalActions = actions;
    this.modalHandler = onAction;
    for (const action of actions) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `btn ${action.primary ? "btn--primary" : ""} ${action.danger ? "btn--danger" : ""}`.trim();
      button.textContent = action.label;
      button.addEventListener("click", () => this.runModalAction(action.value, action));
      this.el.modalActions.append(button);
    }
    this.el.modal.classList.remove("is-hidden");
    const first = this.el.modalActions.querySelector("button");
    first?.focus({ preventScroll: true });
  }

  runModalAction(value, action = {}) {
    const handler = this.modalHandler;
    if (!action.keepOpen) this.closeModal();
    handler?.(value);
    this.onModalAction?.(value);
  }

  closeModal() {
    this.el.modal.classList.add("is-hidden");
    this.modalHandler = null;
    this.modalActions = null;
    if (this._lastFocus && document.contains(this._lastFocus)) {
      this._lastFocus.focus({ preventScroll: true });
    }
    this._lastFocus = null;
  }

  isModalOpen() {
    return !this.el.modal.classList.contains("is-hidden");
  }

  showError(message) {
    this.stopBootTips();
    this.el.boot?.classList.add("is-hidden");
    this.el.menu?.classList.add("is-hidden");
    this.el.hud?.classList.add("is-hidden");
    this.el.fatal.classList.remove("is-hidden");
    this.el.fatalText.textContent = message;
  }

  drawMarketMarks(ctx, { markets, guide, project, cx, cy, R }) {
    const ordered = [...markets].sort((a, b) => Number(a.id === guide?.id) - Number(b.id === guide?.id));
    for (const market of ordered) {
      const hot = guide?.id === market.id;
      const color = `#${(market.color || 0x76e2d4).toString(16).padStart(6, "0")}`;
      const [x, y] = project(market.x, market.z);
      const dx = x - cx;
      const dy = y - cy;
      const pixel = Math.hypot(dx, dy);
      const limit = R - 18;
      if (pixel > limit) {
        if (!hot) continue;
        const angle = Math.atan2(dy, dx);
        const ax = cx + Math.cos(angle) * limit;
        const ay = cy + Math.sin(angle) * limit;
        this.drawMarketArrow(ctx, ax, ay, angle, color);
        ctx.fillStyle = "#f1e8d6";
        ctx.font = "11px Bahnschrift, 'Noto Sans CJK TC', 'Microsoft JhengHei', 'WenQuanYi Zen Hei', sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(`${Math.round(guide.dist)} m`, ax - Math.cos(angle) * 28, ay - Math.sin(angle) * 28);
        continue;
      }
      if (hot) {
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.globalAlpha = 0.35 + 0.3 * (0.5 + 0.5 * Math.sin(performance.now() / 180));
        ctx.beginPath();
        ctx.arc(x, y, 15, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      this.drawMarketIcon(ctx, x, y, color, hot);
      if (hot) {
        ctx.fillStyle = "#f1e8d6";
        ctx.font = "11px Bahnschrift, 'Noto Sans CJK TC', 'Microsoft JhengHei', 'WenQuanYi Zen Hei', sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(guide.name, x, y - 16);
        ctx.fillText(`${Math.round(guide.dist)} m`, x, y + 20);
      }
    }
  }

  drawMarketIcon(ctx, x, y, color, hot) {
    const s = hot ? 8 : 5.5;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = hot ? color : "rgba(4, 12, 20, 0.9)";
    ctx.strokeStyle = hot ? "#f1e8d6" : color;
    ctx.lineWidth = hot ? 1.6 : 1.3;
    ctx.beginPath();
    ctx.rect(-s, -s * 0.7, s * 2, s * 1.45);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(-s * 0.15, 0, s * 0.42, s * 0.24, 0, 0, Math.PI * 2);
    ctx.moveTo(s * 0.22, 0);
    ctx.lineTo(s * 0.7, -s * 0.28);
    ctx.lineTo(s * 0.7, s * 0.28);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  drawMarketArrow(ctx, x, y, angle, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(9, 0);
    ctx.lineTo(-7, 5.5);
    ctx.lineTo(-3, 0);
    ctx.lineTo(-7, -5.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  isOpenMapOpen() {
    return !!this.el.openMap && !this.el.openMap.classList.contains("is-hidden");
  }

  toggleOpenMap() {
    if (!this.el.openMap) return;
    if (this.isOpenMapOpen()) this.closeOpenMap();
    else {
      this.el.openMap.classList.remove("is-hidden");
      if (this._lastRadarPayload) this.drawOpenMap(this._lastRadarPayload);
    }
  }

  closeOpenMap() {
    this.el.openMap?.classList.add("is-hidden");
  }

  drawOpenMap(payload) {
    const canvas = this.el.openMapCanvas;
    if (!canvas || !payload) return;
    const ctx = canvas.getContext("2d");
    const W = canvas.width;
    const H = canvas.height;
    const padX = 54;
    const padY = 44;
    const wrapX = WORLD.wrapX || 1060;
    const minZ = -420;
    const maxZ = 420;
    // North (+Z) is UP, West (+X) is LEFT, East (-X) is RIGHT.
    const mapX = (x) => padX + ((wrapX - x) / (wrapX * 2)) * (W - padX * 2);
    const mapY = (z) => padY + ((maxZ - z) / (maxZ - minZ)) * (H - padY * 2);

    ctx.clearRect(0, 0, W, H);
    const sea = ctx.createLinearGradient(0, 0, 0, H);
    sea.addColorStop(0, "#051925");
    sea.addColorStop(0.5, "#072636");
    sea.addColorStop(1, "#041621");
    ctx.fillStyle = sea;
    ctx.fillRect(0, 0, W, H);

    // Subtle nautical grid
    ctx.strokeStyle = "rgba(118, 226, 212, 0.08)";
    ctx.lineWidth = 1;
    for (let x = -1000; x <= 1000; x += 200) {
      const px = mapX(x);
      ctx.beginPath(); ctx.moveTo(px, padY); ctx.lineTo(px, H - padY); ctx.stroke();
    }
    for (let z = -300; z <= 300; z += 100) {
      const py = mapY(z);
      ctx.beginPath(); ctx.moveTo(padX, py); ctx.lineTo(W - padX, py); ctx.stroke();
    }

    // North shore (Kowloon) & South shore (HK Island) land blocks
    const northY = mapY(WORLD.northShoreZ);
    const southY = mapY(WORLD.southShoreZ);
    ctx.fillStyle = "#12242d";
    ctx.fillRect(padX, padY, W - padX * 2, northY - padY);
    ctx.fillRect(padX, southY, W - padX * 2, H - padY - southY);

    ctx.strokeStyle = "rgba(212, 164, 92, 0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(padX, northY); ctx.lineTo(W - padX, northY);
    ctx.moveTo(padX, southY); ctx.lineTo(W - padX, southY);
    ctx.stroke();

    // East-West loop portal lines
    ctx.save();
    ctx.setLineDash([7, 6]);
    ctx.strokeStyle = "rgba(118, 226, 212, 0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(padX, northY); ctx.lineTo(padX, southY);
    ctx.moveTo(W - padX, northY); ctx.lineTo(W - padX, southY);
    ctx.stroke();
    ctx.restore();

    const fontCjk = "'Noto Sans CJK TC', 'Microsoft JhengHei', 'WenQuanYi Zen Hei', sans-serif";
    ctx.fillStyle = "rgba(241, 232, 214, 0.72)";
    ctx.font = `bold 13px ${fontCjk}`;
    ctx.textAlign = "center";
    ctx.fillText("九龍半島 · KOWLOON (北)", W / 2, padY + (northY - padY) * 0.48);
    ctx.fillText("香港島 · HONG KONG ISLAND (南)", W / 2, southY + (H - padY - southY) * 0.62);

    ctx.fillStyle = "#76e2d4";
    ctx.font = `bold 12px ${fontCjk}`;
    ctx.save();
    ctx.translate(22, H / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText("⇄ 西循環出口", 0, 0);
    ctx.restore();
    ctx.save();
    ctx.translate(W - 22, H / 2);
    ctx.rotate(Math.PI / 2);
    ctx.fillText("⇄ 東循環出口", 0, 0);
    ctx.restore();

    // Colliders (piers, ships, lighthouse islands, buoys)
    ctx.fillStyle = "rgba(212, 164, 92, 0.45)";
    ctx.strokeStyle = "rgba(241, 232, 214, 0.25)";
    ctx.lineWidth = 1;
    for (const c of this.radarObstacles || []) {
      const x1 = mapX(c.maxX);
      const x2 = mapX(c.minX);
      const y1 = mapY(c.maxZ);
      const y2 = mapY(c.minZ);
      const rw = Math.max(3, x2 - x1);
      const rh = Math.max(3, y2 - y1);
      ctx.fillRect(x1, y1, rw, rh);
      ctx.strokeRect(x1, y1, rw, rh);
    }

    // Landmark labels
    const landmarks = [
      { x: WORLD.terminal.x, z: 345, label: "貨櫃碼頭", color: "#d4a45c" },
      { x: WORLD.starPiers.tst.x, z: 335, label: "尖沙咀天星", color: "#93a7ab" },
      { x: WORLD.starPiers.central.x, z: -345, label: "中環天星", color: "#93a7ab" },
      { x: WORLD.docks.A.x, z: -265, label: "PIER A 西岸", color: "#76e2d4" },
      { x: WORLD.docks.B.x, z: -265, label: "PIER B 東岸", color: "#76e2d4" },
      { x: 1012, z: -48, label: "西燈塔", color: "#ffe09e" },
      { x: -1012, z: -48, label: "東燈塔", color: "#ffe09e" },
    ];
    ctx.font = `11px ${fontCjk}`;
    for (const lm of landmarks) {
      ctx.fillStyle = lm.color;
      ctx.fillText(lm.label, mapX(lm.x), mapY(lm.z));
    }

    // Fish markets
    for (const m of Object.values(WORLD.markets)) {
      const mx = mapX(m.x);
      const my = mapY(m.z);
      const color = `#${(m.color || 0x76e2d4).toString(16).padStart(6, "0")}`;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(mx, my, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#04121b";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = "#f1e8d6";
      ctx.font = `bold 12px ${fontCjk}`;
      ctx.fillText(m.short, mx, my - 12);
    }

    const { player, waypoint, ai = [], fish = [], gates = [], course = false } = payload;

    // Fish schools
    for (const f of fish) {
      const fx = mapX(f.x);
      const fy = mapY(f.z);
      ctx.fillStyle = f.rarity === "legendary" ? "#ff9a62" : f.rarity === "rare" ? "#ffd36a" : "#76e2d4";
      ctx.beginPath();
      ctx.arc(fx, fy, f.rarity === "common" ? 3.5 : 5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Race gates
    if (course && gates.length) {
      ctx.strokeStyle = "rgba(118, 226, 212, 0.25)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      gates.forEach((g, idx) => {
        const gx = mapX(g.x);
        const gy = mapY(g.z);
        if (idx === 0) ctx.moveTo(gx, gy);
        else ctx.lineTo(gx, gy);
      });
      ctx.closePath();
      ctx.stroke();
      for (const g of gates) {
        const gx = mapX(g.x);
        const gy = mapY(g.z);
        const active = g.index === payload.activeGate;
        ctx.strokeStyle = active ? "#ffd36a" : "rgba(118, 226, 212, 0.65)";
        ctx.lineWidth = active ? 3 : 1.6;
        ctx.beginPath();
        ctx.arc(gx, gy, active ? 9 : 6, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Waypoint
    if (waypoint) {
      const wx = mapX(waypoint.x);
      const wy = mapY(waypoint.z);
      ctx.fillStyle = "#69d69a";
      ctx.beginPath();
      ctx.moveTo(wx, wy - 9);
      ctx.lineTo(wx + 9, wy);
      ctx.lineTo(wx, wy + 9);
      ctx.lineTo(wx - 9, wy);
      ctx.closePath();
      ctx.fill();
    }

    // AI ships
    for (const other of ai) {
      ctx.fillStyle = "rgba(226, 96, 74, 0.92)";
      ctx.beginPath();
      ctx.arc(mapX(other.x), mapY(other.z), 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player ship with heading arrow
    if (player) {
      const px = mapX(player.x);
      const py = mapY(player.z);
      const yaw = player.yaw || 0;
      // On North-up map with +X left and +Z up: forward vector (sin(yaw), cos(yaw)) maps to canvas (-sin(yaw), -cos(yaw))
      const canvasAngle = Math.atan2(-Math.sin(yaw), Math.cos(yaw));
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(canvasAngle);
      ctx.fillStyle = "#76e2d4";
      ctx.strokeStyle = "#04121b";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, -11);
      ctx.lineTo(7, 8);
      ctx.lineTo(0, 4);
      ctx.lineTo(-7, 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      if (this.el.openMapCoords) {
        const deg = Math.round((((360 - (yaw * 180) / Math.PI) % 360) + 360) % 360);
        this.el.openMapCoords.textContent = `X ${Math.round(player.x)} m · Z ${Math.round(player.z)} m · 航向 ${String(deg).padStart(3, "0")}°`;
      }
    }
  }

  drawRadar(payload) {
    this._lastRadarPayload = payload;
    const now = performance.now();
    if (now - this.lastRadarAt < 55) return;
    this.lastRadarAt = now;
    if (this.isOpenMapOpen()) this.drawOpenMap(payload);
    const canvas = this.el.radar;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const W = canvas.width;
    const H = canvas.height;
    const cx = W / 2;
    const cy = H / 2;
    const R = W * 0.47;
    const range = 1200;
    const scale = R / range;
    const { player, waypoint, ai = [], fish = [], markets = [], gates = [], course = false, guide = null } = payload || {};
    if (guide && this.el.radarCaption) {
      const caption = `魚市場 · ${guide.name} · ${Math.round(guide.dist)} m`;
      if (this.el.radarCaption.textContent !== caption) this.el.radarCaption.textContent = caption;
    }
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = "rgba(3, 12, 17, 0.75)";
    ctx.fillRect(0, 0, W, H);

    // sweep
    const sweep = (performance.now() / 2600) * Math.PI * 2;
    const grad = ctx.createConicGradient ? ctx.createConicGradient(sweep, cx, cy) : null;
    if (grad) {
      grad.addColorStop(0, "rgba(118,226,212,0.10)");
      grad.addColorStop(0.12, "rgba(118,226,212,0.0)");
      grad.addColorStop(1, "rgba(118,226,212,0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    }

    const yaw = player?.yaw || 0;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const project = (x, z) => {
      const dx = x - (player?.x || 0);
      const dz = z - (player?.z || 0);
      // Heading-up: the bow points up and starboard is to the right.
      const rx = -dx * cos + dz * sin;
      const rz = dx * sin + dz * cos;
      return [cx + rx * scale, cy - rz * scale];
    };

    // rings
    ctx.strokeStyle = "rgba(118,226,212,0.14)";
    ctx.lineWidth = 1;
    for (const r of [0.33, 0.66, 1]) {
      ctx.beginPath();
      ctx.arc(cx, cy, R * r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(cx - R, cy); ctx.lineTo(cx + R, cy);
    ctx.moveTo(cx, cy - R); ctx.lineTo(cx, cy + R);
    ctx.strokeStyle = "rgba(118,226,212,0.08)";
    ctx.stroke();

    // shoreline and pier hints
    ctx.strokeStyle = "rgba(212,164,92,0.35)";
    ctx.lineWidth = 2;
    for (const shoreZ of [-310, 310]) {
      ctx.beginPath();
      let started = false;
      for (let x = -1200; x <= 1200; x += 60) {
        const [px, py] = project(x, shoreZ);
        if (!started) { ctx.moveTo(px, py); started = true; } else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(212,164,92,0.32)";
    for (const c of this.radarObstacles || []) {
      const corners = [
        project(c.minX, c.minZ), project(c.maxX, c.minZ), project(c.maxX, c.maxZ), project(c.minX, c.maxZ),
      ];
      ctx.beginPath();
      ctx.moveTo(corners[0][0], corners[0][1]);
      for (let i = 1; i < 4; i += 1) ctx.lineTo(corners[i][0], corners[i][1]);
      ctx.closePath();
      ctx.fill();
    }

    this.drawMarketMarks(ctx, { markets, guide: payload?.guide, project, cx, cy, R });

    // fish
    for (const f of fish) {
      const [x, y] = project(f.x, f.z);
      ctx.fillStyle = f.rarity === "legendary" ? "#ff9a62" : f.rarity === "rare" ? "#ffd36a" : "#76e2d4";
      ctx.beginPath();
      ctx.arc(x, y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // race gates
    if (course) {
      for (const g of gates) {
        const [x, y] = project(g.x, g.z);
        ctx.strokeStyle = g.index === payload.activeGate ? "#ffd36a" : "rgba(118,226,212,0.45)";
        ctx.lineWidth = g.index === payload.activeGate ? 2.5 : 1.4;
        ctx.beginPath();
        ctx.arc(x, y, 6, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // AI / traffic
    for (const other of ai) {
      const [x, y] = project(other.x, other.z);
      ctx.fillStyle = other.isPlayer ? "#f1e8d6" : "rgba(226,96,74,0.9)";
      ctx.beginPath();
      ctx.arc(x, y, other.isPlayer ? 3.2 : 2.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // waypoint
    if (waypoint) {
      const [x, y] = project(waypoint.x, waypoint.z);
      ctx.fillStyle = "#69d69a";
      ctx.beginPath();
      ctx.moveTo(x, y - 7);
      ctx.lineTo(x + 7, y);
      ctx.lineTo(x, y + 7);
      ctx.lineTo(x - 7, y);
      ctx.closePath();
      ctx.fill();
    }

    // player
    ctx.fillStyle = "#76e2d4";
    ctx.beginPath();
    ctx.moveTo(cx, cy - 8);
    ctx.lineTo(cx + 5.5, cy + 6);
    ctx.lineTo(cx, cy + 3);
    ctx.lineTo(cx - 5.5, cy + 6);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
    // outer ring
    ctx.strokeStyle = "rgba(241,232,214,0.18)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.stroke();
    // north indicator (rotates with heading)
    const nx = cx + Math.sin(yaw) * (R - 9);
    const ny = cy - Math.cos(yaw) * (R - 9);
    ctx.fillStyle = "#d4a45c";
    ctx.font = "bold 13px Bahnschrift, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("N", nx, ny);
  }
}
