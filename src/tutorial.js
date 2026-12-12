import { FishingMode } from "./modes/fishing.js";
import { SAIL_DISTANCE, tutorialCoach } from "./ui-copy.js";

// Teaches select → sail → fish → fish market → sell.
// Fishing rules stay in FishingMode; this class only sequences the lesson.
export class TutorialMode {
  constructor(game) {
    this.game = game;
    this.id = "tutorial";
    this.fishing = new FishingMode(game);
    this.stepId = "sail";
    this.sailed = 0;
    this.lastX = 0;
    this.lastZ = 0;
    this.done = false;
    this.pendingDone = false;
  }

  get controlsLocked() {
    return this.fishing.controlsLocked === true;
  }

  start() {
    this.fishing.start();
    const boat = this.game.playerBoat;
    this.lastX = boat.x;
    this.lastZ = boat.z;
    this.sailed = 0;
    this.stepId = "sail";
    this.done = false;
    this.pendingDone = false;
    this.game.hud.setKicker("tutorial");
    this.present();
  }

  getMaxKnots() {
    return this.fishing.getMaxKnots();
  }

  toggleNet() {
    return this.fishing.toggleNet();
  }

  update(dt) {
    this.trackSail();
    this.fishing.update(dt);
    if (this.done) return;
    this.advance();
    if (!this.done && !this.pendingDone) this.present();
  }

  trackSail() {
    if (this.done || this.stepId !== "sail") return;
    const boat = this.game.playerBoat;
    if (!boat) return;
    this.sailed += Math.hypot(boat.x - this.lastX, boat.z - this.lastZ);
    this.lastX = boat.x;
    this.lastZ = boat.z;
  }

  advance() {
    if (this.pendingDone) {
      if (!this.game.hud.isModalOpen()) this.complete();
      return;
    }
    if (this.stepId === "sail" && this.sailed >= SAIL_DISTANCE) this.stepId = "fish";
    if (this.stepId === "fish" && this.fishing.hold.length > 0) this.stepId = "market";
    if (this.stepId === "market" && this.fishing.nearestMarket()) this.stepId = "sell";
    if (this.stepId === "sell" && this.fishing.tradedMarket) this.pendingDone = true;
    if (this.pendingDone && !this.game.hud.isModalOpen()) this.complete();
  }

  present() {
    const view = tutorialCoach(this.stepId);
    if (this.stepId === "sail") {
      const travelled = Math.min(SAIL_DISTANCE, Math.round(this.sailed));
      view.body = `${view.body}（${travelled} / ${SAIL_DISTANCE} m）`;
    }
    if (this.stepId === "market" || this.stepId === "sell") {
      const guide = this.fishing.guideMarket();
      if (guide) view.body = `${view.body} 目前${guide.market.short} ${Math.round(guide.dist)} m。`;
    }
    this.game.hud.showCoach(view);
    this.game.hud.setObjective(`教學 · ${view.title}`);
    this.game.hud.setCue(view.cue);
  }

  complete() {
    if (this.done) return;
    this.done = true;
    this.game.hud.clearCoach();
    this.game.hud.setObjective("教學完成");
    this.game.hud.setCue(null);
    this.game.hud.showModal({
      kicker: "港灣領航",
      title: "教學完成",
      body: "<p>你已經選船、航行、捕魚、抵達魚市場，並賣出漁獲。</p>",
      actions: [
        { label: "繼續這趟航程", value: "stay", primary: true },
        { label: "回到主選單", value: "menu", cancel: true },
      ],
      onAction: (value) => {
        if (value === "menu") this.game.toMenu();
      },
    });
  }

  dispose() {
    this.fishing.dispose();
    this.game.hud.clearCoach();
  }
}
