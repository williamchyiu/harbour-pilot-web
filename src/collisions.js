// Boat-to-boat collision and simple AI collision avoidance.
// Every hull is a capsule on the water plane: a keel segment plus the half beam.

import { KNOTS_TO_MPS, clamp } from "./rules.js";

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

function keel(boat) {
  const fx = Math.sin(boat.yaw);
  const fz = Math.cos(boat.yaw);
  const h = boat.hullHalf;
  return [boat.x - fx * h, boat.z - fz * h, boat.x + fx * h, boat.z + fz * h, fx, fz];
}

const tmp = { px: 0, pz: 0, qx: 0, qz: 0 };

/**
 * Pushes overlapping hulls apart and bleeds off the speed driving them together.
 * Returns the collisions that happened this frame: [{ a, b, impact }].
 */
export function resolveBoatCollisions(boats, time) {
  const events = [];
  const n = boats.length;
  for (let i = 0; i < n; i += 1) {
    const a = boats[i];
    for (let j = i + 1; j < n; j += 1) {
      const b = boats[j];
      const reach = a.spec.length * 0.5 + b.spec.length * 0.5 + 1;
      const cdx = b.x - a.x;
      const cdz = b.z - a.z;
      if (cdx * cdx + cdz * cdz > reach * reach) continue;

      const ka = keel(a);
      const kb = keel(b);
      closestPointsOnSegments(ka[0], ka[1], ka[2], ka[3], kb[0], kb[1], kb[2], kb[3], tmp);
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
      const wa = b.mass / (a.mass + b.mass);
      const wb = a.mass / (a.mass + b.mass);
      a.x -= nx * overlap * wa;
      a.z -= nz * overlap * wa;
      b.x += nx * overlap * wb;
      b.z += nz * overlap * wb;

      // Velocity along the contact normal (positive = closing in).
      const va = a.speed * KNOTS_TO_MPS;
      const vb = b.speed * KNOTS_TO_MPS;
      const aInto = (ka[4] * nx + ka[5] * nz) * va;
      const bInto = -(kb[4] * nx + kb[5] * nz) * vb;
      const closing = Math.max(0, aInto) + Math.max(0, bInto);
      if (aInto > 0 && Math.abs(a.speed) > 0.01) a.speed *= clamp(1 - (aInto / Math.abs(va)) * 0.75, 0.1, 1);
      if (bInto > 0 && Math.abs(b.speed) > 0.01) b.speed *= clamp(1 - (bInto / Math.abs(vb)) * 0.75, 0.1, 1);

      // A glancing blow also nudges the bows apart so boats slide off each other.
      const side = ka[4] * nz - ka[5] * nx;
      a.yaw += clamp(side * overlap * 0.01, -0.02, 0.02);
      b.yaw -= clamp(side * overlap * 0.01, -0.02, 0.02);

      a.root.position.set(a.x, 0, a.z);
      b.root.position.set(b.x, 0, b.z);
      a.root.rotation.y = a.yaw;
      b.root.rotation.y = b.yaw;

      const impact = closing / KNOTS_TO_MPS;
      if (impact > 1.5) {
        if (time - a.bumpAt > 1.2) { a.bumpAt = time; a.collisionAt = time; }
        if (time - b.bumpAt > 1.2) { b.bumpAt = time; b.collisionAt = time; }
        events.push({ a, b, impact });
      }
    }
  }
  return events;
}

/**
 * Look ahead along the bow and suggest a steer bias / throttle scale that
 * keeps `boat` clear of `others`. Prefers turning to starboard, like a real skipper.
 */
export function avoidance(boat, others, { margin = 8, lookSeconds = 4.5, minLook = 40 } = {}) {
  const fx = Math.sin(boat.yaw);
  const fz = Math.cos(boat.yaw);
  // Starboard unit vector.
  const sx = -fz;
  const sz = fx;
  const v = Math.max(0, boat.speed) * KNOTS_TO_MPS;
  const look = minLook + v * lookSeconds + boat.spec.length * 0.5;
  let steer = 0;
  let throttle = 1;
  for (const other of others) {
    if (other === boat || !other.root.visible) continue;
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
    // Something to starboard: go to port, otherwise keep to starboard.
    const dir = lateral > clearance * 0.25 ? -1 : 1;
    steer += dir * threat * 1.4;
    const gap = along - boat.spec.length * 0.5 - other.spec.length * 0.5;
    throttle = Math.min(throttle, clamp(gap / (look * 0.55), 0, 1));
  }
  return { steer: clamp(steer, -1, 1), throttle };
}
