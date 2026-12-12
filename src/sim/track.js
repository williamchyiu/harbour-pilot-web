// Track geometry shared by the client and (via server/sim.py) the authoritative server.
// A track is a closed uniform Catmull-Rom spline through its gates, resampled every ~4 m.
// server/sim.py mirrors this file; keep both in sync.

import RACE_DATA from "../data/race-data.js";

const SUBDIV = 24;
const SAMPLE_STEP = 4;

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

export function trackById(id) {
  return RACE_DATA.tracks.find((t) => t.id === id) || null;
}

export function listTracks() {
  return RACE_DATA.tracks;
}

/** Builds sampled centreline, gate frames and an optimised racing line for a track definition. */
export function buildTrack(def) {
  const g = def.gates;
  const G = g.length;
  const dense = [];
  for (let i = 0; i < G; i += 1) {
    const p0 = g[(i - 1 + G) % G];
    const p1 = g[i];
    const p2 = g[(i + 1) % G];
    const p3 = g[(i + 2) % G];
    for (let k = 0; k < SUBDIV; k += 1) {
      const t = k / SUBDIV;
      dense.push([catmull(p0[0], p1[0], p2[0], p3[0], t), catmull(p0[1], p1[1], p2[1], p3[1], t)]);
    }
  }
  const D = dense.length;
  const denseS = new Float64Array(D + 1);
  for (let i = 0; i < D; i += 1) {
    const a = dense[i];
    const b = dense[(i + 1) % D];
    denseS[i + 1] = denseS[i] + Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const length = denseS[D];
  const N = Math.max(16, Math.round(length / SAMPLE_STEP));
  const ds = length / N;

  const cx = new Float64Array(N);
  const cz = new Float64Array(N);
  let j = 0;
  for (let i = 0; i < N; i += 1) {
    const s = i * ds;
    while (j < D - 1 && denseS[j + 1] < s) j += 1;
    const seg = denseS[j + 1] - denseS[j] || 1;
    const u = (s - denseS[j]) / seg;
    const a = dense[j];
    const b = dense[(j + 1) % D];
    cx[i] = a[0] + (b[0] - a[0]) * u;
    cz[i] = a[1] + (b[1] - a[1]) * u;
  }
  const tx = new Float64Array(N);
  const tz = new Float64Array(N);
  const nx = new Float64Array(N);
  const nz = new Float64Array(N);
  for (let i = 0; i < N; i += 1) {
    const a = (i - 1 + N) % N;
    const b = (i + 1) % N;
    const dx = cx[b] - cx[a];
    const dz = cz[b] - cz[a];
    const len = Math.hypot(dx, dz) || 1;
    tx[i] = dx / len;
    tz[i] = dz / len;
    // Lateral normal, on the starboard side of the direction of travel (same as Boat.right).
    nx[i] = -tz[i];
    nz[i] = tx[i];
  }

  const gates = g.map((p, i) => {
    const s = denseS[i * SUBDIV];
    const idx = Math.round(s / ds) % N;
    return {
      index: i,
      x: p[0],
      z: p[1],
      s,
      sample: idx,
      tx: tx[idx],
      tz: tz[idx],
      nx: nx[idx],
      nz: nz[idx],
      halfWidth: def.gateHalfWidth ?? def.halfWidth,
      yaw: Math.atan2(tx[idx], tz[idx]),
    };
  });

  const track = {
    def, id: def.id, length, N, ds, cx, cz, tx, tz, nx, nz, gates,
    halfWidth: def.halfWidth, laps: def.laps,
  };
  computeRacingLine(track);
  return track;
}

/**
 * Elastic-band racing line: each sample is pulled towards the midpoint of its neighbours,
 * which straightens corners into outside-inside-outside lines, then clamped to the lane.
 */
export function computeRacingLine(track) {
  const { N, cx, cz, nx, nz } = track;
  const lim = Math.max(0, track.halfWidth - 6);
  const off = new Float64Array(N);
  const passes = [[12, 100], [4, 50]];
  for (const [K, iters] of passes) {
    for (let it = 0; it < iters; it += 1) {
      for (let i = 0; i < N; i += 1) {
        const a = (i - K + N) % N;
        const b = (i + K) % N;
        const ax = cx[a] + nx[a] * off[a];
        const az = cz[a] + nz[a] * off[a];
        const bx = cx[b] + nx[b] * off[b];
        const bz = cz[b] + nz[b] * off[b];
        const mx = (ax + bx) * 0.5;
        const mz = (az + bz) * 0.5;
        const target = (mx - cx[i]) * nx[i] + (mz - cz[i]) * nz[i];
        let v = off[i] + (target - off[i]) * 0.5;
        if (v > lim) v = lim;
        if (v < -lim) v = -lim;
        off[i] = v;
      }
    }
  }
  const lx = new Float64Array(N);
  const lz = new Float64Array(N);
  for (let i = 0; i < N; i += 1) {
    lx[i] = cx[i] + nx[i] * off[i];
    lz[i] = cz[i] + nz[i] * off[i];
  }
  const kappa = new Float64Array(N);
  for (let i = 0; i < N; i += 1) {
    const a = (i - 3 + N) % N;
    const b = (i + 3) % N;
    kappa[i] = curvature(lx[a], lz[a], lx[i], lz[i], lx[b], lz[b]);
  }
  track.lineOffset = off;
  track.lx = lx;
  track.lz = lz;
  track.kappa = kappa;
  return track;
}

export function curvature(ax, az, bx, bz, cx, cz) {
  const abx = bx - ax;
  const abz = bz - az;
  const bcx = cx - bx;
  const bcz = cz - bz;
  const cax = ax - cx;
  const caz = az - cz;
  const cross = abx * (cz - az) - abz * (cx - ax);
  const la = Math.hypot(abx, abz);
  const lb = Math.hypot(bcx, bcz);
  const lc = Math.hypot(cax, caz);
  const den = la * lb * lc;
  return den > 1e-9 ? (2 * Math.abs(cross)) / den : 0;
}

/** Nearest centreline sample. With a hint only a local window is searched, which keeps
 * figure-of-eight crossings from snapping a boat onto the other branch. */
export function nearestIndex(track, x, z, hint = -1, window = 24) {
  const { N, cx, cz } = track;
  let best = 0;
  let bestD = Infinity;
  if (hint < 0) {
    for (let i = 0; i < N; i += 1) {
      const d = (cx[i] - x) ** 2 + (cz[i] - z) ** 2;
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  }
  for (let k = -window; k <= window; k += 1) {
    const i = (hint + k + N) % N;
    const d = (cx[i] - x) ** 2 + (cz[i] - z) ** 2;
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

/** True if the move p0 -> p1 crosses the gate line forwards, between its buoys. */
export function crossesGate(gate, x0, z0, x1, z1) {
  const d0 = (x0 - gate.x) * gate.tx + (z0 - gate.z) * gate.tz;
  const d1 = (x1 - gate.x) * gate.tx + (z1 - gate.z) * gate.tz;
  if (!(d0 < 0 && d1 >= 0)) return false;
  const t = d0 / (d0 - d1);
  const qx = x0 + (x1 - x0) * t;
  const qz = z0 + (z1 - z0) * t;
  const lateral = (qx - gate.x) * gate.nx + (qz - gate.z) * gate.nz;
  return Math.abs(lateral) <= gate.halfWidth;
}

/** Fraction of the way from the last gate to the next one, from the racer's sample index. */
export function segmentFraction(track, nextGate, sampleIndex) {
  const G = track.gates.length;
  const prev = track.gates[(nextGate - 1 + G) % G];
  const next = track.gates[nextGate % G];
  const L = track.length;
  const s = sampleIndex * track.ds;
  const span = ((next.s - prev.s) % L + L) % L || L;
  const done = ((s - prev.s) % L + L) % L;
  return Math.min(0.999, Math.max(0, done / span));
}

/** Start grid slot: behind gate 0, along its tangent. */
export function gridPose(track, slot, grid = RACE_DATA.race.grid) {
  const gate = track.gates[0];
  const s = grid[slot] || grid[grid.length - 1];
  // Lateral is to starboard of the start direction, as in the original grid.
  const rx = -gate.tz;
  const rz = gate.tx;
  return {
    x: gate.x - gate.tx * s.back + rx * s.lateral,
    z: gate.z - gate.tz * s.back + rz * s.lateral,
    yaw: gate.yaw,
  };
}

export function samplePoint(track, i) {
  const k = ((i % track.N) + track.N) % track.N;
  return { x: track.cx[k], z: track.cz[k] };
}
