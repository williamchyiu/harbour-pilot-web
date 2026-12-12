// Harbour GP racer AI. Pure logic: reads hull state, returns { throttle, steer, maxKnots }.
// The AI drives through the same stepBoat() physics as players, so it brakes with the
// same reverse thrust and turns with the same rudder. server/sim.py mirrors this file.

import RACE_DATA from "../data/race-data.js";
import { avoidance, LAYERS } from "./physics.js";
import { nearestIndex } from "./track.js";

const K = RACE_DATA.physics.knotsToMps;
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const lerp = (a, b, t) => a + (b - a) * clamp(t, 0, 1);
const damp = (current, target, lambda, dt) => lerp(current, target, 1 - Math.exp(-lambda * dt));

function angleDifference(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function difficultyTier(id) {
  return RACE_DATA.difficulty[id] || RACE_DATA.difficulty.pro;
}

/**
 * Target speed (knots) at every racing-line sample for one hull: the corner limit from the
 * hull's rudder authority, then a backward pass so the boat starts braking early enough.
 */
export function speedProfile(track, spec, tier, capKnots) {
  const { N, lx, lz, kappa } = track;
  const vCap = capKnots * tier.pace * K;
  const omegaMax = spec.turn * 0.66 * 0.82 * tier.corner;
  const v = new Float64Array(N);
  for (let i = 0; i < N; i += 1) {
    const k = Math.max(kappa[i], 1e-4);
    v[i] = Math.min(vCap, omegaMax / k);
  }
  const brake = (spec.accel * 0.58 + 0.12 + 0.055 * capKnots) * K * 0.8;
  for (let pass = 0; pass < 2; pass += 1) {
    for (let i = N - 1; i >= 0; i -= 1) {
      const j = (i + 1) % N;
      const d = Math.hypot(lx[j] - lx[i], lz[j] - lz[i]);
      const limit = Math.sqrt(v[j] * v[j] + 2 * brake * d);
      if (limit < v[i]) v[i] = limit;
    }
  }
  for (let i = 0; i < N; i += 1) v[i] /= K;
  return v;
}

export class RacerAI {
  constructor({ track, spec, tier, rng, capKnots, id = "" }) {
    this.track = track;
    this.spec = spec;
    this.tier = tier;
    this.rng = rng;
    this.id = id;
    this.capKnots = capKnots;
    this.pace = tier.pace * (1 + (rng() - 0.5) * tier.spread);
    this.profile = speedProfile(track, spec, { ...tier, pace: this.pace }, capKnots);
    this.phase = rng() * Math.PI * 2;
    this.idx = -1;
    this.lat = 0;
    this.mode = "line";
    this.targetLat = 0;
    this.modeTimer = 0;
    this.decided = null;
    this.mistake = 0;
    this.mistakeSide = 1;
    this.stuck = 0;
    this.recover = 0;
    this.thr = 0;
    this.st = 0;
    this.t = 0;
    this.paceScale = 1;
  }

  reset(boat) {
    this.idx = nearestIndex(this.track, boat.x, boat.z, -1);
    const tr = this.track;
    this.lat = (boat.x - tr.cx[this.idx]) * tr.nx[this.idx] + (boat.z - tr.cz[this.idx]) * tr.nz[this.idx];
  }

  /** `racers` are all hulls in the race (including this one). */
  think(dt, boat, racers, { racing = true } = {}) {
    const tr = this.track;
    const tier = this.tier;
    const N = tr.N;
    this.t += dt;
    if (this.idx < 0) this.reset(boat);
    this.idx = nearestIndex(tr, boat.x, boat.z, this.idx, 24);
    const i0 = this.idx;
    const v = boat.speed;
    const lim = Math.max(0, tr.halfWidth - boat.spec.width * 0.5 - 1.5);
    const myLat = (boat.x - tr.cx[i0]) * tr.nx[i0] + (boat.z - tr.cz[i0]) * tr.nz[i0];

    // Who is directly ahead in our lane?
    let blocker = null;
    let blockerAlong = Infinity;
    let blockerLat = 0;
    for (const o of racers) {
      if (o === boat || o.layer === LAYERS.GHOST) continue;
      const rx = o.x - boat.x;
      const rz = o.z - boat.z;
      const along = rx * tr.tx[i0] + rz * tr.tz[i0];
      if (along <= 0 || along > 70) continue;
      const oLat = (o.x - tr.cx[i0]) * tr.nx[i0] + (o.z - tr.cz[i0]) * tr.nz[i0];
      const lane = (boat.spec.width + o.spec.width) * 0.5 + 3;
      if (Math.abs(oLat - myLat) > lane) continue;
      if (along < blockerAlong) {
        blocker = o;
        blockerAlong = along;
        blockerLat = oLat;
      }
    }

    const look = Math.max(3, Math.round((14 + Math.max(0, v) * K * 0.9) / tr.ds));
    const ti = (i0 + look) % N;
    const lead = Math.max(1, Math.round((Math.max(0, v) * K * tier.reaction) / tr.ds) + 1);
    let desired = this.profile[(i0 + lead) % N] * this.paceScale;

    if (this.mode === "overtake") {
      this.modeTimer += dt;
      if (!blocker || this.modeTimer > 6) this.mode = "line";
    }
    if (this.mode === "line" && blocker && this.decided !== blocker) {
      this.decided = blocker;
      const closing = blocker.speed < desired - 0.5 || blockerAlong < 30;
      if (closing && this.rng() < tier.overtake) {
        const gap = (boat.spec.width + blocker.spec.width) * 0.5 + 4;
        const roomPos = lim - (blockerLat + gap);
        const roomNeg = (blockerLat - gap) + lim;
        if (Math.max(roomPos, roomNeg) >= 0) {
          const side = roomPos >= roomNeg ? 1 : -1;
          this.targetLat = clamp(blockerLat + side * gap, -lim, lim);
          this.mode = "overtake";
          this.modeTimer = 0;
        }
      }
    }
    if (!blocker) this.decided = null;

    if (this.mistake <= 0 && tier.mistakeRate > 0 && racing && this.rng() < tier.mistakeRate * dt) {
      this.mistake = 1.5;
      this.mistakeSide = tr.lineOffset[ti] >= 0 ? -1 : 1;
    }
    let wanted = this.mode === "overtake"
      ? this.targetLat
      : tr.lineOffset[ti] + tier.lineNoise * Math.sin(this.phase + this.t * 0.4);
    if (this.mistake > 0) {
      this.mistake -= dt;
      wanted += this.mistakeSide * tr.halfWidth * 0.4;
      desired *= 0.92;
    }
    wanted = clamp(wanted, -lim, lim);
    const step = tier.lateralRate * dt;
    this.lat += clamp(wanted - this.lat, -step, step);

    if (blocker && this.mode !== "overtake" && blockerAlong < 18 + boat.spec.length) {
      desired = Math.min(desired, Math.max(4, blocker.speed - 0.5));
    }

    const tx = tr.cx[ti] + tr.nx[ti] * this.lat;
    const tz = tr.cz[ti] + tr.nz[ti] * this.lat;
    const diff = angleDifference(Math.atan2(tx - boat.x, tz - boat.z), boat.yaw);
    const avoid = avoidance(boat, racers, { margin: 3, lookSeconds: 1.6, minLook: 14 });
    let steer = clamp(-diff * 1.9 + avoid.steer * 0.7, -1, 1);
    let throttle = clamp((desired - v) * 0.5 + (desired >= v ? 0.35 : 0), -1, 1);
    if (avoid.throttle < 1) throttle = Math.min(throttle, avoid.throttle * 2 - 1);

    if (racing && v < 2) this.stuck += dt;
    else this.stuck = 0;
    if (this.stuck > 2 && this.recover <= 0) {
      this.recover = 1.4;
      this.stuck = 0;
    }
    if (this.recover > 0) {
      this.recover -= dt;
      throttle = -1;
      steer = diff > 0 ? 1 : -1;
    }
    if (!racing) {
      throttle = 0;
      steer = 0;
    }
    const lambda = 1 / Math.max(0.03, tier.reaction);
    this.thr = damp(this.thr, throttle, lambda, dt);
    this.st = damp(this.st, steer, lambda, dt);
    return { throttle: this.thr, steer: this.st, maxKnots: this.capKnots * this.pace * this.paceScale };
  }
}
