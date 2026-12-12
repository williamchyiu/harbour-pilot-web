// Boat rigid-body physics on the water plane, shared by the client (single player and
// multiplayer prediction) and mirrored by server/sim.py. No DOM, no Three.js.
//
// A hull is a capsule: a keel segment along the bow axis plus a radius of half the beam.
// State per body: x, z, yaw, speed (knots along the bow), sway (m/s to starboard),
// omega (rad/s of yaw from impacts), throttle, steer.

import RACE_DATA from "../data/race-data.js";

const P = RACE_DATA.physics;
const K = P.knotsToMps;
export const LAYERS = RACE_DATA.collision.layers;

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const lerp = (a, b, t) => a + (b - a) * clamp(t, 0, 1);
const damp = (current, target, lambda, dt) => lerp(current, target, 1 - Math.exp(-lambda * dt));
const moveToward = (current, target, maxDelta) => (
  Math.abs(target - current) <= maxDelta ? target : current + Math.sign(target - current) * maxDelta
);

function buildMatrix(pairs) {
  const m = new Map();
  for (const [a, b] of pairs) {
    const la = LAYERS[a];
    const lb = LAYERS[b];
    m.set(la, (m.get(la) || 0) | lb);
    m.set(lb, (m.get(lb) || 0) | la);
  }
  return m;
}
const SOLID = buildMatrix(RACE_DATA.collision.solidPairs);
const SENSOR = buildMatrix(RACE_DATA.collision.sensorPairs);

export function collides(layerA, layerB) {
  return ((SOLID.get(layerA) || 0) & layerB) !== 0;
}

export function senses(layer) {
  return ((SENSOR.get(layer) || 0) & LAYERS.SENSOR) !== 0;
}

/** Adds the physics fields a hull needs. Safe to call again when the layer changes. */
export function initBody(body, spec, layer = LAYERS.PLAYER) {
  body.spec = body.spec || spec;
  body.layer = layer;
  body.hullRadius = spec.width * 0.5;
  body.hullHalf = Math.max(0, spec.length * 0.5 - body.hullRadius);
  body.mass = spec.length * spec.width * Math.max(0.5, spec.draft || 1);
  body.inertia = body.mass * (spec.length * spec.length + spec.width * spec.width) / 12;
  if (body.sway === undefined) body.sway = 0;
  if (body.omega === undefined) body.omega = 0;
  if (body.yawRate === undefined) body.yawRate = 0;
  if (body.kinematic === undefined) body.kinematic = false;
  if (body.collisionAt === undefined) body.collisionAt = -100;
  if (body.bumpAt === undefined) body.bumpAt = -100;
  body.prevX = body.x;
  body.prevZ = body.z;
  body.prevYaw = body.yaw;
  return body;
}

function wrapYaw(yaw) {
  return (yaw + Math.PI * 4) % (Math.PI * 2);
}

function pushOutOfStatics(b, statics, radius) {
  let hit = false;
  for (const c of statics) {
    const insideX = b.x > c.minX - radius && b.x < c.maxX + radius;
    const insideZ = b.z > c.minZ - radius && b.z < c.maxZ + radius;
    if (!insideX || !insideZ) continue;
    const dxLeft = b.x - (c.minX - radius);
    const dxRight = (c.maxX + radius) - b.x;
    const dzTop = b.z - (c.minZ - radius);
    const dzBottom = (c.maxZ + radius) - b.z;
    const min = Math.min(dxLeft, dxRight, dzTop, dzBottom);
    let nx = 0;
    let nz = 0;
    if (min === dxLeft) { b.x = c.minX - radius; nx = -1; }
    else if (min === dxRight) { b.x = c.maxX + radius; nx = 1; }
    else if (min === dzTop) { b.z = c.minZ - radius; nz = -1; }
    else { b.z = c.maxZ + radius; nz = 1; }
    reflect(b, nx, nz);
    hit = true;
  }
  return hit;
}

