// Small WebAudio sound design: no files, just oscillators and noise.
import { LEGACY_STORAGE_PREFIX, STORAGE_PREFIX } from "./config.js";

export class Audio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.engine = null;
    this.ambient = null;
    this.muted = false;
    try {
      const own = localStorage.getItem(`${STORAGE_PREFIX}muted`);
      this.muted = (own !== null ? own : localStorage.getItem(`${LEGACY_STORAGE_PREFIX}muted`)) === "1";
    } catch {
      this.muted = false;
    }
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.75;
    this.master.connect(this.ctx.destination);
    this.startAmbient();
    this.startEngine();
  }

  startAmbient() {
    const ctx = this.ctx;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i += 1) {
      const white = Math.random() * 2 - 1;
      last = last * 0.985 + white * 0.015;
      data[i] = last * 3.2;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 460;
    filter.Q.value = 0.5;
    const gain = ctx.createGain();
    gain.gain.value = 0.035;
    src.connect(filter).connect(gain).connect(this.master);
    src.start();
    this.ambient = { src, gain, filter };
  }

  startEngine() {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.value = 42;
    const osc2 = ctx.createOscillator();
    osc2.type = "triangle";
    osc2.frequency.value = 63;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 280;
    filter.Q.value = 2;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(gain).connect(this.master);
    osc.start();
    osc2.start();
    this.engine = { osc, osc2, filter, gain };
  }

  setEngine(ratio, active) {
    if (!this.engine || !this.ctx) return;
    const t = this.ctx.currentTime;
    const r = Math.max(0, Math.min(1.2, ratio));
    const target = active ? 0.03 + r * 0.09 : 0;
    this.engine.gain.gain.setTargetAtTime(target, t, 0.15);
    this.engine.osc.frequency.setTargetAtTime(38 + r * 95, t, 0.2);
    this.engine.osc2.frequency.setTargetAtTime(57 + r * 145, t, 0.2);
    this.engine.filter.frequency.setTargetAtTime(240 + r * 650, t, 0.2);
  }

  tone(freq, duration, { type = "sine", gain = 0.12, delay = 0, slideTo = null } = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + duration);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + duration + 0.05);
  }

  click() {
    this.ensure();
    this.tone(520, 0.06, { type: "sine", gain: 0.05 });
  }

  horn() {
    this.ensure();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const freqs = [88, 110, 176];
    for (const f of freqs) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 1100;
      osc.type = "sawtooth";
      osc.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.075, t + 0.08);
      g.gain.setValueAtTime(0.075, t + 0.9);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.65);
      osc.connect(filter).connect(g).connect(this.master);
      osc.start(t);
      osc.stop(t + 1.7);
    }
  }

  warn() {
    this.ensure();
    this.tone(880, 0.12, { type: "square", gain: 0.035 });
    this.tone(660, 0.16, { type: "square", gain: 0.03, delay: 0.14 });
  }

  success() {
    this.ensure();
    this.tone(523.25, 0.16, { gain: 0.08 });
    this.tone(659.25, 0.18, { gain: 0.08, delay: 0.12 });
    this.tone(783.99, 0.34, { gain: 0.07, delay: 0.24 });
  }

  coin() {
    this.ensure();
    this.tone(1046.5, 0.08, { gain: 0.06 });
    this.tone(1318.5, 0.12, { gain: 0.05, delay: 0.06 });
  }

  splash() {
    this.ensure();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const buffer = this.ctx.createBuffer(1, this.ctx.sampleRate * 0.4, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (this.ctx.sampleRate * 0.09));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 1200;
    const g = this.ctx.createGain();
    g.gain.value = 0.16;
    src.connect(filter).connect(g).connect(this.master);
    src.start(t);
  }

  countdown(value) {
    this.ensure();
    if (value > 0) this.tone(440, 0.1, { type: "square", gain: 0.04 });
    else this.tone(880, 0.4, { type: "square", gain: 0.05 });
  }

  setMuted(muted) {
    this.muted = muted;
    try { localStorage.setItem(`${STORAGE_PREFIX}muted`, muted ? "1" : "0"); } catch { /* noop */ }
    if (this.master) this.master.gain.setTargetAtTime(muted ? 0 : 0.75, this.ctx.currentTime, 0.05);
  }

  toggleMuted() {
    this.setMuted(!this.muted);
    return this.muted;
  }
}

export const audio = new Audio();
