"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronDown, Infinity as InfinityIcon } from "lucide-react";
import { useCustomerData } from "@/components/customer/CustomerDataContext";
import {
  formatDateShort,
  formatDayLabel,
  formatDuration,
  formatTimeShort,
} from "@/components/customer/data/formatters";
import { Sticker } from "@/components/customer/ui/Sticker";
import { UsageChartBarsSkeleton, UsagePageSkeleton } from "@/components/customer/ui/CustomerSkeletons";
import { LiveTrafficCard } from "@/components/customer/usage/LiveTrafficCard";
import type { TrafficViewMode } from "@/components/customer/usage/liveTrafficUtils";

function formatFullWeekdayDate(yyyyMmDd: string): string {
  const d = new Date(`${yyyyMmDd}T00:00:00`);
  if (Number.isNaN(d.getTime())) return yyyyMmDd;
  return d.toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "short",
  });
}

export default function CustomerUsagePage() {
  const { fetched, overview, plans, usage, loadingUsage, loadUsage } = useCustomerData();
  const [trafficView, setTrafficView] = useState<TrafficViewMode>("live");
  const [range, setRange] = useState<7 | 30>(7);
  const [expandedDay, setExpandedDay] = useState<string | null>(null);

  const handleTrafficViewChange = (next: TrafficViewMode) => {
    setTrafficView(next);
    if (next === 7 || next === 30) {
      setRange(next);
    }
  };

  useEffect(() => {
    loadUsage(range);
  }, [range, loadUsage]);

  const currentPlan = plans.find((p) => p.current) ?? null;
  const isOnline = overview?.snapshot?.online !== false;

  const days = usage?.days ?? [];
  const reversedDays = [...days].reverse();

  // Auto-expand the newest day (matching Stitch's expanded first row)
  useEffect(() => {
    if (reversedDays.length > 0 && !expandedDay) {
      setExpandedDay(reversedDays[0].day);
    }
  }, [reversedDays.length]);

  const maxGb = Math.max(1, ...days.map((d) => d.totalGb));
  const sessions = usage?.sessions ?? [];
  const totalDownloadGb = days.reduce((acc, d) => acc + d.downloadGb, 0);
  const totalUploadGb = days.reduce((acc, d) => acc + d.uploadGb, 0);

  // Scale download/upload for cycle display when cycle total > days window (e.g. Demo 142.6 GB)
  const cycleUsedGb = usage?.cycle?.usedGb ?? usage?.totalUsedGb ?? 0;
  const cycleCapGb = usage?.cycle?.capGb ?? null;
  const cycleRemainingGb = cycleCapGb ? Math.max(0, Math.round(cycleCapGb - cycleUsedGb)) : null;
  const cyclePercentUsed = usage?.cycle?.percentUsed ?? (cycleCapGb ? Math.min(100, Math.round((cycleUsedGb / cycleCapGb) * 100)) : 0);
  const fupCapped = cycleCapGb !== null && (cycleRemainingGb === 0 || cyclePercentUsed >= 100);
  const fupWarning = cycleCapGb !== null && !fupCapped && cyclePercentUsed >= 80;
  const ratio =
    totalDownloadGb + totalUploadGb > 0 && cycleUsedGb > totalDownloadGb + totalUploadGb
      ? cycleUsedGb / (totalDownloadGb + totalUploadGb)
      : 1;
  const displayDownGb = Math.round(totalDownloadGb * ratio * 10) / 10;
  const displayUpGb = Math.round(totalUploadGb * ratio * 10) / 10;

  if ((!fetched.usage || loadingUsage) && !usage) {
    return <UsagePageSkeleton />;
  }

  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      {/* Mobile Top Pill Switcher: Router & WiFi | Data Usage */}
      <div className="flex rounded-full border border-[#E5E7EB] bg-white p-1 md:hidden">
        <Link
          href="/customer/wifi"
          className="flex-1 rounded-full py-2 text-center text-xs font-semibold text-zinc-500"
        >
          Router &amp; WiFi
        </Link>
        <span className="flex-1 rounded-full bg-[#FFF0F6] py-2 text-center text-xs font-extrabold text-[#B80056]">
          Data Usage
        </span>
      </div>

      {/* Header */}
      <header className="min-w-0">
        <h1 className="font-outfit text-[22px] font-extrabold leading-tight text-zinc-900 sm:text-[28px] lg:text-[30px]">
          Data Usage &amp; Live Traffic
        </h1>
        <p className="mt-0.5 text-[13px] text-zinc-500 sm:text-[15px]">
          Real-time download and upload speed on your fiber line, plus weekly and monthly usage.
        </p>
      </header>

      {/* Row 1: Full-Width Hero Card: Live Network Traffic */}
      <LiveTrafficCard
        view={trafficView}
        onViewChange={handleTrafficViewChange}
        planDownloadMbps={overview?.profile?.planDownloadMbps ?? currentPlan?.downloadMbps}
        planUploadMbps={overview?.profile?.planUploadMbps ?? currentPlan?.uploadMbps}
        planName={overview?.profile?.planName ?? currentPlan?.name}
        isOnline={isOnline}
        days={days}
      />

      {/* Row 2: 2 Spacious Cards (7 cols + 5 cols) */}
      <section className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-12 items-stretch">
        {/* Left 7 cols: Weekly Internet Usage */}
        <article className="card-elevation flex flex-col justify-between gap-4 rounded-[20px] border border-[#E5E7EB] bg-white p-4 sm:gap-5 sm:rounded-[24px] sm:p-6 lg:col-span-7 lg:p-7">
          <div className="flex flex-col gap-3">
            <div className="flex items-start gap-3 sm:gap-4">
              <Sticker name="data-bars" size={36} alt="Data usage chart" className="sm:h-11 sm:w-11" />
              <div className="min-w-0">
                <h2 className="font-outfit text-[18px] font-extrabold text-zinc-900 sm:text-[20px]">
                  {range === 7 ? "Weekly Internet Usage" : "30-Day Internet Usage"}
                </h2>
                <p className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className="font-outfit text-[30px] font-extrabold leading-none tabular-nums text-zinc-900 sm:text-[38px]">
                    {usage ? `${usage.totalUsedGb.toFixed(1)} GB` : "—"}
                  </span>
                  <span className="font-body text-[13px] font-normal text-zinc-500 sm:text-[15px]">
                    used in last {range} days
                  </span>
                </p>
              </div>
            </div>

            {usage?.peakDay && (
              <div>
                <span className="inline-block rounded-full bg-[#FFF0F6] px-3 py-1 text-[12px] font-semibold tabular-nums text-[#B80056] sm:text-[13px]">
                  Peak day: {formatDayLabel(usage.peakDay.day)} · {usage.peakDay.totalGb.toFixed(1)} GB
                </span>
              </div>
            )}
          </div>

          {/* Airy vertical bar chart — padded horizontally so outer labels never clip at 320px/375px */}
          {loadingUsage ? (
            <UsageChartBarsSkeleton />
          ) : days.length > 0 ? (
            <div className="overflow-x-auto px-2 pb-1 sm:px-1">
              <div
                className={`grid h-44 items-end gap-1.5 pt-4 sm:h-48 sm:gap-3 ${
                  days.length <= 7 ? "grid-cols-7" : "min-w-[560px]"
                }`}
                style={
                  days.length > 7
                    ? { gridTemplateColumns: `repeat(${days.length}, minmax(20px, 1fr))` }
                    : undefined
                }
              >
                {days.map((d) => {
                  const heightPct = Math.max(12, Math.round((d.totalGb / maxGb) * 86));
                  const isPeak = usage?.peakDay?.day === d.day;
                  const isSelected = expandedDay === d.day;
                  return (
                    <button
                      key={d.day}
                      type="button"
                      onClick={() => setExpandedDay(d.day)}
                      aria-pressed={isSelected}
                      className="group flex h-full min-w-0 flex-col items-center justify-end gap-1.5 rounded-lg py-0.5 transition-colors hover:bg-zinc-50 cursor-pointer"
                      title={`${d.day}: ${d.totalGb.toFixed(1)} GB (click to inspect)`}
                    >
                      <span
                        className={`text-[11px] tabular-nums whitespace-nowrap sm:text-[12px] ${
                          isPeak || isSelected ? "font-extrabold text-[#B80056]" : "font-semibold text-zinc-500"
                        }`}
                      >
                        {days.length <= 10 || isPeak || isSelected ? (
                          <>
                            <span className="sm:hidden">{d.totalGb.toFixed(1)}</span>
                            <span className="hidden sm:inline">{d.totalGb.toFixed(1)} GB</span>
                          </>
                        ) : (
                          ""
                        )}
                      </span>
                      <div className="flex w-full flex-1 items-end justify-center">
                        <div
                          className={`w-full max-w-10 rounded-t-lg transition-all ${
                            isPeak
                              ? ""
                              : isSelected
                                ? "bg-zinc-300"
                                : "bg-[#F1F5F9] group-hover:bg-zinc-200"
                          }`}
                          style={
                            isPeak
                              ? {
                                  height: `${heightPct}%`,
                                  background: "linear-gradient(180deg, #FF007A 0%, #FF5757 100%)",
                                }
                              : { height: `${heightPct}%` }
                          }
                        />
                      </div>
                      <span
                        className={`text-[11px] sm:text-[13px] ${
                          isPeak || isSelected ? "font-extrabold text-[#B80056]" : "text-zinc-500"
                        }`}
                      >
                        {days.length <= 7 ? formatDayLabel(d.day) : d.day.slice(8)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="flex h-44 items-center justify-center rounded-xl bg-[#F7F8FA] text-sm text-zinc-500">
              No usage recorded for this period yet.
            </div>
          )}
        </article>

        {/* Right 5 cols: Monthly Data Limit */}
        <article className="card-elevation flex flex-col justify-between gap-4 rounded-[20px] border border-[#E5E7EB] bg-white p-4 sm:gap-5 sm:rounded-[24px] sm:p-6 lg:col-span-5 lg:p-7">
          <div>
            <h2 className="font-outfit text-[18px] font-extrabold text-zinc-900 sm:text-[20px]">
              Monthly Data Limit
            </h2>
            <p className="mt-2 font-outfit text-[30px] font-extrabold leading-none tabular-nums text-zinc-900 sm:text-[38px]">
              {cycleUsedGb.toFixed(1)} GB
            </p>
            <p className="mt-1 text-[13px] text-zinc-500 sm:text-[15px]">
              {usage?.cycle?.start
                ? `used this billing cycle (${formatDateShort(usage.cycle.start)}${overview?.profile?.planExpiry ? ` – ${formatDateShort(overview.profile.planExpiry)}` : ""})`
                : `used in the last ${range} days`}
            </p>
          </div>

          {cycleCapGb ? (
            <div
              className={`flex flex-col gap-2 rounded-[12px] border p-3.5 sm:gap-2.5 sm:p-4 ${
                fupCapped
                  ? "border-rose-200 bg-rose-50 text-rose-800"
                  : fupWarning
                    ? "border-amber-200 bg-amber-50 text-amber-900"
                    : "border-[#E5E7EB] bg-[#ECFDF5] text-[#065F46]"
              }`}
            >
              <p className="font-outfit text-[15px] font-extrabold sm:text-[16px]">
                {fupCapped
                  ? "Monthly data limit reached"
                  : fupWarning
                    ? `Running low · ${cycleRemainingGb?.toLocaleString("en-IN")} GB remaining`
                    : `Plenty of data left · ${cycleRemainingGb?.toLocaleString("en-IN")} GB remaining`}
              </p>
              <p className="text-[13px] tabular-nums sm:text-[14px]">
                {cyclePercentUsed}% of {cycleCapGb.toLocaleString("en-IN")} GB monthly limit used
              </p>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-white">
                <div
                  className={`h-full rounded-full ${
                    fupCapped ? "bg-rose-600" : fupWarning ? "bg-amber-500" : "bg-[#16A34A]"
                  }`}
                  style={{ width: `${Math.max(8, Math.min(100, cyclePercentUsed))}%` }}
                />
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-1.5 rounded-[12px] border border-[#E5E7EB] bg-[#ECFDF5] p-3.5 sm:p-4">
              <div className="flex items-center gap-2 font-outfit text-[15px] font-extrabold text-[#065F46] sm:text-[16px]">
                <InfinityIcon className="h-5 w-5 shrink-0" />
                <span>Unlimited Data Plan</span>
              </div>
              <p className="text-[13px] text-[#065F46] sm:text-[14px]">
                No monthly data cap on your current plan. Browse freely without speed throttling.
              </p>
            </div>
          )}

          <div className="grid grid-cols-2 divide-x divide-[#E5E7EB] border-t border-[#E5E7EB] pt-4">
            <div className="pr-3 sm:pr-4">
              <p className="text-[12px] font-medium text-zinc-500">Downloaded</p>
              <p className="mt-1 font-outfit text-[20px] font-extrabold tabular-nums text-zinc-900 sm:text-[22px]">
                {displayDownGb.toFixed(1)} GB
              </p>
            </div>
            <div className="pl-3 sm:pl-4">
              <p className="text-[12px] font-medium text-zinc-500">Uploaded</p>
              <p className="mt-1 font-outfit text-[20px] font-extrabold tabular-nums text-zinc-900 sm:text-[22px]">
                {displayUpGb.toFixed(1)} GB
              </p>
            </div>
          </div>
        </article>
      </section>

      {/* Row 2: Full-Width Calm Card: Daily Usage History */}
      <section className="card-elevation flex flex-col gap-4 rounded-[20px] border border-[#E5E7EB] bg-white p-4 sm:rounded-[24px] sm:p-6 lg:p-7">
        <div>
          <h2 className="font-outfit text-[18px] font-extrabold text-zinc-900 sm:text-[20px]">
            Daily Usage History
          </h2>
          <p className="mt-0.5 text-[13px] text-zinc-500 sm:text-[15px]">
            Click any day to view session timing and download/upload split.
          </p>
        </div>

        {reversedDays.length === 0 ? (
          <div className="rounded-xl bg-[#F7F8FA] p-6 text-center text-sm text-zinc-500">
            Daily usage rows will appear here as your router stays online.
          </div>
        ) : (
          <div className="flex flex-col divide-y divide-[#E5E7EB]">
            {reversedDays.map((dayItem) => {
              const isExpanded = expandedDay === dayItem.day;
              const matchingSession = sessions.find(
                (s) => s.startedAt?.slice(0, 10) === dayItem.day || s.updatedAt?.slice(0, 10) === dayItem.day
              );
              const sessionTiming = matchingSession?.startedAt
                ? `${formatTimeShort(matchingSession.startedAt)} – ${matchingSession.stoppedAt ? formatTimeShort(matchingSession.stoppedAt) : "Active now"}`
                : formatDuration(dayItem.sessionSecs);
              const ipAddr =
                matchingSession?.framedIp ||
                overview?.snapshot?.lastSession?.framedIp ||
                overview?.profile?.staticIp ||
                "—";

              return (
                <div key={dayItem.day} className="flex flex-col gap-3 py-3.5 first:pt-0 last:pb-0">
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => setExpandedDay(isExpanded ? null : dayItem.day)}
                    className="flex w-full items-center justify-between gap-3 text-left cursor-pointer"
                  >
                    <p
                      className={`min-w-0 font-outfit text-[15px] text-zinc-900 sm:text-[16px] ${
                        isExpanded ? "font-extrabold" : "font-semibold"
                      }`}
                    >
                      {formatFullWeekdayDate(dayItem.day)}
                    </p>
                    <div className="flex items-center gap-3 shrink-0 sm:gap-4">
                      <span
                        className={`text-[13px] tabular-nums text-zinc-900 sm:text-[14px] ${
                          isExpanded ? "font-extrabold" : "font-semibold"
                        }`}
                      >
                        {dayItem.totalGb.toFixed(1)} GB
                      </span>
                      <span className="text-[13px] tabular-nums text-zinc-500 sm:text-[14px]">
                        {formatDuration(dayItem.sessionSecs)}
                      </span>
                      <ChevronDown
                        aria-hidden="true"
                        className={`h-4 w-4 text-zinc-400 transition-transform duration-200 ${
                          isExpanded ? "rotate-180 text-zinc-700" : ""
                        }`}
                      />
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#E5E7EB] bg-[#F7F8FA] p-3 text-[13px] sm:grid-cols-4 sm:gap-4 sm:px-4 sm:py-3 sm:text-[14px]">
                      <div className="min-w-0">
                        <p className="text-[11px] text-zinc-500 sm:text-[12px]">Session</p>
                        <p className="mt-0.5 break-words font-semibold tabular-nums text-zinc-900">
                          {sessionTiming}
                        </p>
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] text-zinc-500 sm:text-[12px]">Download</p>
                        <p className="mt-0.5 font-semibold tabular-nums text-zinc-900">
                          {dayItem.downloadGb.toFixed(1)} GB
                        </p>
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] text-zinc-500 sm:text-[12px]">Upload</p>
                        <p className="mt-0.5 font-semibold tabular-nums text-zinc-900">
                          {dayItem.uploadGb.toFixed(1)} GB
                        </p>
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] text-zinc-500 sm:text-[12px]">IP</p>
                        <p className="mt-0.5 break-all font-mono text-[12px] font-semibold tabular-nums text-zinc-900 sm:text-[13px]">
                          {ipAddr}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