// Removes the velocity driving the hull into a wall with normal (nx, nz) and lets it slide.
function reflect(b, nx, nz) {
  const fx = Math.sin(b.yaw);
  const fz = Math.cos(b.yaw);
  const rx = -fz;
  const rz = fx;
  const v = b.speed * K;
  let vx = fx * v + rx * b.sway;
  let vz = fz * v + rz * b.sway;
  const vn = vx * nx + vz * nz;
  if (vn >= 0) return;
  vx -= (1 + P.staticRestitution) * vn * nx;
  vz -= (1 + P.staticRestitution) * vn * nz;
  const vt = vx * -nz + vz * nx;
  const keep = 0.85;
  const tnx = -nz;
  const tnz = nx;
  vx -= vt * (1 - keep) * tnx;
  vz -= vt * (1 - keep) * tnz;
  b.speed = (vx * fx + vz * fz) / K;
  b.sway = vx * rx + vz * rz;
}

/**
 * Advances one hull by dt. `controls` = { throttle, steer, maxKnots, boost }.
 * Long steps are split so a hull never moves more than half its radius per sub-step.
 * Returns true if it touched the shore or a pier.
 */
export function stepBoat(b, controls, dt, statics = [], { bounds = true, time = 0 } = {}) {
  const spec = b.spec;
  b.prevX = b.x;
  b.prevZ = b.z;
  b.prevYaw = b.yaw;
  b.time = time;
  const throttleTarget = clamp(controls.throttle ?? 0, -1, 1);
  b.throttle = damp(b.throttle, throttleTarget, 3.2, dt);
  b.steer = damp(b.steer, clamp(controls.steer ?? 0, -1, 1), 4.2, dt);

  const cap = Math.max(2, controls.maxKnots ?? spec.maxKnots);
  const accel = spec.accel * (controls.boost ? 1.35 : 1);
  if (b.throttle > 0.02) {
    if (b.speed < cap) b.speed = Math.min(cap, b.speed + b.throttle * accel * dt);
  } else if (b.throttle < -0.02) {
    b.speed += b.throttle * accel * 0.58 * dt;
  }
  const idleDrag = 0.12 + Math.abs(b.speed) * 0.055;
  b.speed = moveToward(b.speed, 0, idleDrag * dt);
  if (b.speed > cap) b.speed = damp(b.speed, cap, 1.4, dt);
  b.speed = Math.max(b.speed, -spec.reverseKnots);

  // Positive steer = starboard = decreasing yaw.
  const speedFactor = clamp(0.32 + Math.abs(b.speed) / 7, 0.32, 1);
  const highSpeedDamp = 1 - clamp(Math.abs(b.speed) / Math.max(1, cap), 0, 1) * 0.18;
  const reverseSign = b.speed < -0.2 ? -1 : 1;
  const steerRate = -b.steer * spec.turn * 0.66 * speedFactor * highSpeedDamp * reverseSign;
  b.yawRate = steerRate + b.omega;

  const travel = (Math.abs(b.speed) * K + Math.abs(b.sway)) * dt;
  const radius = Math.max(3, spec.width * 0.46);
  const steps = Math.min(P.ccdMaxSteps, Math.max(1, Math.ceil(travel / (radius * 0.5))));
  const h = dt / steps;
  const margin = Math.max(4, spec.width * 0.55);
  const solidStatic = collides(b.layer ?? LAYERS.PLAYER, LAYERS.STATIC);
  let hit = false;
  for (let s = 0; s < steps; s += 1) {
    b.yaw = wrapYaw(b.yaw + b.yawRate * h);
    const fx = Math.sin(b.yaw);
    const fz = Math.cos(b.yaw);
    const v = b.speed * K;
    b.x += (fx * v - fz * b.sway) * h;
    b.z += (fz * v + fx * b.sway) * h;
    if (bounds) {
      const B = P.bounds;
      if (b.x < B.minX + margin) { b.x = B.minX + margin; reflect(b, 1, 0); hit = true; }
      if (b.x > B.maxX - margin) { b.x = B.maxX - margin; reflect(b, -1, 0); hit = true; }
      if (b.z < B.minZ + margin) { b.z = B.minZ + margin; reflect(b, 0, 1); hit = true; }
      if (b.z > B.maxZ - margin) { b.z = B.maxZ - margin; reflect(b, 0, -1); hit = true; }
    }
    if (solidStatic && statics.length && pushOutOfStatics(b, statics, radius)) hit = true;
  }
  b.omega *= Math.exp(-P.angularDrag * dt);
  b.sway *= Math.exp(-P.lateralDrag * dt);
  if (hit && time - b.collisionAt > 1.2) b.collisionAt = time;
  return hit;
}

