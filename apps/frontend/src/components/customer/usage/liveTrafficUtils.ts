import type { CustomerUsageDay } from "../data/types";
import { formatDayLabel } from "../data/formatters";

export type TrafficViewMode = "live" | 7 | 30;

export type TrafficPhase =
  | "Light Browsing"
  | "4K Streaming"
  | "Heavy Download"
  | "Video Call"
  | "Cloud Upload";

export interface TrafficPoint {
  label: string;
  tooltipLabel: string;
  downloadMbps: number;
  uploadMbps: number;
  phase?: TrafficPhase;
  totalGb?: number;
}

export interface LiveSimulationState {
  points: TrafficPoint[];
  phase: TrafficPhase;
  ticksLeft: number;
  pingMs: number;
}

export interface TrafficSummary {
  currentDown: number;
  currentUp: number;
  avgDown: number;
  avgUp: number;
  peakDown: number;
  peakUp: number;
  peakDownIndex: number;
}

export interface ChartBounds {
  width: number;
  height: number;
  padLeft: number;
  padRight: number;
  padTop: number;
  padBottom: number;
}

export const MAX_CHART_HEIGHT = 285;
export const MIN_CHART_HEIGHT = 210;

export const CHART_BOUNDS: ChartBounds = {
  width: 720,
  height: MAX_CHART_HEIGHT,
  padLeft: 28,
  padRight: 8,
  padTop: 28,
  padBottom: 20,
};

/**
 * Computes 1:1 CSS-pixel SVG bounds matching the live container width so the chart
 * fills edge-to-edge with zero horizontal letterboxing and caps cleanly at MAX_CHART_HEIGHT.
 */
export function computeChartBounds(containerWidth: number, yMax: number): ChartBounds {
  const width = Math.max(260, Math.round(containerWidth));
  const height = Math.max(MIN_CHART_HEIGHT, Math.min(MAX_CHART_HEIGHT, Math.round(width * 0.4)));
  const padLeft = yMax >= 1000 ? 34 : yMax >= 100 ? 28 : 22;
  return {
    width,
    height,
    padLeft,
    padRight: 8,
    padTop: 28,
    padBottom: 20,
  };
}

const Y_CEILING_TIERS = [40, 50, 100, 150, 200, 300, 500, 1000] as const;

export const LIVE_SAMPLE_COUNT = 61; // 0..60 => exact 1s resolution from -60s to Now
const LIVE_TICK_LABELS: Record<number, string> = {
  0: "-60s",
  15: "-45s",
  30: "-30s",
  45: "-15s",
  60: "Now",
};

interface PhaseProfile {
  downRange: [number, number];
  upRange: [number, number];
  pingRange: [number, number];
}

export const TRAFFIC_PHASE_PROFILES: Record<TrafficPhase, PhaseProfile> = {
  "Light Browsing": { downRange: [0.12, 0.28], upRange: [0.04, 0.12], pingRange: [8, 10] },
  "4K Streaming": { downRange: [0.48, 0.74], upRange: [0.06, 0.16], pingRange: [10, 13] },
  "Heavy Download": { downRange: [0.82, 0.97], upRange: [0.10, 0.22], pingRange: [14, 20] },
  "Video Call": { downRange: [0.30, 0.50], upRange: [0.32, 0.54], pingRange: [11, 15] },
  "Cloud Upload": { downRange: [0.22, 0.42], upRange: [0.64, 0.92], pingRange: [13, 19] },
};

const PHASE_ORDER: TrafficPhase[] = [
  "Light Browsing",
  "4K Streaming",
  "Heavy Download",
  "Video Call",
  "Cloud Upload",
];

// Compact keyframes interpolated across 61 1-second samples so initial paint showcases all 5 regimes
const OPENING_SEGMENTS: Array<{
  endIdx: number;
  phase: TrafficPhase;
  downBase: number;
  downAmp: number;
  upBase: number;
  upAmp: number;
}> = [
  { endIdx: 11, phase: "Light Browsing", downBase: 0.19, downAmp: 0.05, upBase: 0.07, upAmp: 0.025 },
  { endIdx: 25, phase: "4K Streaming", downBase: 0.61, downAmp: 0.09, upBase: 0.11, upAmp: 0.03 },
  { endIdx: 37, phase: "Video Call", downBase: 0.40, downAmp: 0.07, upBase: 0.44, upAmp: 0.08 },
  { endIdx: 48, phase: "Cloud Upload", downBase: 0.31, downAmp: 0.06, upBase: 0.78, upAmp: 0.10 },
  { endIdx: 60, phase: "Heavy Download", downBase: 0.89, downAmp: 0.075, upBase: 0.16, upAmp: 0.04 },
];

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function liveTooltipTime(idx: number): string {
  const secsAgo = LIVE_SAMPLE_COUNT - 1 - idx;
  return secsAgo <= 0 ? "Now" : `-${secsAgo}s`;
}

