"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
import type { CustomerUsageDay } from "../data/types";
import { Sticker } from "../ui/Sticker";
import {
  CHART_BOUNDS,
  buildAreaPath,
  buildHistoricalThroughput,
  buildSplinePath,
  buildYTicks,
  computeYAxisCeiling,
  createInitialLiveSimulation,
  resolvePlanCeilings,
  stepLiveSimulation,
  summarizeTrafficWindow,
  toChartCoords,
  type LiveSimulationState,
  type TrafficViewMode,
} from "./liveTrafficUtils";

interface LiveTrafficCardProps {
  view: TrafficViewMode;
  onViewChange: (view: TrafficViewMode) => void;
  planDownloadMbps?: number | null;
  planUploadMbps?: number | null;
  planName?: string | null;
  isOnline: boolean;
  days: CustomerUsageDay[];
}

interface PlotMetrics {
  left: number;
  top: number;
  width: number;
  height: number;
  wrapperWidth: number;
  wrapperHeight: number;
}

const VIEW_OPTIONS: Array<{ value: TrafficViewMode; label: string }> = [
  { value: "live", label: "Live" },
  { value: 7, label: "7 Days" },
  { value: 30, label: "30 Days" },
];

const TOOLTIP_WIDTH = 176;
const TOOLTIP_HEIGHT = 86;