function closestPointsOnSegments(ax, az, bx, bz, cx, cz, dx, dz, out) {
  const d1x = bx - ax;
  const d1z = bz - az;
  const d2x = dx - cx;
  const d2z = dz - cz;
  const rx = ax - cx;
  const rz = az - cz;
  const a = d1x * d1x + d1z * d1z;
  const e = d2x * d2x + d2z * d2z;
  const f = d2x * rx + d2z * rz;
  let s = 0;
  let t = 0;
  if (a <= 1e-6 && e <= 1e-6) {
    s = 0; t = 0;
  } else if (a <= 1e-6) {
    t = clamp(f / e, 0, 1);
  } else {
    const c = d1x * rx + d1z * rz;
    if (e <= 1e-6) {
      s = clamp(-c / a, 0, 1);
    } else {
      const b = d1x * d2x + d1z * d2z;
      const denom = a * e - b * b;
      s = denom > 1e-6 ? clamp((b * f - c * e) / denom, 0, 1) : 0;
      t = (b * s + f) / e;
      if (t < 0) { t = 0; s = clamp(-c / a, 0, 1); } else if (t > 1) { t = 1; s = clamp((b - c) / a, 0, 1); }
    }
  }
  out.px = ax + d1x * s;
  out.pz = az + d1z * s;
  out.qx = cx + d2x * t;
  out.qz = cz + d2z * t;
  return out;
}

const tmp = { px: 0, pz: 0, qx: 0, qz: 0 };

function capsuleGap(ax, az, ayaw, ah, bx, bz, byaw, bh) {
  const afx = Math.sin(ayaw);
  const afz = Math.cos(ayaw);
  const bfx = Math.sin(byaw);
  const bfz = Math.cos(byaw);
  closestPointsOnSegments(
    ax - afx * ah, az - afz * ah, ax + afx * ah, az + afz * ah,
    bx - bfx * bh, bz - bfz * bh, bx + bfx * bh, bz + bfz * bh, tmp,
  );
  return Math.hypot(tmp.qx - tmp.px, tmp.qz - tmp.pz);
}

function lerpAngle(a, b, t) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

// Swept test: if the pair's relative motion this step is more than half the thinner hull,
// sample the motion and rewind both hulls to the first touching pose (conservative CCD).
function sweepPair(a, b) {
  if (a.prevX === undefined || b.prevX === undefined) return;
  const rdx = (b.x - b.prevX) - (a.x - a.prevX);
  const rdz = (b.z - b.prevZ) - (a.z - a.prevZ);
  const rel = Math.hypot(rdx, rdz);
  const minR = Math.min(a.hullRadius, b.hullRadius);
  const steps = Math.min(P.ccdMaxSteps, Math.ceil(rel / (minR * 0.5)));
  if (steps <= 1) return;
  const minDist = a.hullRadius + b.hullRadius;
  for (let s = 1; s <= steps; s += 1) {
    const t = s / steps;
    const ax = a.prevX + (a.x - a.prevX) * t;
    const az = a.prevZ + (a.z - a.prevZ) * t;
    const bx = b.prevX + (b.x - b.prevX) * t;
    const bz = b.prevZ + (b.z - b.prevZ) * t;
    const ayaw = lerpAngle(a.prevYaw, a.yaw, t);
    const byaw = lerpAngle(b.prevYaw, b.yaw, t);
    if (capsuleGap(ax, az, ayaw, a.hullHalf, bx, bz, byaw, b.hullHalf) < minDist) {
      if (!a.kinematic) { a.x = ax; a.z = az; a.yaw = wrapYaw(ayaw); }
      if (!b.kinematic) { b.x = bx; b.z = bz; b.yaw = wrapYaw(byaw); }
      return;
    }
  }
}

