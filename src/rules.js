// Pure gameplay rules. No DOM, no Three.js.
// These functions are the source of truth for modes and the test page.

import { FISHING, RACE, WORLD } from "./config.js";

export const KNOTS_TO_MPS = 0.514444;

export const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

export const lerp = (a, b, t) => a + (b - a) * clamp(t, 0, 1);

export const damp = (current, target, lambda, dt) =>
  lerp(current, target, 1 - Math.exp(-lambda * dt));

export function angleDifference(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function approachAngle(current, target, maxStep) {
  const d = angleDifference(target, current);
  return current + clamp(d, -maxStep, maxStep);
}

export function moveToward(current, target, maxDelta) {
  if (Math.abs(target - current) <= maxDelta) return target;
  return current + Math.sign(target - current) * maxDelta;
}

export function harborDistance(x, z) {
  const a = Math.hypot(x - WORLD.docks.A.x, z - WORLD.docks.A.z);
  const b = Math.hypot(x - WORLD.docks.B.x, z - WORLD.docks.B.z);
  return Math.min(a, b);
}

export function inSpeedZone(x, z) {
  return Math.abs(x) < 980 && z > WORLD.southShoreZ && z < WORLD.northShoreZ;
}

export function speedCapKnots({ mode, baseKnots, x, z, netDeployed = false, boostSeconds = 0 }) {
  if (mode === "race") {
    return WORLD.raceSpeedKnots + (boostSeconds > 0 ? 13 : 0);
  }
  if (mode === "fishing") {
    return netDeployed ? Math.min(baseKnots, WORLD.trawlSpeedKnots) : baseKnots;
  }
  if (mode === "harbor" && inSpeedZone(x, z)) {
    return Math.min(baseKnots, WORLD.harborSpeedKnots);
  }
  if (mode === "free" && inSpeedZone(x, z)) {
    return Math.min(baseKnots, WORLD.openSeaSpeedKnots);
  }
  return baseKnots;
}

export function dockGrade({
  duration,
  violations = 0,
  collisions = 0,
  dockSpeed = 0,
  maxSpeed = 0,
  alignment = 0,
}) {
  let score = 100;
  score -= violations * 14;
  score -= collisions * 12;
  score -= Math.max(0, duration - 95) * 0.2;
  score -= Math.max(0, alignment - 8) * 0.35;
  if (dockSpeed > 1.4) score -= 9;
  if (maxSpeed > WORLD.harborSpeedKnots + 0.5) score -= 12;

  let grade = "C";
  if (score >= 91) grade = "S";
  else if (score >= 77) grade = "A";
  else if (score >= 58) grade = "B";
  if (violations > 1 && grade === "S") grade = "A";

  const coins = grade === "S" ? 260 : grade === "A" ? 160 : grade === "B" ? 90 : 45;
  return { grade, coins, score: Math.max(0, Math.round(score)) };
}

export function formatDuration(seconds) {
  const s = Math.max(0, seconds);
  const m = Math.floor(s / 60);
  const rest = s - m * 60;
  return `${m}:${rest.toFixed(1).padStart(4, "0")}`;
}

export function formatPlace(place, total) {
  return `${place}/${total}`;
}

export function ordinal(n) {
  return ["1st", "2nd", "3rd"][n - 1] ?? `${n}th`;
}

// Race course: an ellipse. Index 0 is the +X (west) end, then heading south first.
export function trackPoint(index, radiusX = RACE.radiusX, radiusZ = RACE.radiusZ) {
  const angle = (index / RACE.gates) * Math.PI * 2;
  return {
    x: RACE.centerX + Math.cos(angle) * radiusX,
    z: RACE.centerZ - Math.sin(angle) * radiusZ,
    angle,
  };
}

export function raceGatePoints() {
  return Array.from({ length: RACE.gates }, (_, i) => trackPoint(i));
}

export function raceProgress(x, z) {
  const angle = Math.atan2(-(z - RACE.centerZ) / RACE.radiusZ, (x - RACE.centerX) / RACE.radiusX);
  const normalized = (angle + Math.PI * 2) % (Math.PI * 2);
  return normalized / (Math.PI * 2);
}

// Distance from a point to the ellipse's racing line, used to keep bots on course.
export function nearestTrackAngle(x, z) {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < 72; i += 1) {
    const angle = (i / 72) * Math.PI * 2;
    const px = RACE.centerX + Math.cos(angle) * RACE.radiusX;
    const pz = RACE.centerZ - Math.sin(angle) * RACE.radiusZ;
    const d = (px - x) ** 2 + (pz - z) ** 2;
    if (d < bestD) {
      bestD = d;
      best = angle;
    }
  }
  return best;
}

