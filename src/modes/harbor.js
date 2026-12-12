import { WORLD } from "../config.js";
import { angleDifference, dockGrade, formatDuration } from "../rules.js";

export class HarborMode {
  constructor(game) {
    this.game = game;
    this.id = "harbor";
    this.destination = "B";
    this.elapsed = 0;
    this.violations = 0;
    this.collisions = 0;
    this.maxSpeed = 0;
    this.dockProgress = 0;
    this.dockLock = 3;
    this.completed = false;
    this.lastWarnAt = -10;
    this.lastApproachAt = -30;
    this.controlsLocked = false;
    this.cameraMode = "chase";
  }

  start() {
    const game = this.game;
    game.world.setMode("harbor");
    game.world.setTrafficPaused(false);
    game.world.setTrafficVisible(true);
    game.cameraMode = "chase";
    const a = WORLD.docks.A;
    game.playerBoat.reset(a.x, a.z - 22, 0);
    game.playerBoat.setNight(game.world.night);
    this.destination = "B";
    this.elapsed = 0;
    this.violations = 0;
    this.collisions = 0;
    this.maxSpeed = 0;
    this.dockProgress = 0;
    this.dockLock = 3;
    this.completed = false;
    this.controlsLocked = false;
    game.hud.setKicker("harbor");
    game.hud.setObjective("前往 PIER B 綠色泊位 · 保持 18 節以下");
    game.hud.setRadio("VTS：歡迎離港。港內限速 18 節，泊位前請降到 2 節以下。");
    game.hud.setCue("離開 PIER A，沿航道前往東岸");
    game.hud.setCountdown(null);
    game.hud.setFog(false);
    game.hud.setHarbor(this.harborState());
  }

  get berth() {
    return WORLD.docks[this.destination];
  }

  get axisYaw() {
    return this.berth.yaw;
  }

  alignmentDegrees() {
    const boat = this.game.playerBoat;
    const a = Math.abs(angleDifference(boat.yaw, this.axisYaw));
    const b = Math.abs(angleDifference(boat.yaw, this.axisYaw + Math.PI));
    return Math.min(a, b) * (180 / Math.PI);
  }

  distanceToBerth() {
    const boat = this.game.playerBoat;
    return Math.hypot(boat.x - this.berth.x, boat.z - this.berth.z);
  }

  getMaxKnots() {
    const boat = this.game.playerBoat;
    const inZone = Math.abs(boat.x) < 980 && boat.z > WORLD.southShoreZ && boat.z < WORLD.northShoreZ;
    return inZone ? WORLD.harborSpeedKnots : WORLD.openSeaSpeedKnots;
  }

  harborState() {
    const boat = this.game.playerBoat;
    const dist = this.distanceToBerth();
    const align = this.alignmentDegrees();
    const inZone = Math.abs(boat.x) < 980 && boat.z > WORLD.southShoreZ && boat.z < WORLD.northShoreZ;
    const overLimit = inZone && boat.knots > WORLD.harborSpeedKnots + 0.7;
    const hint = this.completed
      ? "靠泊完成。"
      : this.dockProgress > 0
        ? "保持位置，完成靠泊程序…"
        : dist < WORLD.berthRadius
          ? boat.knots < 2
            ? (align < 30 ? "保持位置，完成靠泊程序…" : "泊位內 — 請對準碼頭軸線。")
            : "泊位內 — 請降到 2 節以下。"
          : dist < 120
            ? "已接近泊位，請減速並對準綠色泊位。"
            : "沿浮標航道前往下一個泊位。";
    return {
      zone: inZone ? "港內" : "外海",
      berth: this.destination,
      distance: dist,
      align,
      dockProgress: this.dockProgress,
      hint,
      overLimit,
    };
  }