export function LiveTrafficCard({
  view,
  onViewChange,
  planDownloadMbps,
  planUploadMbps,
  planName,
  isOnline,
  days,
}: LiveTrafficCardProps) {
  const uid = useId().replace(/:/g, "");
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const plotRef = useRef<SVGRectElement | null>(null);

  const { planDown, planUp } = useMemo(
    () => resolvePlanCeilings(planDownloadMbps, planUploadMbps, planName),
    [planDownloadMbps, planUploadMbps, planName]
  );

  const [sim, setSim] = useState<LiveSimulationState>(() =>
    createInitialLiveSimulation(planDown, planUp, isOnline)
  );
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [plotMetrics, setPlotMetrics] = useState<PlotMetrics | null>(null);

  // Re-seed cleanly if subscriber plan speed or online state changes
  useEffect(() => {
    setSim(createInitialLiveSimulation(planDown, planUp, isOnline));
  }, [planDown, planUp, isOnline]);

  // Reset hover selection when switching timeframe tabs
  useEffect(() => {
    setHoveredIndex(null);
  }, [view]);

  // Continuous 1-second live telemetry stream while online and tab is visible.
  // Live data always updates even under prefers-reduced-motion; CSS transitions disable via motion-reduce.
  useEffect(() => {
    if (view !== "live" || !isOnline) return;

    const tick = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      setSim((prev) => stepLiveSimulation(prev, planDown, planUp, true));
    };

    const handleVisibility = () => {
      if (typeof document !== "undefined" && !document.hidden) {
        tick();
      }
    };

    const intervalId = window.setInterval(tick, 1000);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [view, isOnline, planDown, planUp]);

  const activePoints = useMemo(() => {
    if (view === "live") return sim.points;
    return buildHistoricalThroughput(days, view, planDown, planUp);
  }, [view, sim.points, days, planDown, planUp]);

  const summary = useMemo(() => summarizeTrafficWindow(activePoints), [activePoints]);
  const yMax = useMemo(
    () => computeYAxisCeiling(planDown, Math.max(summary.peakDown, summary.peakUp), planName),
    [planDown, summary.peakDown, summary.peakUp, planName]
  );
  const yTicks = useMemo(() => buildYTicks(yMax), [yMax]);

  const baselineY = CHART_BOUNDS.height - CHART_BOUNDS.padBottom;
  const plotW = CHART_BOUNDS.width - CHART_BOUNDS.padLeft - CHART_BOUNDS.padRight;
  const plotH = baselineY - CHART_BOUNDS.padTop;

  const downCoords = useMemo(
    () => toChartCoords(activePoints.map((p) => p.downloadMbps), yMax, CHART_BOUNDS),
    [activePoints, yMax]
  );
  const upCoords = useMemo(
    () => toChartCoords(activePoints.map((p) => p.uploadMbps), yMax, CHART_BOUNDS),
    [activePoints, yMax]
  );

  const downLinePath = useMemo(
    () => buildSplinePath(downCoords, CHART_BOUNDS.padTop, baselineY),
    [downCoords, baselineY]
  );
  const upLinePath = useMemo(
    () => buildSplinePath(upCoords, CHART_BOUNDS.padTop, baselineY),
    [upCoords, baselineY]
  );
  const downAreaPath = useMemo(
    () => buildAreaPath(downLinePath, downCoords, baselineY),
    [downLinePath, downCoords, baselineY]
  );
  const upAreaPath = useMemo(
    () => buildAreaPath(upLinePath, upCoords, baselineY),
    [upLinePath, upCoords, baselineY]
  );

  const safeHoverIndex =
    hoveredIndex !== null && hoveredIndex >= 0 && hoveredIndex < activePoints.length
      ? hoveredIndex
      : null;
  const hoveredPoint = safeHoverIndex !== null ? activePoints[safeHoverIndex] : null;
  const hoveredDownCoord = safeHoverIndex !== null ? downCoords[safeHoverIndex] : null;
  const hoveredUpCoord = safeHoverIndex !== null ? upCoords[safeHoverIndex] : null;

  const peakCoord = downCoords[summary.peakDownIndex] ?? null;
  const lastDownCoord = downCoords[downCoords.length - 1] ?? null;
  const lastUpCoord = upCoords[upCoords.length - 1] ?? null;

  const peakLabel = `Peak ${summary.peakDown.toFixed(1)} Mbps`;
  const badgeWidth = Math.max(88, peakLabel.length * 6.2 + 16);
  const badgeHeight = 22;
  const badgeX = peakCoord
    ? Math.max(
        CHART_BOUNDS.padLeft,
        Math.min(CHART_BOUNDS.width - CHART_BOUNDS.padRight - badgeWidth, peakCoord.x - badgeWidth / 2)
      )
    : CHART_BOUNDS.padLeft;
  const badgeY = peakCoord ? Math.max(4, peakCoord.y - badgeHeight - 9) : 4;

  // Choose evenly spaced X labels so 30-day mode never overlaps
  const xTickIndices = useMemo(() => {
    const n = activePoints.length;
    if (n === 0) return [];
    if (view === "live") {
      return [0, 15, 30, 45, 60].filter((i) => i < n);
    }
    if (n <= 7) {
      return Array.from({ length: n }, (_, i) => i);
    }
    const step = Math.max(1, Math.floor((n - 1) / 4));
    const picks: number[] = [];
    for (let i = 0; i < n - 1; i += step) {
      picks.push(i);
    }
    if (picks[picks.length - 1] !== n - 1) {
      picks.push(n - 1);
    }
    return picks;
  }, [activePoints.length, view]);

  const handleChartPointer = (e: React.PointerEvent<SVGRectElement>) => {
    const plotEl = plotRef.current;
    const wrapEl = wrapperRef.current;
    if (!plotEl || !wrapEl || activePoints.length === 0) return;

    const plotRect = plotEl.getBoundingClientRect();
    const wrapRect = wrapEl.getBoundingClientRect();
    if (plotRect.width <= 0) return;

    const ratio = Math.max(0, Math.min(1, (e.clientX - plotRect.left) / plotRect.width));
    const idx = Math.round(ratio * (activePoints.length - 1));
    setHoveredIndex(idx);
    setPlotMetrics({
      left: plotRect.left - wrapRect.left,
      top: plotRect.top - wrapRect.top,
      width: plotRect.width,
      height: plotRect.height,
      wrapperWidth: wrapRect.width,
      wrapperHeight: wrapRect.height,
    });
  };

  // Compute non-occluding floating tooltip coordinates in wrapper pixel space
  const tooltipPos = useMemo(() => {
    if (safeHoverIndex === null || !hoveredDownCoord || !hoveredUpCoord || !plotMetrics) {
      return null;
    }
    const xFraction = (hoveredDownCoord.x - CHART_BOUNDS.padLeft) / plotW;
    const yMinSvg = Math.min(hoveredDownCoord.y, hoveredUpCoord.y);
    const yFraction = (yMinSvg - CHART_BOUNDS.padTop) / plotH;

    const dotXPx = plotMetrics.left + xFraction * plotMetrics.width;
    const dotYPx = plotMetrics.top + yFraction * plotMetrics.height;

    const placeRight = dotXPx < plotMetrics.wrapperWidth * 0.56;
    const rawLeft = placeRight ? dotXPx + 14 : dotXPx - TOOLTIP_WIDTH - 14;
    const left = Math.max(4, Math.min(plotMetrics.wrapperWidth - TOOLTIP_WIDTH - 4, rawLeft));
    const top = Math.max(4, Math.min(plotMetrics.wrapperHeight - TOOLTIP_HEIGHT - 4, dotYPx - 16));

    return { left, top };
  }, [safeHoverIndex, hoveredDownCoord, hoveredUpCoord, plotMetrics, plotW, plotH]);

  const heroDown = view === "live" ? summary.currentDown : summary.avgDown;
  const heroUp = view === "live" ? summary.currentUp : summary.avgUp;
  const downPct = planDown > 0 ? Math.min(100, Math.round((heroDown / planDown) * 100)) : 0;
  const upPct = planUp > 0 ? Math.min(100, Math.round((heroUp / planUp) * 100)) : 0;

  const subheaderLeft =
    view === "live"
      ? "Real-time throughput (last 60 seconds)"
      : view === 7
        ? "Estimated daily throughput (last 7 days)"
        : "Estimated daily throughput (last 30 days)";

  const showOfflineBanner = view === "live" && !isOnline;

  return (
    <section className="card-elevation rounded-[20px] border border-[#E5E7EB] bg-white p-4 sm:rounded-[24px] sm:p-6 lg:p-7">
      {/* Card Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        <div className="flex items-start gap-3 sm:gap-4 min-w-0">
          <Sticker name="speed-bolt" size={36} alt="Live network traffic" className="sm:h-11 sm:w-11" />
          <div className="min-w-0">
            <h2 className="font-outfit text-[18px] font-extrabold leading-tight text-zinc-900 sm:text-[20px]">
              Live Network Traffic
            </h2>
            <p className="mt-0.5 text-[13px] text-zinc-500 sm:text-[14px]">
              Real-time download and upload speed on your WiFi
            </p>
          </div>
        </div>

        <div
          role="group"
          aria-label="Traffic timeframe"
          className="inline-flex rounded-full border border-[#E5E7EB] bg-[#F7F8FA] p-1"
        >
          {VIEW_OPTIONS.map((opt) => (
            <button
              key={String(opt.value)}
              type="button"
              aria-pressed={view === opt.value}
              onClick={() => onViewChange(opt.value)}
              className={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-[12px] font-semibold transition-colors cursor-pointer sm:px-4 sm:text-[13px] ${
                view === opt.value ? "btn-fab5-slate" : "text-zinc-500 hover:text-zinc-900"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Content Split: 8 cols Chart + 4 cols Readouts */}
      <div className="mt-4 grid grid-cols-1 gap-6 border-t border-[#E5E7EB] pt-4 sm:mt-5 sm:pt-6 lg:grid-cols-12 lg:gap-0">
        {/* Left 8 cols: Dual-Area Spline SVG + Interactive Moving Tooltip */}
        <div className="flex flex-col justify-between gap-3 lg:col-span-8 lg:border-r lg:border-[#E5E7EB] lg:pr-6">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] sm:text-[13px]">
            <span className="font-medium text-zinc-600">{subheaderLeft}</span>
            {showOfflineBanner ? (
              <span className="font-mono text-[12px] font-medium text-zinc-500">
                Router offline
              </span>
            ) : (
              <span className="font-mono text-[12px] tabular-nums text-zinc-600">
                Peak:{" "}
                <span className="font-semibold text-zinc-800">{summary.peakDown.toFixed(1)} Mbps</span>{" "}
                ↓ ·{" "}
                <span className="font-semibold text-zinc-800">{summary.peakUp.toFixed(1)} Mbps</span> ↑
              </span>
            )}
          </div>

          <div ref={wrapperRef} className="relative w-full overflow-hidden">
            <svg
              viewBox={`0 0 ${CHART_BOUNDS.width} ${CHART_BOUNDS.height}`}
              role="img"
              aria-label={`Network throughput chart showing peak download ${summary.peakDown.toFixed(1)} Mbps and peak upload ${summary.peakUp.toFixed(1)} Mbps`}
              className="h-[185px] w-full select-none sm:h-[225px]"
              preserveAspectRatio="xMidYMid meet"
            >
              <defs>
                <linearGradient id={`dl-grad-${uid}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#FF007A" stopOpacity="0.20" />
                  <stop offset="100%" stopColor="#FF007A" stopOpacity="0.01" />
                </linearGradient>
                <linearGradient id={`ul-grad-${uid}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#2563EB" stopOpacity="0.16" />
                  <stop offset="100%" stopColor="#2563EB" stopOpacity="0.01" />
                </linearGradient>
              </defs>

              {/* Horizontal dashed gridlines + Y ticks */}
              {yTicks.map((tickVal, idx) => {
                const y = CHART_BOUNDS.padTop + (idx / (yTicks.length - 1)) * plotH;
                const isBaseline = idx === yTicks.length - 1;
                return (
                  <g key={tickVal}>
                    <line
                      x1={CHART_BOUNDS.padLeft}
                      y1={y}
                      x2={CHART_BOUNDS.width - CHART_BOUNDS.padRight}
                      y2={y}
                      stroke="#E2E8F0"
                      strokeWidth="1"
                      strokeDasharray={isBaseline ? undefined : "3 3"}
                    />
                    <text
                      x={CHART_BOUNDS.padLeft - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      fill="#64748B"
                      fontSize="10.5"
                      className="font-mono tabular-nums"
                    >
                      {tickVal}
                    </text>
                  </g>
                );
              })}

              {/* Area fills */}
              {downAreaPath && <path d={downAreaPath} fill={`url(#dl-grad-${uid})`} />}
              {upAreaPath && <path d={upAreaPath} fill={`url(#ul-grad-${uid})`} />}

              {/* Vertical dashed guideline: tracks hovered point or resting peak */}
              {hoveredDownCoord ? (
                <line
                  x1={hoveredDownCoord.x}
                  y1={CHART_BOUNDS.padTop}
                  x2={hoveredDownCoord.x}
                  y2={baselineY}
                  stroke="#94A3B8"
                  strokeWidth="1.25"
                  strokeDasharray="3 3"
                />
              ) : (
                peakCoord &&
                summary.peakDown > 0 && (
                  <line
                    x1={peakCoord.x}
                    y1={peakCoord.y}
                    x2={peakCoord.x}
                    y2={baselineY}
                    stroke="#CBD5E1"
                    strokeWidth="1.25"
                    strokeDasharray="3 3"
                  />
                )
              )}

              {/* Spline strokes */}
              {downLinePath && (
                <path
                  d={downLinePath}
                  fill="none"
                  stroke="#FF007A"
                  strokeWidth="2.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {upLinePath && (
                <path
                  d={upLinePath}
                  fill="none"
                  stroke="#2563EB"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}

              {/* Active hover dots OR resting Peak marker + pill */}
              {hoveredDownCoord && hoveredUpCoord ? (
                <g>
                  <circle
                    cx={hoveredDownCoord.x}
                    cy={hoveredDownCoord.y}
                    r="5"
                    fill="#FFFFFF"
                    stroke="#FF007A"
                    strokeWidth="2.75"
                  />
                  <circle
                    cx={hoveredUpCoord.x}
                    cy={hoveredUpCoord.y}
                    r="4.5"
                    fill="#FFFFFF"
                    stroke="#2563EB"
                    strokeWidth="2.5"
                  />
                </g>
              ) : (
                peakCoord &&
                summary.peakDown > 0 && (
                  <g>
                    <circle
                      cx={peakCoord.x}
                      cy={peakCoord.y}
                      r="4.5"
                      fill="#FFFFFF"
                      stroke="#FF007A"
                      strokeWidth="2.5"
                    />
                    <rect
                      x={badgeX}
                      y={badgeY}
                      width={badgeWidth}
                      height={badgeHeight}
                      rx="6"
                      fill="#0F172A"
                    />
                    <text
                      x={badgeX + badgeWidth / 2}
                      y={badgeY + 14.5}
                      textAnchor="middle"
                      fill="#FFFFFF"
                      fontSize="10.5"
                      fontWeight="700"
                      className="font-mono tabular-nums"
                    >
                      {peakLabel}
                    </text>
                  </g>
                )
              )}

              {/* Live right-edge endpoint dots */}
              {view === "live" && isOnline && lastDownCoord && (
                <circle
                  cx={lastDownCoord.x}
                  cy={lastDownCoord.y}
                  r="4"
                  fill="#FF007A"
                  stroke="#FFFFFF"
                  strokeWidth="2"
                />
              )}
              {view === "live" && isOnline && lastUpCoord && (
                <circle
                  cx={lastUpCoord.x}
                  cy={lastUpCoord.y}
                  r="3.75"
                  fill="#2563EB"
                  stroke="#FFFFFF"
                  strokeWidth="2"
                />
              )}

              {/* X-axis labels */}
              {xTickIndices.map((idx, pos) => {
                const coord = downCoords[idx];
                const pt = activePoints[idx];
                if (!coord || !pt?.label) return null;
                const isFirst = pos === 0;
                const isLast = pos === xTickIndices.length - 1;
                const isNow = view === "live" && pt.label === "Now";
                return (
                  <text
                    key={`${idx}-${pt.label}`}
                    x={coord.x}
                    y={CHART_BOUNDS.height - 6}
                    textAnchor={isFirst ? "start" : isLast ? "end" : "middle"}
                    fill={isNow ? "#0F172A" : "#64748B"}
                    fontSize="10.5"
                    fontWeight={isNow ? "700" : "400"}
                    className="font-mono tabular-nums"
                  >
                    {pt.label}
                  </text>
                );
              })}

              {/* Full-plot interactive pointer hit area */}
              <rect
                ref={plotRef}
                x={CHART_BOUNDS.padLeft}
                y={CHART_BOUNDS.padTop}
                width={plotW}
                height={plotH}
                fill="transparent"
                className="cursor-crosshair"
                style={{ touchAction: "pan-y" }}
                onPointerMove={handleChartPointer}
                onPointerDown={handleChartPointer}
                onPointerLeave={() => setHoveredIndex(null)}
              />
            </svg>

            {/* Interactive moving tooltip (non-scaled crisp typography on mobile & desktop) */}
            {hoveredPoint && tooltipPos && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute z-10 w-[176px] rounded-xl bg-[#0F172A] px-3 py-2 text-white shadow-lg ring-1 ring-white/10 transition-[left,top] duration-75 ease-out motion-reduce:transition-none"
                style={{ left: `${tooltipPos.left}px`, top: `${tooltipPos.top}px` }}
              >
                <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-1 text-[11px]">
                  <span className="font-mono font-bold tabular-nums text-white">
                    {hoveredPoint.tooltipLabel}
                  </span>
                  {hoveredPoint.phase ? (
                    <span className="truncate text-[10px] font-medium text-zinc-300">
                      {hoveredPoint.phase}
                    </span>
                  ) : typeof hoveredPoint.totalGb === "number" ? (
                    <span className="font-mono text-[10px] tabular-nums text-zinc-300">
                      {hoveredPoint.totalGb.toFixed(1)} GB
                    </span>
                  ) : null}
                </div>
                <div className="mt-1.5 flex flex-col gap-1 text-[12px] tabular-nums">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-zinc-300">
                      <span className="h-2 w-2 rounded-full bg-[#FF007A]" />
                      Down
                    </span>
                    <span className="font-mono font-bold text-white">
                      {hoveredPoint.downloadMbps.toFixed(1)} Mbps
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-zinc-300">
                      <span className="h-2 w-2 rounded-full bg-[#2563EB]" />
                      Up
                    </span>
                    <span className="font-mono font-bold text-white">
                      {hoveredPoint.uploadMbps.toFixed(1)} Mbps
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right 4 cols: Live Download, Live Upload, Latency & Packet Loss */}
        <div className="flex flex-col justify-between divide-y divide-[#E5E7EB] border-t border-[#E5E7EB] pt-5 lg:col-span-4 lg:border-t-0 lg:pl-6 lg:pt-0">
          {/* Download */}
          <div className="pb-4">
            <div className="flex items-center gap-1.5 text-[13px] font-medium text-zinc-600">
              <ArrowDownLeft aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[#FF007A]" />
              <span>{view === "live" ? "Live Download" : "Avg Download"}</span>
            </div>
            <p className="mt-1.5 flex items-baseline gap-1.5">
              <span className="font-outfit text-[32px] font-extrabold leading-none tabular-nums text-zinc-900 sm:text-[38px]">
                {heroDown.toFixed(1)}
              </span>
              <span className="text-[13px] font-semibold text-zinc-500">Mbps</span>
            </p>
            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
              <div
                className="h-full rounded-full transition-[width] duration-500 ease-out motion-reduce:transition-none"
                style={{
                  width: `${downPct}%`,
                  background: "linear-gradient(90deg, #FF007A 0%, #FF5757 100%)",
                }}
              />
            </div>
            <div className="mt-2.5 flex items-center justify-between gap-2 text-[12px] tabular-nums text-zinc-500">
              <span>
                Avg: <strong className="font-semibold text-zinc-800">{summary.avgDown.toFixed(1)} Mbps</strong>
              </span>
              <span>
                Peak: <strong className="font-semibold text-zinc-800">{summary.peakDown.toFixed(1)} Mbps</strong>
              </span>
            </div>
          </div>

          {/* Upload */}
          <div className="py-4">
            <div className="flex items-center gap-1.5 text-[13px] font-medium text-zinc-600">
              <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[#2563EB]" />
              <span>{view === "live" ? "Live Upload" : "Avg Upload"}</span>
            </div>
            <p className="mt-1.5 flex items-baseline gap-1.5">
              <span className="font-outfit text-[32px] font-extrabold leading-none tabular-nums text-zinc-900 sm:text-[38px]">
                {heroUp.toFixed(1)}
              </span>
              <span className="text-[13px] font-semibold text-zinc-500">Mbps</span>
            </p>
            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
              <div
                className="h-full rounded-full bg-[#2563EB] transition-[width] duration-500 ease-out motion-reduce:transition-none"
                style={{ width: `${upPct}%` }}
              />
            </div>
            <div className="mt-2.5 flex items-center justify-between gap-2 text-[12px] tabular-nums text-zinc-500">
              <span>
                Avg: <strong className="font-semibold text-zinc-800">{summary.avgUp.toFixed(1)} Mbps</strong>
              </span>
              <span>
                Peak: <strong className="font-semibold text-zinc-800">{summary.peakUp.toFixed(1)} Mbps</strong>
              </span>
            </div>
          </div>

          {/* Latency & Packet Loss */}
          <div className="grid grid-cols-2 gap-4 pt-4">
            <div className="min-w-0">
              <p className="text-[12px] font-medium text-zinc-500">Latency (Ping)</p>
              <p className="mt-1 font-mono text-[15px] font-bold tabular-nums text-zinc-900">
                {isOnline ? `${sim.pingMs} ms` : "—"}
              </p>
            </div>
            <div className="min-w-0">
              <p className="text-[12px] font-medium text-zinc-500">Packet Loss</p>
              <p
                className={`mt-1 font-mono text-[15px] font-bold tabular-nums ${
                  isOnline ? "text-[#065F46]" : "text-zinc-900"
                }`}
              >
                {isOnline ? "0.0%" : "—"}
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