export function fishValue(rarity, kg) {
  const price = FISHING.prices[rarity] ?? 0;
  return kg * price;
}

function sumValue(entries) {
  return entries.reduce((sum, entry) => sum + fishValue(entry.rarity, entry.kg), 0);
}

export function sellQuote(marketId, hold, upgrades = {}) {
  const entries = Array.isArray(hold) ? hold : [];
  if (entries.length === 0) {
    return { coins: 0, accepted: [], rejected: [], upgrade: null, message: "貨艙是空的。" };
  }

  if (marketId === "aberdeen") {
    const accepted = entries.filter((e) => e.rarity === "rare" || e.rarity === "legendary");
    const rejected = entries.filter((e) => e.rarity === "common");
    const coins = Math.floor(sumValue(accepted) * 1.35);
    return {
      coins,
      accepted,
      rejected,
      upgrade: null,
      message: accepted.length
        ? `高價收購 ${accepted.length} 箱稀有漁獲；普通魚留在艙內。`
        : "香港仔只收稀有與傳奇魚；普通魚請載到筲箕灣。",
    };
  }

  if (marketId === "taio") {
    const weight = totalWeight(entries);
    if (!upgrades.holdTier2) {
      const need = FISHING.upgradeMinKg?.holdTier2 ?? 50;
      if (weight < need) {
        return {
          coins: 0,
          accepted: [],
          rejected: entries,
          upgrade: null,
          message: `換取二級貨艙需至少 ${need} kg 漁獲（目前 ${weight.toFixed(1)} kg），漁獲已保留。`,
        };
      }
      return {
        coins: 0,
        accepted: entries,
        rejected: [],
        upgrade: "holdTier2",
        message: "以整艙漁獲換取二級貨艙：容量提升到 250 kg。",
      };
    }
    if (!upgrades.sonar) {
      const need = FISHING.upgradeMinKg?.sonar ?? 100;
      if (weight < need) {
        return {
          coins: 0,
          accepted: [],
          rejected: entries,
          upgrade: null,
          message: `換取深海聲納需至少 ${need} kg 漁獲（目前 ${weight.toFixed(1)} kg），漁獲已保留。`,
        };
      }
      return {
        coins: 0,
        accepted: entries,
        rejected: [],
        upgrade: "sonar",
        message: "以整艙漁獲換取深海聲納：雷達顯示稀有與傳奇魚群。",
      };
    }
    const coins = Math.floor(sumValue(entries) * 0.8);
    return {
      coins,
      accepted: entries,
      rejected: [],
      upgrade: null,
      message: "大澳以 0.8 倍收購所有漁獲。",
    };
  }

  const coins = Math.floor(sumValue(entries));
  return {
    coins,
    accepted: entries,
    rejected: [],
    upgrade: null,
    message: "筲箕灣收購全部魚種。",
  };
}

export function rollCatch(species, upgrades = {}, schoolSpecies = null) {
  let fish = null;
  if (schoolSpecies && Math.random() < 0.75) {
    fish = schoolSpecies;
  } else {
    const rareBoost = upgrades.sonar ? 1.6 : 1;
    const roll = Math.random();
    const legendary = upgrades.sonar ? 0.07 : 0.035;
    const rare = 0.24 * rareBoost;
    let pool = species.filter((s) => s.rarity === "common");
    if (roll < legendary) pool = species.filter((s) => s.rarity === "legendary");
    else if (roll < legendary + rare) pool = species.filter((s) => s.rarity === "rare");
    fish = pool[Math.floor(Math.random() * pool.length)] ?? species[0];
  }
  return {
    ...fish,
    kg: Math.round(fish.kg * (0.75 + Math.random() * 0.6) * 10) / 10,
  };
}

export function totalWeight(hold) {
  return hold.reduce((sum, entry) => sum + entry.kg, 0);
}

export function marketDistance(x, z, market) {
  return Math.hypot(x - market.x, z - market.z);
}