function applyImpulse(body, px, pz, rx, rz, sign) {
  if (body.kinematic) return;
  const fx = Math.sin(body.yaw);
  const fz = Math.cos(body.yaw);
  const dvx = (sign * px) / body.mass;
  const dvz = (sign * pz) / body.mass;
  body.speed += (dvx * fx + dvz * fz) / K;
  body.sway += dvx * -fz + dvz * fx;
  body.omega += (sign * (rz * px - rx * pz)) / body.inertia;
}

/**
 * Impulse-based solver for every hull pair whose layers collide. Hulls never stay
 * overlapped: penetration is removed in full each iteration (split by inverse mass).
 * Returns impact events [{ a, b, impact (knots), x, z }].
 */
export function resolveBoatCollisions(boats, time = 0) {
  const events = [];
  const n = boats.length;
  for (let iter = 0; iter < P.solverIterations; iter += 1) {
    for (let i = 0; i < n; i += 1) {
      const a = boats[i];
      for (let j = i + 1; j < n; j += 1) {
        const b = boats[j];
        if (a.kinematic && b.kinematic) continue;
        if (!collides(a.layer ?? LAYERS.PLAYER, b.layer ?? LAYERS.PLAYER)) continue;
        if (iter === 0) sweepPair(a, b);
        const reach = a.spec.length * 0.5 + b.spec.length * 0.5 + 1;
        const cdx = b.x - a.x;
        const cdz = b.z - a.z;
        if (cdx * cdx + cdz * cdz > reach * reach) continue;

        const afx = Math.sin(a.yaw);
        const afz = Math.cos(a.yaw);
        const bfx = Math.sin(b.yaw);
        const bfz = Math.cos(b.yaw);
        closestPointsOnSegments(
          a.x - afx * a.hullHalf, a.z - afz * a.hullHalf, a.x + afx * a.hullHalf, a.z + afz * a.hullHalf,
          b.x - bfx * b.hullHalf, b.z - bfz * b.hullHalf, b.x + bfx * b.hullHalf, b.z + bfz * b.hullHalf, tmp,
        );
        let nx = tmp.qx - tmp.px;
        let nz = tmp.qz - tmp.pz;
        let dist = Math.hypot(nx, nz);
        const minDist = a.hullRadius + b.hullRadius;
        if (dist >= minDist) continue;
        if (dist < 1e-4) {
          nx = cdx; nz = cdz;
          dist = Math.hypot(nx, nz);
          if (dist < 1e-4) { nx = 1; nz = 0; dist = 1; }
          nx /= dist; nz /= dist;
          dist = 0;
        } else {
          nx /= dist; nz /= dist;
        }
        const overlap = minDist - dist;
        const ima = a.kinematic ? 0 : 1 / a.mass;
        const imb = b.kinematic ? 0 : 1 / b.mass;
        const iia = a.kinematic ? 0 : 1 / a.inertia;
        const iib = b.kinematic ? 0 : 1 / b.inertia;
        const invSum = ima + imb;
        if (invSum <= 0) continue;

        // Contact point halfway between the two hull surfaces.
        const cx = tmp.px + nx * (a.hullRadius - overlap * 0.5);
        const cz = tmp.pz + nz * (a.hullRadius - overlap * 0.5);
        const rax = cx - a.x;
        const raz = cz - a.z;
        const rbx = cx - b.x;
        const rbz = cz - b.z;
        const va = a.speed * K;
        const vb = b.speed * K;
        const wa = a.yawRate || 0;
        const wb = b.yawRate || 0;
        const vax = afx * va - afz * a.sway + wa * raz;
        const vaz = afz * va + afx * a.sway - wa * rax;
        const vbx = bfx * vb - bfz * b.sway + wb * rbz;
        const vbz = bfz * vb + bfx * b.sway - wb * rbx;
        const rvx = vbx - vax;
        const rvz = vbz - vaz;
        const vn = rvx * nx + rvz * nz;
        if (vn < 0) {
          const ka = raz * nx - rax * nz;
          const kb = rbz * nx - rbx * nz;
          const denom = invSum + ka * ka * iia + kb * kb * iib;
          const jn = (-(1 + P.restitution) * vn) / denom;
          const tx = -nz;
          const tz = nx;
          const vt = rvx * tx + rvz * tz;
          const kta = raz * tx - rax * tz;
          const ktb = rbz * tx - rbx * tz;
          const denomT = invSum + kta * kta * iia + ktb * ktb * iib;
          const jt = clamp(-vt / denomT, -P.friction * jn, P.friction * jn);
          const px = nx * jn + tx * jt;
          const pz = nz * jn + tz * jt;
          applyImpulse(a, px, pz, rax, raz, -1);
          applyImpulse(b, px, pz, rbx, rbz, 1);
          const impact = -vn / K;
          if (iter === 0 && impact > P.impactEventKnots) {
            if (time - a.bumpAt > 1.2) { a.bumpAt = time; a.collisionAt = time; }
            if (time - b.bumpAt > 1.2) { b.bumpAt = time; b.collisionAt = time; }
            events.push({ a, b, impact, x: cx, z: cz });
          }
        }

        const push = overlap + P.positionSlop;
        a.x -= nx * push * (ima / invSum);
        a.z -= nz * push * (ima / invSum);
        b.x += nx * push * (imb / invSum);
        b.z += nz * push * (imb / invSum);
      }
    }
  }
  return events;
}

