import assert from "node:assert/strict";
import {
  CHART_BOUNDS,
  LIVE_SAMPLE_COUNT,
  MAX_CHART_HEIGHT,
  MIN_CHART_HEIGHT,
  buildAreaPath,
  buildHistoricalThroughput,
  buildSplinePath,
  buildYTicks,
  computeChartBounds,
  computeYAxisCeiling,
  createInitialLiveSimulation,
  parseMbpsFromPlanName,
  resolvePlanCeilings,
  stepLiveSimulation,
  summarizeTrafficWindow,
  toChartCoords,
} from "./liveTrafficUtils";

// 1. Plan-name parsing & ceiling resolution
assert.equal(parseMbpsFromPlanName("40 Mbps Unlimited Data"), 40);
assert.equal(parseMbpsFromPlanName("FAB5-40MB"), 40);
assert.equal(parseMbpsFromPlanName("MetroNet-100"), 100);
assert.equal(parseMbpsFromPlanName("Fiber 200M"), 200);
assert.equal(parseMbpsFromPlanName("Basic Plan"), null);

assert.deepEqual(resolvePlanCeilings(null, null, "40 Mbps Unlimited Data"), { planDown: 40, planUp: 40 });
assert.deepEqual(resolvePlanCeilings(null, null, "FAB5-40MB"), { planDown: 40, planUp: 40 });
assert.deepEqual(resolvePlanCeilings(40, 20, "FAB5-40MB"), { planDown: 40, planUp: 20 });
assert.deepEqual(resolvePlanCeilings(null, null, null), { planDown: 100, planUp: 100 });

assert.equal(computeYAxisCeiling(40, 38.6), 40);
assert.equal(computeYAxisCeiling(null, 38.6, "40 Mbps Unlimited Data"), 40);
assert.equal(computeYAxisCeiling(100, 96.5), 100);
assert.deepEqual(buildYTicks(40), [40, 30, 20, 10, 0]);

// 2. 61-point 1s opening curve on a 40 Mbps plan: all 5 regimes, peak near 40, browsing valley, upload surge
const sim40 = createInitialLiveSimulation(40, 40, true);
assert.equal(sim40.points.length, LIVE_SAMPLE_COUNT);
assert.equal(sim40.points[0].tooltipLabel, "-60s");
assert.equal(sim40.points[1].tooltipLabel, "-59s");
assert.equal(sim40.points[60].tooltipLabel, "Now");

const downValues = sim40.points.map((p) => p.downloadMbps);
const upValues = sim40.points.map((p) => p.uploadMbps);
const minDown = Math.min(...downValues);
const maxDown = Math.max(...downValues);
const maxUp = Math.max(...upValues);

assert.ok(maxDown >= 34 && maxDown <= 40, `Expected 40 Mbps peak near ceiling, got ${maxDown}`);
assert.ok(minDown <= 12, `Expected browsing valley <= 12 Mbps, got ${minDown}`);
assert.ok(maxUp >= 26 && maxUp <= 40, `Expected cloud upload surge near plan speed, got ${maxUp}`);
assert.ok(new Set(sim40.points.map((p) => p.phase)).size === 5, "Expected all 5 traffic phases in seed");

const summary40 = summarizeTrafficWindow(sim40.points);
assert.equal(summary40.peakDown, sim40.points[summary40.peakDownIndex].downloadMbps);
assert.ok(summary40.currentDown >= 28, `Expected opening Now download to be active, got ${summary40.currentDown}`);

// 3. Continuous 1s rolling ticks mutate live speeds/averages & transition across regimes
let rolling = sim40;
const seenPhases = new Set<string>([rolling.phase]);
const seenCurrentDown = new Set<number>([summary40.currentDown]);
let seed = 0.23;
const deterministicRand = () => {
  seed = (seed * 9301 + 49297) % 233280;
  return seed / 233280;
};
for (let i = 0; i < 40; i++) {
  rolling = stepLiveSimulation(rolling, 40, 40, true, deterministicRand);
  seenPhases.add(rolling.phase);
  assert.equal(rolling.points.length, LIVE_SAMPLE_COUNT);
  assert.equal(rolling.points[0].tooltipLabel, "-60s");
  assert.equal(rolling.points[60].tooltipLabel, "Now");
  const latest = rolling.points[60];
  seenCurrentDown.add(latest.downloadMbps);
  assert.ok(latest.downloadMbps > 0 && latest.downloadMbps <= 40);
  assert.ok(latest.uploadMbps > 0 && latest.uploadMbps <= 40);
}
assert.ok(seenPhases.size >= 3, `Expected phase transitions over 40 ticks, saw ${[...seenPhases].join(", ")}`);
assert.ok(seenCurrentDown.size >= 15, `Expected continuous live readout updates, got ${seenCurrentDown.size} distinct values`);

// 4. Offline state produces clean zero flatline & valid non-NaN SVG paths
const offline = createInitialLiveSimulation(40, 40, false);
const offlineSummary = summarizeTrafficWindow(offline.points);
assert.equal(offlineSummary.currentDown, 0);
assert.equal(offlineSummary.peakDown, 0);
const baselineY = CHART_BOUNDS.height - CHART_BOUNDS.padBottom;
const offlineCoords = toChartCoords(offline.points.map((p) => p.downloadMbps), 40);
const offlinePath = buildSplinePath(offlineCoords, CHART_BOUNDS.padTop, baselineY);
assert.ok(offlinePath.startsWith("M ") && offlinePath.includes(" C ") && !offlinePath.includes("NaN"));
assert.ok(buildAreaPath(offlinePath, offlineCoords, baselineY).endsWith(" Z"));

// 5. Historical derivation preserves totalGb & tooltipLabel and handles empty days safely
const hist = buildHistoricalThroughput(
  [
    { day: "2026-12-20", uploadBytes: 0, downloadBytes: 0, totalBytes: 0, uploadGb: 1.5, downloadGb: 10, totalGb: 11.5, sessionSecs: 3600 },
    { day: "2026-12-21", uploadBytes: 0, downloadBytes: 0, totalBytes: 0, uploadGb: 0, downloadGb: 0, totalGb: 0, sessionSecs: 0 },
  ],
  7,
  40,
  40
);
assert.equal(hist.length, 2);
assert.equal(hist[0].totalGb, 11.5);
assert.ok(hist[0].downloadMbps > 0 && hist[0].downloadMbps <= 40);
assert.equal(hist[1].downloadMbps, 0);
assert.equal(buildHistoricalThroughput([], 7, 40, 40).length, 7);

// 6. Responsive chart bounds cap cleanly at MAX_CHART_HEIGHT and adapt padLeft by Y-axis digits
const desktopBounds = computeChartBounds(860, 40);
assert.equal(desktopBounds.width, 860);
assert.equal(desktopBounds.height, MAX_CHART_HEIGHT);
assert.equal(desktopBounds.padLeft, 22);

const tabletBounds = computeChartBounds(600, 100);
assert.equal(tabletBounds.height, 240);
assert.equal(tabletBounds.padLeft, 28);

const mobileBounds = computeChartBounds(310, 1000);
assert.equal(mobileBounds.height, MIN_CHART_HEIGHT);
assert.equal(mobileBounds.padLeft, 34);

console.log("liveTrafficUtils self-check passed (6/6 groups)");
