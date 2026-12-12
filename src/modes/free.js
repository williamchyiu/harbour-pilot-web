import { TIME_PRESETS, WORLD } from "../config.js";

export class FreeMode {
  constructor(game) {
    this.game = game;
    this.id = "free";
    this.controlsLocked = false;
    this.elapsed = 0;
  }

  start() {
    const game = this.game;
    game.world.setMode("free");
    game.world.setTrafficPaused(false);
    game.world.setTrafficVisible(true);
    game.cameraMode = "chase";
    game.playerBoat.reset(-40, -20, Math.PI / 2);
    game.playerBoat.setNight(game.world.night);
    this.elapsed = 0;
    this.controlsLocked = false;
    game.hud.setKicker("free");
    game.hud.setObjective("自由巡航 · 維多利亞港");
    game.hud.setRadio("自由巡航：沒有任務，沒有時限。C 切換視角，右上角或 T 切換日間／黃昏／夜晚。");
    game.hud.setCue(null);
    game.hud.setCountdown(null);
    game.hud.setFog(false);
    game.hud.setFree({
      spec: game.playerBoat.spec,
      zone: "維多利亞港",
      timeLabel: TIME_PRESETS[game.timePreset]?.label || "黃昏",
    });
  }

  getMaxKnots() {
    return Math.min(this.game.playerBoat.spec.maxKnots, WORLD.openSeaSpeedKnots);
  }

  update(dt) {
    const game = this.game;
    const boat = game.playerBoat;
    this.elapsed += dt;
    const speed = Math.abs(boat.knots);
    game.hud.setObjective(`自由巡航 · ${boat.spec.name}`);
    game.hud.setSpeed(speed, boat.throttle, `FREE PATROL · ${Math.round(this.getMaxKnots())} KN`, false);
    game.hud.setHeading(boat.yaw);
    game.hud.setCoins(game.coins);
    game.hud.setFree({
      spec: boat.spec,
      zone: "維多利亞港",
      timeLabel: TIME_PRESETS[game.timePreset]?.label || "黃昏",
    });
    game.hud.drawRadar({
      player: { x: boat.x, z: boat.z, yaw: boat.yaw },
      ai: game.world.traffic.map((t) => ({ x: t.boat.x, z: t.boat.z })),
      markets: Object.values(WORLD.markets),
      fish: [],
      gates: [],
      waypoint: null,
    });
  }

  toggleNet() { /* no net in free patrol */ }
  useItem() { /* no items in free patrol */ }

  dispose() {
    this.game.hud.setCue(null);
  }
}