/** Overlap test used by tests and the server's sanity checks. */
export function penetration(a, b) {
  const gap = capsuleGap(a.x, a.z, a.yaw, a.hullHalf, b.x, b.z, b.yaw, b.hullHalf);
  return Math.max(0, a.hullRadius + b.hullRadius - gap);
}

/**
 * Look ahead along the bow and suggest a steer bias / throttle scale that keeps `boat`
 * clear of `others`. Prefers turning to starboard, like a real skipper.
 */
export function avoidance(boat, others, { margin = 8, lookSeconds = 4.5, minLook = 40 } = {}) {
  const fx = Math.sin(boat.yaw);
  const fz = Math.cos(boat.yaw);
  const sx = -fz;
  const sz = fx;
  const v = Math.max(0, boat.speed) * K;
  const look = minLook + v * lookSeconds + boat.spec.length * 0.5;
  let steer = 0;
  let throttle = 1;
  for (const other of others) {
    if (other === boat) continue;
    if (other.root && !other.root.visible) continue;
    if (other.layer === LAYERS.GHOST) continue;
    const rx = other.x - boat.x;
    const rz = other.z - boat.z;
    const along = rx * fx + rz * fz;
    const reachBack = other.spec.length * 0.5;
    if (along < -reachBack || along > look + reachBack) continue;
    const lateral = rx * sx + rz * sz;
    const clearance = boat.spec.width * 0.5 + other.spec.width * 0.5 + margin
      + Math.abs(Math.sin(other.yaw - boat.yaw)) * other.spec.length * 0.5;
    if (Math.abs(lateral) > clearance) continue;
    const threat = 1 - clamp(along / look, 0, 1);
    const dir = lateral > clearance * 0.25 ? -1 : 1;
    steer += dir * threat * 1.4;
    const gap = along - boat.spec.length * 0.5 - other.spec.length * 0.5;
    throttle = Math.min(throttle, clamp(gap / (look * 0.55), 0, 1));
  }
  return { steer: clamp(steer, -1, 1), throttle };
}