/**
 * Extracts a numeric Mbps speed from plan names like "40 Mbps Unlimited Data",
 * "FAB5-40MB", "MetroNet-100", or "Fiber 200M" when explicit kbps metadata is missing.
 */
export function parseMbpsFromPlanName(planName?: string | null): number | null {
  if (!planName) return null;
  const unitMatch = planName.match(/(\d{2,4})\s*(?:mbps|mb\b|m\b)/i);
  if (unitMatch) {
    const parsed = Number(unitMatch[1]);
    if (Number.isFinite(parsed) && parsed >= 5 && parsed <= 10000) return parsed;
  }
  const trailingMatch = planName.match(/(?:-| )(\d{2,4})$/);
  if (trailingMatch) {
    const parsed = Number(trailingMatch[1]);
    if (Number.isFinite(parsed) && parsed >= 5 && parsed <= 10000) return parsed;
  }
  return null;
}

export function resolvePlanCeilings(
  planDownloadMbps?: number | null,
  planUploadMbps?: number | null,
  planName?: string | null
): { planDown: number; planUp: number } {
  const planDown =
    typeof planDownloadMbps === "number" && Number.isFinite(planDownloadMbps) && planDownloadMbps > 0
      ? planDownloadMbps
      : parseMbpsFromPlanName(planName) ?? 100;
  const planUp =
    typeof planUploadMbps === "number" && Number.isFinite(planUploadMbps) && planUploadMbps > 0
      ? planUploadMbps
      : planDown;
  return { planDown, planUp };
}

export function computeYAxisCeiling(
  planDownloadMbps?: number | null,
  observedPeak = 0,
  planName?: string | null
): number {
  const { planDown } = resolvePlanCeilings(planDownloadMbps, null, planName);
  const target = Math.max(planDown, observedPeak);
  for (const tier of Y_CEILING_TIERS) {
    if (tier >= target) return tier;
  }
  return Math.ceil(target / 200) * 200;
}

export function buildYTicks(yMax: number): number[] {
  return [yMax, Math.round(yMax * 0.75), Math.round(yMax * 0.5), Math.round(yMax * 0.25), 0];
}

/**
 * Simulated 1-second live 60s window seeded from the subscriber's actual plan ceiling.
 * Ceiling: client-side multi-phase synthetic traffic walk (no live per-second telemetry API yet).
 * Upgrade path: replace createInitialLiveSimulation / stepLiveSimulation in LiveTrafficCard
 * with a WebSocket or 1s polling stream from the NAS/OLT telemetry endpoint.
 */
export function createInitialLiveSamples(
  planDown: number,
  planUp: number,
  isOnline: boolean
): TrafficPoint[] {
  const points: TrafficPoint[] = [];
  let prevDownRatio = 0.16;
  let prevUpRatio = 0.06;

  for (let idx = 0; idx < LIVE_SAMPLE_COUNT; idx++) {
    const seg =
      OPENING_SEGMENTS.find((s) => idx <= s.endIdx) ?? OPENING_SEGMENTS[OPENING_SEGMENTS.length - 1];
    const waveA = Math.sin(idx * 0.55) * 0.65 + Math.cos(idx * 1.15) * 0.35;
    const waveB = Math.cos(idx * 0.48) * 0.6 + Math.sin(idx * 1.05) * 0.4;

    const targetDownRatio = clamp(seg.downBase + waveA * seg.downAmp, 0.08, 0.965);
    const targetUpRatio = clamp(seg.upBase + waveB * seg.upAmp, 0.04, 0.92);

    // Smooth transition across phase boundaries so the opening spline has organic ramps
    prevDownRatio = idx === 0 ? targetDownRatio : prevDownRatio + (targetDownRatio - prevDownRatio) * 0.45;
    prevUpRatio = idx === 0 ? targetUpRatio : prevUpRatio + (targetUpRatio - prevUpRatio) * 0.45;

    points.push({
      label: LIVE_TICK_LABELS[idx] ?? "",
      tooltipLabel: liveTooltipTime(idx),
      downloadMbps: isOnline ? round1(clamp(planDown * prevDownRatio, 0, planDown)) : 0,
      uploadMbps: isOnline ? round1(clamp(planUp * prevUpRatio, 0, planUp)) : 0,
      phase: isOnline ? seg.phase : undefined,
    });
  }

  return points;
}

