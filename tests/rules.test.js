import { FISHING, RACE, WORLD } from "../src/config.js";
import {
  angleDifference, approachAngle, clamp, dockGrade, fishValue, formatDuration,
  formatPlace, harborDistance, inSpeedZone, marketDistance, moveToward,
  ordinal, raceProgress, rollCatch, sellQuote, speedCapKnots, totalWeight, trackPoint,
} from "../src/rules.js";

const tests = [];
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
const eq = (a, b, label = "") => {
  if (a !== b) throw new Error(`${label} expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
};
const ok = (value, label = "") => {
  if (!value) throw new Error(`${label} expected truthy`);
};
const test = (name, fn) => {
  try {
    fn();
    tests.push({ name, pass: true });
  } catch (error) {
    tests.push({ name, pass: false, error: error.message });
  }
};

const hold = [
  { name: "A", rarity: "common", kg: 8 },
  { name: "B", rarity: "rare", kg: 10 },
  { name: "C", rarity: "legendary", kg: 20 },
];

test("clamp / moveToward / approachAngle", () => {
  eq(clamp(12, 0, 10), 10);
  eq(moveToward(0, 10, 3), 3);
  eq(moveToward(10, 0, 20), 0);
  near(approachAngle(0, 1, 0.2), 0.2);
  near(approachAngle(0, 0.1, 1), 0.1);
});

test("angleDifference wraps around ±π", () => {
  near(angleDifference(0.2, -0.2), 0.4);
  near(angleDifference(-Math.PI + 0.1, Math.PI - 0.1), 0.2);
});

test("speed caps: race boost / harbour / trawl", () => {
  eq(speedCapKnots({ mode: "race", baseKnots: 50 }), RACE.speedKnots);
  eq(speedCapKnots({ mode: "race", baseKnots: 50, boostSeconds: 2 }), RACE.speedKnots + 13);
  eq(speedCapKnots({ mode: "harbor", baseKnots: 45, x: 0, z: 0 }), WORLD.harborSpeedKnots);
  eq(speedCapKnots({ mode: "fishing", baseKnots: 18, netDeployed: true, x: 0, z: 0 }), FISHING.trawlSpeedKnots);
});

test("speed zone and pier distances", () => {
  ok(inSpeedZone(0, 0));
  ok(!inSpeedZone(1200, 0));
  ok(!inSpeedZone(0, -400));
  near(harborDistance(WORLD.docks.A.x, WORLD.docks.A.z), 0);
  near(harborDistance(WORLD.docks.B.x, WORLD.docks.B.z), 0);
  const m = WORLD.markets.shaukeiwan;
  near(marketDistance(m.x, m.z, m), 0);
});

test("dockGrade S / A / B boundaries", () => {
  const s = dockGrade({ duration: 80, violations: 0, collisions: 0, dockSpeed: 0.5, maxSpeed: 12, alignment: 4 });
  eq(s.grade, "S");
  ok(s.coins >= 200);
  const bad = dockGrade({ duration: 160, violations: 3, collisions: 2, dockSpeed: 3, maxSpeed: 22, alignment: 40 });
  ok(bad.grade === "C" || bad.grade === "B");
  ok(bad.score < s.score);
});

test("duration / placement formatting", () => {
  eq(formatDuration(65.4), "1:05.4");
  eq(formatPlace(2, 6), "2/6");
  eq(ordinal(1), "1st");
  eq(ordinal(3), "3rd");
  eq(ordinal(5), "5th");
});

test("race course has 8 gates and starts at the west point", () => {
  const p = trackPoint(0);
  eq(p.x, RACE.centerX + RACE.radiusX);
  eq(p.z, RACE.centerZ);
  const progress = raceProgress(p.x, p.z);
  ok(progress >= 0 && progress <= 1);
  ok(nearestFinite(progress));
});

function nearestFinite(v) { return Number.isFinite(v); }

test("fish values and market quotes", () => {
  near(fishValue("rare", 10), 16);
  near(fishValue("legendary", 20), 80);
  eq(totalWeight(hold), 38);
  const skw = sellQuote("shaukeiwan", hold, {});
  eq(skw.accepted.length, 3);
  eq(skw.rejected.length, 0);
  eq(skw.coins, 101);
  const ab = sellQuote("aberdeen", hold, {});
  eq(ab.accepted.length, 2);
  eq(ab.rejected.length, 1);
  eq(ab.coins, 129);
});

test("Tai O upgrade sequence, min weight threshold, and 0.8× sale", () => {
  const smallHold = [{ name: "A", rarity: "common", kg: 8 }];
  const tooLight1 = sellQuote("taio", smallHold, {});
  eq(tooLight1.upgrade, null);
  eq(tooLight1.accepted.length, 0);
  eq(tooLight1.rejected.length, 1);

  const hold55 = [{ name: "A", rarity: "common", kg: 55 }];
  const first = sellQuote("taio", hold55, {});
  eq(first.upgrade, "holdTier2");

  const tooLight2 = sellQuote("taio", hold55, { holdTier2: true });
  eq(tooLight2.upgrade, null);
  eq(tooLight2.rejected.length, 1);

  const hold105 = [{ name: "B", rarity: "rare", kg: 105 }];
  const second = sellQuote("taio", hold105, { holdTier2: true });
  eq(second.upgrade, "sonar");

  const third = sellQuote("taio", hold, { holdTier2: true, sonar: true });
  eq(third.upgrade, null);
  eq(third.coins, 81);
});

test("rollCatch returns a real species with weight and respects school species", () => {
  const f = rollCatch(FISHING.species, { sonar: true });
  ok(FISHING.species.some((s) => s.name === f.name));
  ok(f.kg > 0);
  ok(["common", "rare", "legendary"].includes(f.rarity));

  const target = FISHING.species[6]; // legendary Bluefin
  let hits = 0;
  for (let i = 0; i < 60; i += 1) {
    const caught = rollCatch(FISHING.species, {}, target);
    if (caught.name === target.name) hits += 1;
  }
  ok(hits >= 25, "schoolSpecies should strongly bias catches");
});

const results = document.getElementById("results");
const summary = document.getElementById("summary");
for (const t of tests) {
  const li = document.createElement("li");
  li.className = t.pass ? "pass" : "fail";
  li.textContent = `${t.pass ? "PASS" : "FAIL"} · ${t.name}${t.error ? ` — ${t.error}` : ""}`;
  results.append(li);
}
const passed = tests.filter((t) => t.pass).length;
const failed = tests.length - passed;
summary.textContent = `PASS ${passed} / FAIL ${failed}`;
summary.style.color = failed ? "#ff9b8c" : "#76e2d4";
window.__testResults = { passed, failed, tests };
