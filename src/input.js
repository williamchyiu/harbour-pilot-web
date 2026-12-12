import { KEYS } from "./config.js";
import { clamp } from "./rules.js";

export class Input {
  constructor() {
    this.keys = new Set();
    this.oneShots = new Set();
    this.touchKeys = new Set();
    this.touchThrottle = 0;
    this.touchSteer = 0;
    this.joystick = null;
    this.joystickActive = false;
    this.joystickPointer = null;

    this._onKeyDown = (event) => {
      if (event.repeat) return;
      const code = event.code;
      if (this._isDrivingKey(code)) event.preventDefault();
      this.keys.add(code);
      this.oneShots.add(code);
      if (code === "Escape") this.oneShots.add("Escape");
    };
    this._onKeyUp = (event) => {
      this.keys.delete(event.code);
    };
    this._onBlur = () => {
      this.keys.clear();
      this.touchKeys.clear();
      this.touchThrottle = 0;
      this.touchSteer = 0;
    };
    window.addEventListener("keydown", this._onKeyDown, { passive: false });
    window.addEventListener("keyup", this._onKeyUp);
    window.addEventListener("blur", this._onBlur);
    this.bindTouch();
  }

  _isDrivingKey(code) {
    return ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(code);
  }

  bindTouch() {
    const zone = document.getElementById("joystick");
    const knob = document.getElementById("joystickKnob");
    if (zone && knob) {
      this.joystick = { zone, knob, rect: null };
      const setKnob = (x, y) => {
        knob.style.transform = `translate(${x}px, ${y}px)`;
      };
      const start = (event) => {
        if (this.joystickActive) return;
        this.joystickActive = true;
        this.joystickPointer = event.pointerId;
        this.joystick.rect = zone.getBoundingClientRect();
        zone.setPointerCapture(event.pointerId);
        this.moveJoystick(event);
        event.preventDefault();
      };
      const move = (event) => {
        if (event.pointerId !== this.joystickPointer) return;
        this.moveJoystick(event);
        event.preventDefault();
      };
      const end = (event) => {
        if (event.pointerId !== this.joystickPointer) return;
        this.joystickActive = false;
        this.joystickPointer = null;
        this.touchThrottle = 0;
        this.touchSteer = 0;
        setKnob(0, 0);
        event.preventDefault();
      };
      zone.addEventListener("pointerdown", start);
      zone.addEventListener("pointermove", move);
      zone.addEventListener("pointerup", end);
      zone.addEventListener("pointercancel", end);
      zone.addEventListener("lostpointercapture", end);
      this._setKnob = setKnob;
    }

    document.querySelectorAll("[data-touch-key]").forEach((button) => {
      const code = button.dataset.touchKey;
      const press = (event) => {
        event.preventDefault();
        this.touchKeys.add(code);
        this.oneShots.add(code);
        button.classList.add("is-down");
      };
      const release = (event) => {
        event.preventDefault();
        this.touchKeys.delete(code);
        button.classList.remove("is-down");
      };
      button.addEventListener("pointerdown", press);
      button.addEventListener("pointerup", release);
      button.addEventListener("pointercancel", release);
      button.addEventListener("pointerleave", release);
    });
  }

  moveJoystick(event) {
    if (!this.joystick) return;
    let rect = this.joystick.rect;
    if (!rect) rect = this.joystick.zone.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const radius = rect.width * 0.42;
    let dx = event.clientX - cx;
    let dy = event.clientY - cy;
    const len = Math.hypot(dx, dy);
    if (len > radius) {
      dx = (dx / len) * radius;
      dy = (dy / len) * radius;
    }
    this._setKnob?.(dx, dy);
    this.touchSteer = clamp(dx / radius, -1, 1);
    this.touchThrottle = clamp(-dy / radius, -1, 1);
  }

  get throttle() {
    let value = this.touchThrottle;
    if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) value += 1;
    if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) value -= 1;
    return clamp(value, -1, 1);
  }

  get steer() {
    let value = this.touchSteer;
    if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) value += 1;
    if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) value -= 1;
    return clamp(value, -1, 1);
  }

  get boost() {
    return this.keys.has("ShiftLeft") || this.keys.has("ShiftRight");
  }

  pressed(codes) {
    const list = Array.isArray(codes) ? codes : [codes];
    return list.some((code) => this.oneShots.has(code) || this.touchKeys.has(code) && this.oneShots.has(code));
  }

  endFrame() {
    this.oneShots.clear();
    this.touchKeys.clear();
  }

  clear() {
    this.keys.clear();
    this.oneShots.clear();
    this.touchKeys.clear();
    this.touchThrottle = 0;
    this.touchSteer = 0;
    this._setKnob?.(0, 0);
  }
}