export function createInitialLiveSimulation(
  planDown: number,
  planUp: number,
  isOnline: boolean
): LiveSimulationState {
  const points = createInitialLiveSamples(planDown, planUp, isOnline);
  return {
    points,
    phase: "Heavy Download",
    ticksLeft: 4,
    pingMs: isOnline ? 15 : 0,
  };
}

function pickNextPhase(current: TrafficPhase, rand: () => number): TrafficPhase {
  const candidates = PHASE_ORDER.filter((p) => p !== current);
  const idx = Math.min(candidates.length - 1, Math.floor(rand() * candidates.length));
  return candidates[idx];
}

export function stepLiveSimulation(
  prev: LiveSimulationState,
  planDown: number,
  planUp: number,
  isOnline: boolean,
  rand: () => number = Math.random
): LiveSimulationState {
  if (!isOnline) {
    return createInitialLiveSimulation(planDown, planUp, false);
  }

  let phase = prev.phase;
  let ticksLeft = prev.ticksLeft - 1;
  if (ticksLeft <= 0) {
    phase = pickNextPhase(phase, rand);
    ticksLeft = 6 + Math.floor(rand() * 5); // 6..10 seconds per traffic regime
  }

  const profile = TRAFFIC_PHASE_PROFILES[phase];
  const basePoints =
    prev.points.length === LIVE_SAMPLE_COUNT
      ? prev.points
      : createInitialLiveSamples(planDown, planUp, true);
  const last = basePoints[basePoints.length - 1];

  const [dMin, dMax] = profile.downRange;
  const [uMin, uMax] = profile.upRange;
  const targetDown = planDown * (dMin + rand() * (dMax - dMin));
  const targetUp = planUp * (uMin + rand() * (uMax - uMin));

  // Smooth 1s exponential blend so values continuously shift without jarring spikes
  const nextDown = round1(
    clamp(last.downloadMbps + (targetDown - last.downloadMbps) * 0.38, planDown * 0.06, planDown * 0.97)
  );
  const nextUp = round1(
    clamp(last.uploadMbps + (targetUp - last.uploadMbps) * 0.38, planUp * 0.03, planUp * 0.94)
  );

  const [pMin, pMax] = profile.pingRange;
  const targetPing = pMin + rand() * (pMax - pMin);
  const pingMs = Math.round(clamp(prev.pingMs + (targetPing - prev.pingMs) * 0.4, 8, 22));

  const shifted = [
    ...basePoints.slice(1),
    {
      label: "Now",
      tooltipLabel: "Now",
      downloadMbps: nextDown,
      uploadMbps: nextUp,
      phase,
    },
  ].map((pt, idx) => ({
    ...pt,
    label: LIVE_TICK_LABELS[idx] ?? "",
    tooltipLabel: liveTooltipTime(idx),
  }));

  return {
    points: shifted,
    phase,
    ticksLeft,
    pingMs,
  };
}

