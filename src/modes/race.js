import * as THREE from "three";
import { RACE, RACE_ROSTER, VESSELS } from "../config.js";
import { clamp, formatDuration, trackPoint } from "../rules.js";
import { Boat } from "../boats.js";
import { avoidance } from "../collisions.js";

function shuffle(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export class RaceMode {
  constructor(game) {
    this.game = game;
    this.id = "race";
    this.state = "countdown";
    this.countdown = RACE.countdownSeconds;
    this.goTimer = 0;
    this.raceTime = 0;
    this.playerGate = 0;
    this.playerLap = 1;
    this.playerFinished = false;
    this.playerFinishTime = 0;
    this.playerPlace = 1;
    this.item = null;
    this.boostTimer = 0;
    this.fogTimer = 0;
    this.lastBeep = null;
    this.bots = [];
    this.controlsLocked = true;
    this.lastHudAt = 0;
    this.resultShown = false;
  }

  gridFor(slot) {
    const p = trackPoint(0);
    const ahead = trackPoint(1);
    const behind = trackPoint(RACE.gates - 1);
    // Face along the course at the start gate.
    const yaw = Math.atan2(ahead.x - behind.x, ahead.z - behind.z);
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const sx = -fz;
    const sz = fx;
    const s = RACE.grid[slot] || RACE.grid[RACE.grid.length - 1];
    return {
      x: p.x - fx * s.back + sx * s.lateral,
      z: p.z - fz * s.back + sz * s.lateral,
      yaw,
    };
  }

  buildArrow() {
    if (this.arrow) return;
    const shape = new THREE.Shape();
    shape.moveTo(0, 3.2);
    shape.lineTo(2.4, 0);
    shape.lineTo(0.9, 0);
    shape.lineTo(0.9, -2.6);
    shape.lineTo(-0.9, -2.6);
    shape.lineTo(-0.9, 0);
    shape.lineTo(-2.4, 0);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.5, bevelEnabled: false });
    // Lay the arrow flat with its tip along +Z.
    geo.rotateX(Math.PI / 2);
    geo.translate(0, 0.25, 0);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffd36a, transparent: true, opacity: 0.85, depthWrite: false });
    this.arrow = new THREE.Mesh(geo, mat);
    this.arrow.rotation.order = "YXZ";
    this.arrow.scale.setScalar(1.5);
    this.arrow.renderOrder = 6;
    this.game.scene.add(this.arrow);
  }

  updateArrow(dt) {
    if (!this.arrow) return;
    const boat = this.game.playerBoat;
    const gate = this.game.world.gates[this.playerGate];
    const show = !!gate && !this.playerFinished;
    this.arrow.visible = show;
    if (!show) return;
    const t = performance.now() / 1000;
    const bearing = Math.atan2(gate.x - boat.x, gate.z - boat.z);
    const ahead = boat.spec.length * 0.5 + 9;
    this.arrow.position.set(
      boat.x + Math.sin(boat.yaw) * ahead,
      boat.spec.height + 3 + Math.sin(t * 3) * 0.35,
      boat.z + Math.cos(boat.yaw) * ahead,
    );
    this.arrow.rotation.y = bearing;
    // Tip up so the chase camera sees the face, not the edge.
    this.arrow.rotation.x = -0.75;
    this.arrow.material.color.set(this.playerGate === 0 ? 0xffd36a : 0x76e2d4);
  }

  start() {
    const game = this.game;
    game.world.setMode("race");
    game.world.setTrafficPaused(true);
    game.world.setTrafficVisible(false);
    game.world.setRaceCourseVisible(true);
    game.world.setRaceGate(0);
    game.cameraMode = "chase";
    game.hud.setKicker("race");
    game.hud.setObjective(`HARBOUR GP · ${RACE.laps} 圈 · 依序通過 ${RACE.gates} 個閘門`);
    game.hud.setRadio("HARBOUR GP：3 圈，6 艘真船。問號箱可取得加速或濃霧。");
    game.hud.setCountdown(3);
    game.hud.setFog(false);
    game.hud.setCue(null);
    this.state = "countdown";
    this.countdown = RACE.countdownSeconds;
    this.goTimer = 0;
    this.raceTime = 0;
    this.playerGate = 0;
    this.playerLap = 1;
    this.playerFinished = false;
    this.playerFinishTime = 0;
    this.playerPlace = 1;
    this.item = null;
    this.boostTimer = 0;
    this.fogTimer = 0;
    this.lastBeep = null;
    this.controlsLocked = true;
    this.resultShown = false;
    this.lastHudAt = 0;
    const grid = this.gridFor(RACE.playerSlot);
    game.playerBoat.reset(grid.x, grid.z, grid.yaw);
    game.playerBoat.setNight(game.world.night);
    this.spawnBots();
    this.resetCrates();
    this.buildArrow();
    this.updateArrow(0);
    this.updateHud();
  }

  resetCrates() {
    for (const c of this.game.world.crates) {
      c.active = true;
      c.cooldown = 0;
      c.mesh.visible = true;
    }
  }

  spawnBots() {
    this.clearBots();
    const playerKey = this.game.playerBoat.key;
    const pool = shuffle(RACE_ROSTER.filter((k) => k !== playerKey && this.game.assets.boat(k)));
    const slots = RACE.grid.map((_, i) => i).filter((i) => i !== RACE.playerSlot);
    const count = Math.min(RACE.bots, pool.length, slots.length);
    for (let i = 0; i < count; i += 1) {
      const key = pool[i];
      const grid = this.gridFor(slots[i]);
      try {
        const boat = new Boat(this.game.assets, key, { x: grid.x, z: grid.z, yaw: grid.yaw });
        boat.attach(this.game.scene);
        boat.setNight(this.game.world.night);
        this.bots.push({
          boat,
          key,
          name: VESSELS[key].short,
          gate: 0,
          lap: 1,
          finished: false,
          finishTime: 0,
          // Each bot keeps its own racing line so they do not stack on the same point.
          lineOffset: (i - (count - 1) / 2) * 4.5,
          skill: 0.9 + i * 0.018,
          pace: 1,
        });
      } catch (error) {
        console.warn("Race bot failed", key, error);
      }
    }
    this.game.world.setRaceBoats(this.bots.map((b) => b.boat));
  }

  clearBots() {
    for (const bot of this.bots) bot.boat.dispose();
    this.bots = [];
    this.game.world.setRaceBoats([]);
  }

  getMaxKnots() {
    return RACE.speedKnots + (this.boostTimer > 0 ? 13 : 0);
  }

  isBoosting() {
    return this.boostTimer > 0;
  }

  useItem() {
    if (!this.item || this.state !== "racing") return;
    const game = this.game;
    if (this.item === "boost") {
      this.boostTimer = 5.2;
      game.hud.toast("加速！", "good");
      game.audio.success();
    } else if (this.item === "fog") {
      this.fogTimer = 6.5;
      game.hud.toast("濃霧已施放：對手視線受阻，航速下降", "good");
      game.audio.success();
    }
    this.item = null;
    this.updateHud();
  }

  update(dt) {
    const game = this.game;
    const boat = game.playerBoat;

    if (this.state === "countdown") {
      this.countdown -= dt;
      const number = Math.min(3, Math.max(0, Math.ceil(this.countdown)));
      if (number !== this.lastBeep) {
        this.lastBeep = number;
        game.hud.setCountdown(number);
        game.audio.countdown(number);
      }
      game.hud.setSpeed(0, 0, "RACE · FORMATION", false);
      game.hud.setHeading(boat.yaw);
      game.hud.drawRadar(this.radarPayload());
      this.updateArrow(dt);
      if (this.countdown <= 0) {
        this.state = "racing";
        this.controlsLocked = false;
        this.goTimer = 1.0;
        game.hud.setCountdown("GO");
        game.audio.countdown(0);
      }
      this.updateHud();
      return;
    }

    if (this.goTimer > 0) {
      this.goTimer -= dt;
      if (this.goTimer <= 0) game.hud.setCountdown(null);
    }

    if (this.state === "racing") {
      this.raceTime += dt;
      this.raceTime = Math.min(this.raceTime, 9999);
      this.boostTimer = Math.max(0, this.boostTimer - dt);
      if (this.fogTimer > 0) {
        this.fogTimer = Math.max(0, this.fogTimer - dt);
        if (this.fogTimer <= 0) game.hud.setFog(false);
      }
      this.updatePlayerGate();
      this.updateCrates(dt);
      this.updateBots(dt);
    }

    const speed = Math.abs(boat.knots);
    const speedLabel = this.boostTimer > 0
      ? "RACE · BOOST"
      : this.fogTimer > 0
        ? "RACE · FOG ACTIVE"
        : "RACE · 32 KN";
    game.hud.setSpeed(speed, boat.throttle, speedLabel, false);
    game.hud.setHeading(boat.yaw);
    game.hud.setCoins(game.coins);
    game.hud.drawRadar(this.radarPayload());
    this.updateArrow(dt);
    this.updateHud();
  }

  updatePlayerGate() {
    if (this.playerFinished) return;
    const game = this.game;
    const gate = game.world.gates[this.playerGate];
    if (!gate) return;
    const boat = game.playerBoat;
    const distance = Math.hypot(boat.x - gate.x, boat.z - gate.z);
    if (distance < RACE.gateTrigger) {
      this.playerGate += 1;
      game.audio.click();
      if (this.playerGate >= RACE.gates) {
        this.playerGate = 0;
        this.playerLap += 1;
        if (this.playerLap > RACE.laps) {
          this.finishPlayer();
          return;
        }
        game.world.setRaceGate(0);
        game.hud.toast(`第 ${this.playerLap} 圈開始`, "info");
        game.audio.success();
      } else {
        game.world.setRaceGate(this.playerGate);
        game.audio.click();
      }
    }
  }

  updateCrates(dt) {
    const game = this.game;
    const boat = game.playerBoat;
    for (const c of game.world.crates) {
      if (!c.active) {
        c.cooldown = Math.max(0, c.cooldown - dt);
        if (c.cooldown <= 0) {
          c.active = true;
          c.mesh.visible = true;
        }
        continue;
      }
      if (this.item) continue;
      const distance = Math.hypot(boat.x - c.mesh.position.x, boat.z - c.mesh.position.z);
      if (distance < 15) {
        this.item = Math.random() < 0.66 ? "boost" : "fog";
        c.active = false;
        c.cooldown = 7;
        c.mesh.visible = false;
        game.audio.coin();
        game.hud.toast(`取得道具：${this.item === "boost" ? "加速" : "濃霧"} · 按 E 使用`, "good");
        this.updateHud();
      }
    }
  }

  updateBots(dt) {
    const time = this.game.time ?? performance.now() / 1000;
    const racers = [this.game.playerBoat, ...this.bots.map((b) => b.boat)];
    const playerTotal = this.playerProgress() + this.gateFraction();
    for (const bot of this.bots) {
      if (bot.finished) {
        // Cruise slowly past the line instead of freezing in place.
        bot.boat.update(dt, { throttle: 0, steer: 0, time });
        continue;
      }
      const p = trackPoint(bot.gate);
      const rx = p.x - RACE.centerX;
      const rz = p.z - RACE.centerZ;
      const rlen = Math.hypot(rx, rz) || 1;
      const tx = p.x + (rx / rlen) * bot.lineOffset;
      const tz = p.z + (rz / rlen) * bot.lineOffset;

      // Rubber band: bots far ahead ease off, bots far behind push a little harder.
      const lead = this.botProgress(bot) + this.botFraction(bot) - playerTotal;
      const targetPace = lead > 0 ? clamp(1 - (lead - 0.6) * 0.07, 0.8, 1) : clamp(1 + (-lead - 1) * 0.03, 1, 1.06);
      bot.pace += (targetPace - bot.pace) * Math.min(1, dt * 0.8);

      const avoid = avoidance(bot.boat, racers, { margin: 3, lookSeconds: 1.6, minLook: 14 });
      const fogSlow = this.fogTimer > 0 ? 0.72 : 1;
      const fogDrift = this.fogTimer > 0 ? Math.sin(time * 2.4 + bot.lineOffset) * 0.25 : 0;
      bot.boat.steerTo(tx, tz, dt, {
        throttle: 1,
        maxKnots: RACE.speedKnots * bot.skill * bot.pace * fogSlow,
        arriveRadius: 4,
        time,
        colliders: this.game.world.colliders,
        avoidSteer: avoid.steer * 0.7 + fogDrift,
        avoidThrottle: Math.max(0.55, avoid.throttle),
      });
      const dist = Math.hypot(bot.boat.x - p.x, bot.boat.z - p.z);
      if (dist < RACE.gateTrigger) {
        bot.gate += 1;
        if (bot.gate >= RACE.gates) {
          bot.gate = 0;
          bot.lap += 1;
          if (bot.lap > RACE.laps) {
            bot.finished = true;
            bot.finishTime = this.raceTime;
          }
        }
      }
    }
  }

  botProgress(bot) {
    if (bot.finished) return RACE.laps * RACE.gates + 10;
    return (bot.lap - 1) * RACE.gates + bot.gate;
  }

  playerProgress() {
    if (this.playerFinished) return RACE.laps * RACE.gates + 10;
    return (this.playerLap - 1) * RACE.gates + this.playerGate;
  }

  computePlace() {
    if (this.playerFinished) {
      const ahead = this.bots.filter((b) => b.finished && b.finishTime < this.playerFinishTime).length;
      return 1 + ahead;
    }
    const p = this.playerProgress() + this.gateFraction();
    let place = 1;
    for (const b of this.bots) {
      if (b.finished) { place += 1; continue; }
      if (this.botProgress(b) + this.botFraction(b) > p) place += 1;
    }
    return place;
  }

  gateFraction() {
    const gate = this.game.world.gates[this.playerGate];
    if (!gate) return 0;
    const boat = this.game.playerBoat;
    const d = Math.hypot(boat.x - gate.x, boat.z - gate.z);
    return clamp(1 - d / 260, 0, 1);
  }

  botFraction(bot) {
    const p = trackPoint(bot.gate);
    const d = Math.hypot(bot.boat.x - p.x, bot.boat.z - p.z);
    return clamp(1 - d / 260, 0, 1);
  }

  updateHud() {
    const place = this.computePlace();
    this.playerPlace = place;
    const gate = this.game.world.gates[this.playerGate];
    const dist = gate ? Math.hypot(this.game.playerBoat.x - gate.x, this.game.playerBoat.z - gate.z) : 0;
    const totalProgress = ((this.playerLap - 1) + (this.playerGate / RACE.gates)) / RACE.laps;
    let gap = "";
    const racing = this.bots.filter((b) => !b.finished);
    if (racing.length && !this.playerFinished) {
      const mine = this.playerProgress() + this.gateFraction();
      const totals = racing.map((b) => this.botProgress(b) + this.botFraction(b));
      // Roughly 150 m of course between consecutive gates.
      if (place === 1) gap = `領先 ${Math.round((mine - Math.max(...totals)) * 150)} m`;
      else {
        const ahead = totals.filter((t) => t > mine);
        if (ahead.length) gap = `前船 ${Math.round((Math.min(...ahead) - mine) * 150)} m`;
      }
    }
    this.game.hud.setRace({
      place,
      total: 1 + this.bots.length,
      lap: Math.min(this.playerLap, RACE.laps),
      laps: RACE.laps,
      item: this.item,
      gap,
      progress: totalProgress,
      nextGate: this.playerFinished ? null : dist,
      gateIndex: this.playerGate,
      gates: RACE.gates,
    });
  }

  finishPlayer() {
    this.playerFinished = true;
    this.playerFinishTime = this.raceTime;
    this.state = "finished";
    this.controlsLocked = true;
    this.playerPlace = this.computePlace();
    this.updateHud();
    this.showResult();
  }

  showResult() {
    if (this.resultShown) return;
    this.resultShown = true;
    const game = this.game;
    const place = this.playerPlace;
    const coins = RACE.finishCoins[Math.min(place - 1, RACE.finishCoins.length - 1)] || 20;
    game.addCoins(coins, true);
    game.audio.success();
    game.recordRace(place, this.playerFinishTime);
    game.hud.setRadio(`HARBOUR GP：完賽，第 ${place} 名。`);
    game.hud.setCountdown(null);
    game.hud.setFog(false);

    const rows = [
      { name: "你", time: this.playerFinishTime, you: true, finished: true },
      ...this.bots.map((b) => ({
        name: b.name,
        time: b.finished ? b.finishTime : null,
        progress: this.botProgress(b),
        finished: b.finished,
      })),
    ].sort((a, b) => {
      if (a.finished && b.finished) return a.time - b.time;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return (b.progress || 0) - (a.progress || 0);
    });
    const rowsHtml = rows.map((r, i) => `
      <div class="receipt__row"><span>${i + 1}. ${r.name}${r.you ? " · 你" : ""}</span><b class="${r.you ? "accent" : ""}">${r.finished ? formatDuration(r.time) : "未完賽"}</b></div>
    `).join("");

    const body = `
      <div class="mp-big" style="margin-bottom:4px"><b><span class="grade-badge">${place}</span>${place === 1 ? "冠軍" : place === 2 ? "亞軍" : place === 3 ? "季軍" : `${place} 名`}</b><span>用時 ${formatDuration(this.playerFinishTime)}</span></div>
      <div class="receipt">
        <div class="receipt__row"><span>賽程</span><b>${RACE.laps} 圈 · ${RACE.gates} 閘門</b></div>
        <div class="receipt__row"><span>船隻</span><b>${VESSELS[game.playerBoat.key].short}</b></div>
        <div class="receipt__row"><span>獎勵</span><b class="good">+${coins} coins</b></div>
        ${rowsHtml}
      </div>
    `;
    game.hud.showModal({
      kicker: "HARBOUR GP · FINISH",
      title: place === 1 ? "維港冠軍" : `第 ${place} 名`,
      body,
      actions: [
        { label: "再跑一場", value: "again", primary: true },
        { label: "回到主選單", value: "menu", cancel: true },
      ],
      onAction: (value) => {
        if (value === "again") game.restartMode();
        else game.toMenu();
      },
    });
  }

  radarPayload() {
    const boat = this.game.playerBoat;
    return {
      player: { x: boat.x, z: boat.z, yaw: boat.yaw },
      ai: this.bots.map((b) => ({ x: b.boat.x, z: b.boat.z })),
      markets: [],
      fish: [],
      gates: this.game.world.gates.map((g) => ({ x: g.x, z: g.z, index: g.index })),
      activeGate: this.playerGate,
      course: true,
    };
  }

  dispose() {
    const game = this.game;
    this.clearBots();
    if (this.arrow) {
      this.arrow.removeFromParent();
      this.arrow.geometry.dispose();
      this.arrow.material.dispose();
      this.arrow = null;
    }
    game.world.setRaceCourseVisible(false);
    game.world.setTrafficPaused(false);
    game.world.setTrafficVisible(true);
    game.hud.setCountdown(null);
    game.hud.setFog(false);
    game.hud.setCue(null);
    for (const c of game.world.crates) c.mesh.visible = false;
  }
}