  update(dt) {
    const game = this.game;
    const boat = game.playerBoat;
    this.elapsed += dt;
    this.dockLock = Math.max(0, this.dockLock - dt);
    const inZone = Math.abs(boat.x) < 980 && boat.z > WORLD.southShoreZ && boat.z < WORLD.northShoreZ;
    const speed = Math.abs(boat.knots);
    if (inZone) this.maxSpeed = Math.max(this.maxSpeed, speed);
    const dist = this.distanceToBerth();
    const align = this.alignmentDegrees();
    const overLimit = inZone && speed > WORLD.harborSpeedKnots + 0.7;

    if (overLimit && this.elapsed - this.lastWarnAt > 3.2 && !this.completed) {
      this.lastWarnAt = this.elapsed;
      this.violations += 1;
      game.audio.warn();
      game.hud.toast(`超速：港內限速 18 節（目前 ${speed.toFixed(1)} 節）`, "bad");
      game.hud.setRadio("VTS：減速！港內限速 18 節。");
    }

    if (boat.consumeCollision()) {
      this.collisions += 1;
      game.audio.warn();
      game.hud.toast("碰撞警告：船體受損，注意碼頭與其他船隻。", "bad");
      game.hud.setRadio("VTS：偵測到碰撞。請減速並修正航向。");
    }

    if (dist < 120 && this.elapsed - this.lastApproachAt > 22 && !this.completed) {
      this.lastApproachAt = this.elapsed;
      game.hud.setRadio(`VTS：你已接近 PIER ${this.destination}，請減速、對準綠色泊位。`);
    }

    const inside = dist < WORLD.berthRadius;
    const slow = speed < 2.0;
    const aligned = align < 32;
    if (inside && slow && aligned && this.dockLock <= 0 && !this.completed) {
      this.dockProgress = Math.min(1, this.dockProgress + dt / 1.6);
      if (this.dockProgress >= 1) this.finishDock();
    } else {
      this.dockProgress = Math.max(0, this.dockProgress - dt * 0.75);
    }

    const state = this.harborState();
    game.hud.setObjective(
      `前往 PIER ${this.destination} 綠色泊位 · ${Math.round(dist)} m · ${inZone ? "港內 18 節" : "外海"}`,
    );
    game.hud.setHarbor(state);
    game.hud.setSpeed(speed, boat.throttle, inZone ? "HARBOUR · 18 KN LIMIT" : "OPEN SEA · FULL SPEED", overLimit);
    game.hud.setHeading(boat.yaw);
    game.hud.setCoins(game.coins);
    if (inside) {
      game.hud.setCue(slow ? (aligned ? "保持位置，靠泊程序中…" : "對準碼頭軸線") : "泊位內 — 降到 2 節以下");
    } else {
      game.hud.setCue(dist < 140 ? "接近泊位 — 減速、對準" : null);
    }

    const radar = {
      player: { x: boat.x, z: boat.z, yaw: boat.yaw },
      ai: game.world.traffic.map((t) => ({ x: t.boat.x, z: t.boat.z })),
      markets: Object.values(WORLD.markets),
      fish: [],
      gates: [],
      waypoint: { x: this.berth.x, z: this.berth.z },
    };
    game.hud.drawRadar(radar);
  }

  finishDock() {
    this.completed = true;
    this.controlsLocked = true;
    const game = this.game;
    const result = dockGrade({
      duration: this.elapsed,
      violations: this.violations,
      collisions: this.collisions,
      dockSpeed: Math.abs(game.playerBoat.knots),
      maxSpeed: this.maxSpeed,
      alignment: this.alignmentDegrees(),
    });
    game.addCoins(result.coins, true);
    game.audio.success();
    game.hud.setRadio(`VTS：PIER ${this.destination} 靠泊完成，評級 ${result.grade}。`);
    game.hud.toast(`靠泊完成：${result.grade} 級 · +${result.coins} coins`, "good");
    game.hud.setCue("靠泊完成");
    const next = this.destination === "B" ? "A" : "B";
    const body = `
      <div class="mp-big" style="margin-bottom:6px"><b><span class="grade-badge">${result.grade}</span>${result.score} 分</b><span>${this.destination} · ${formatDuration(this.elapsed)}</span></div>
      <div class="receipt">
        <div class="receipt__row"><span>靠泊用時</span><b>${formatDuration(this.elapsed)}</b></div>
        <div class="receipt__row"><span>超速違規</span><b>${this.violations}</b></div>
        <div class="receipt__row"><span>碰撞</span><b>${this.collisions}</b></div>
        <div class="receipt__row"><span>最高航速</span><b>${this.maxSpeed.toFixed(1)} kn</b></div>
        <div class="receipt__row"><span>獎勵</span><b class="good">+${result.coins} coins</b></div>
        <div class="receipt__row"><span>下一個泊位</span><b class="accent">PIER ${next}</b></div>
      </div>
    `;
    game.hud.showModal({
      kicker: "DOCKING COMPLETE · VTS",
      title: `PIER ${this.destination} · ${result.grade} 級靠泊`,
      body,
      actions: [
        { label: `接下一個泊位 · PIER ${next}`, value: "next", primary: true },
        { label: "回到主選單", value: "menu", cancel: true },
      ],
      onAction: (value) => {
        if (value === "next") {
          this.destination = next;
          this.elapsed = 0;
          this.violations = 0;
          this.collisions = 0;
          this.maxSpeed = 0;
          this.dockProgress = 0;
          this.dockLock = 3;
          this.completed = false;
          this.controlsLocked = false;
          game.hud.setRadio(`VTS：新航程，前往 PIER ${this.destination}。`);
          game.hud.setObjective(`前往 PIER ${this.destination} 綠色泊位`);
          game.hud.setCue(`離開 PIER ${this.destination === "A" ? "B" : "A"}，前往 PIER ${this.destination}`);
          game.hud.toast(`新航程：PIER ${this.destination}`, "info");
        } else {
          game.toMenu();
        }
      },
    });
  }

  dispose() {
    this.game.hud.setCue(null);
    this.game.hud.setCountdown(null);
    this.game.playerBoat.consumeCollision();
  }
}