function formatShortDayOfMonth(yyyyMmDd: string): string {
  const d = new Date(`${yyyyMmDd}T00:00:00`);
  if (Number.isNaN(d.getTime())) return yyyyMmDd.slice(5);
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

function formatTooltipDay(yyyyMmDd: string): string {
  const d = new Date(`${yyyyMmDd}T00:00:00`);
  if (Number.isNaN(d.getTime())) return yyyyMmDd;
  return d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
}

/**
 * Estimates daily download/upload Mbps throughput curves from real daily GB totals
 * when the user switches the card pill to 7 Days or 30 Days.
 * Ceiling: BharatRadius usage API reports daily byte totals, not per-day Mbps peaks.
 * Upgrade path: swap directly to real daily peak/avg Mbps once backend exposes them.
 */
export function buildHistoricalThroughput(
  days: CustomerUsageDay[],
  range: 7 | 30,
  planDown: number,
  planUp: number
): TrafficPoint[] {
  if (days.length === 0) {
    return Array.from({ length: Math.min(range, 7) }, (_, i) => ({
      label: `Day ${i + 1}`,
      tooltipLabel: `Day ${i + 1}`,
      downloadMbps: 0,
      uploadMbps: 0,
      totalGb: 0,
    }));
  }

  const maxDownGb = Math.max(0.1, ...days.map((d) => d.downloadGb));
  const maxUpGb = Math.max(0.1, ...days.map((d) => d.uploadGb));

  return days.map((d, idx) => {
    const downRatio = d.downloadGb / maxDownGb;
    const upRatio = d.uploadGb / maxUpGb;
    const jitter = ((idx % 3) - 1) * 0.04;
    const downFactor = d.downloadGb <= 0 ? 0 : clamp(0.18 + 0.76 * downRatio + jitter, 0.14, 0.96);
    const upFactor = d.uploadGb <= 0 ? 0 : clamp(0.10 + 0.58 * upRatio - jitter * 0.5, 0.06, 0.76);
    return {
      label: range === 7 ? formatDayLabel(d.day) : formatShortDayOfMonth(d.day),
      tooltipLabel: formatTooltipDay(d.day),
      downloadMbps: round1(clamp(planDown * downFactor, 0, planDown * 0.96)),
      uploadMbps: round1(clamp(planUp * upFactor, 0, planUp * 0.85)),
      totalGb: round1(d.totalGb),
    };
  });
}

export function summarizeTrafficWindow(points: TrafficPoint[]): TrafficSummary {
  if (points.length === 0) {
    return {
      currentDown: 0,
      currentUp: 0,
      avgDown: 0,
      avgUp: 0,
      peakDown: 0,
      peakUp: 0,
      peakDownIndex: 0,
    };
  }

  let sumDown = 0;
  let sumUp = 0;
  let peakDown = -1;
  let peakUp = -1;
  let peakDownIndex = 0;

  for (let i = 0; i < points.length; i++) {
    const pt = points[i];
    sumDown += pt.downloadMbps;
    sumUp += pt.uploadMbps;
    if (pt.downloadMbps > peakDown) {
      peakDown = pt.downloadMbps;
      peakDownIndex = i;
    }
    if (pt.uploadMbps > peakUp) {
      peakUp = pt.uploadMbps;
    }
  }

  const last = points[points.length - 1];
  return {
    currentDown: round1(last.downloadMbps),
    currentUp: round1(last.uploadMbps),
    avgDown: round1(sumDown / points.length),
    avgUp: round1(sumUp / points.length),
    peakDown: round1(Math.max(0, peakDown)),
    peakUp: round1(Math.max(0, peakUp)),
    peakDownIndex,
  };
}

export function toChartCoords(
  values: number[],
  yMax: number,
  bounds: ChartBounds = CHART_BOUNDS
): Array<{ x: number; y: number }> {
  const plotW = bounds.width - bounds.padLeft - bounds.padRight;
  const plotH = bounds.height - bounds.padTop - bounds.padBottom;
  const safeYMax = Math.max(1, yMax);
  const count = values.length;

  if (count === 0) return [];
  if (count === 1) {
    const clampedVal = clamp(values[0], 0, safeYMax);
    return [
      {
        x: round1(bounds.padLeft + plotW / 2),
        y: round1(bounds.padTop + plotH * (1 - clampedVal / safeYMax)),
      },
    ];
  }

  return values.map((val, idx) => {
    const clampedVal = clamp(val, 0, safeYMax);
    const x = bounds.padLeft + (idx / (count - 1)) * plotW;
    const y = bounds.padTop + plotH * (1 - clampedVal / safeYMax);
    return { x: round1(x), y: round1(y) };
  });
}

/**
 * Catmull-Rom to cubic Bézier SVG path with clamped control points so curves
 * stay strictly within [minY, maxY] and never dip below the X-axis baseline.
 */
export function buildSplinePath(
  coords: Array<{ x: number; y: number }>,
  minY: number,
  maxY: number
): string {
  if (coords.length === 0) return "";
  if (coords.length === 1) return `M ${coords[0].x} ${coords[0].y}`;

  const segments: string[] = [`M ${coords[0].x} ${coords[0].y}`];
  const tension = 0.2;

  for (let i = 0; i < coords.length - 1; i++) {
    const p0 = coords[i - 1] ?? coords[i];
    const p1 = coords[i];
    const p2 = coords[i + 1];
    const p3 = coords[i + 2] ?? p2;

    const cp1x = round1(p1.x + (p2.x - p0.x) * tension);
    const cp1y = round1(clamp(p1.y + (p2.y - p0.y) * tension, minY, maxY));
    const cp2x = round1(p2.x - (p3.x - p1.x) * tension);
    const cp2y = round1(clamp(p2.y - (p3.y - p1.y) * tension, minY, maxY));

    segments.push(`C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`);
  }

  return segments.join(" ");
}

export function buildAreaPath(
  linePath: string,
  coords: Array<{ x: number; y: number }>,
  baselineY: number
): string {
  if (!linePath || coords.length === 0) return "";
  const first = coords[0];
  const last = coords[coords.length - 1];
  return `${linePath} L ${last.x} ${baselineY} L ${first.x} ${baselineY} Z`;
}
