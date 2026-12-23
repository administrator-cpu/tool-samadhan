"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Infinity as InfinityIcon } from "lucide-react";
import { useCustomerData } from "@/components/customer/CustomerDataContext";
import {
  formatDateShort,
  formatDayLabel,
  formatDuration,
  formatTimeShort,
} from "@/components/customer/data/formatters";
import { Sticker } from "@/components/customer/ui/Sticker";
import { UsageChartBarsSkeleton, UsagePageSkeleton } from "@/components/customer/ui/CustomerSkeletons";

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
  const { fetched, overview, usage, loadingUsage, loadUsage } = useCustomerData();
  const [range, setRange] = useState<7 | 30>(7);
  const [expandedDay, setExpandedDay] = useState<string | null>(null);

  useEffect(() => {
    loadUsage(range);
  }, [range, loadUsage]);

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
    <div className="flex flex-col gap-6">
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
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-outfit text-[26px] font-extrabold leading-tight text-zinc-900 sm:text-[30px]">
            Data Usage
          </h1>
          <p className="mt-0.5 text-[15px] text-zinc-500">
            Simple view of how much internet your home used this week and month.
          </p>
        </div>

        <div
          role="group"
          aria-label="Usage timeframe"
          className="inline-flex rounded-full border border-[#E5E7EB] bg-white p-1"
        >
          {([7, 30] as const).map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={range === r}
              onClick={() => setRange(r)}
              className={`whitespace-nowrap rounded-full px-4 py-1.5 text-[13px] font-semibold transition-colors cursor-pointer ${
                range === r ? "btn-fab5-slate" : "text-zinc-500 hover:text-zinc-900"
              }`}
            >
              {r} Days
            </button>
          ))}
        </div>
      </header>

      {/* Row 1: 2 Spacious Cards (7 cols + 5 cols matching Stitch 1:1!) */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
        {/* Left 7 cols: Weekly Internet Usage */}
        <article className="card-elevation flex flex-col justify-between gap-5 rounded-[24px] border border-[#E5E7EB] bg-white p-6 sm:p-7 lg:col-span-7">
          <div className="flex flex-col gap-3">
            <div className="flex items-start gap-4">
              <Sticker name="data-bars" size={44} alt="Data usage chart" />
              <div>
                <h2 className="font-outfit text-[20px] font-bold text-zinc-900">
                  {range === 7 ? "Weekly Internet Usage" : "30-Day Internet Usage"}
                </h2>
                <p className="mt-1 font-outfit text-[34px] font-extrabold leading-none tabular-nums text-zinc-900 sm:text-[38px]">
                  {usage ? `${usage.totalUsedGb.toFixed(1)} GB` : "—"}{" "}
                  <span className="font-body text-[15px] font-normal text-zinc-500">
                    used in the last {range} days
                  </span>
                </p>
              </div>
            </div>

            {usage?.peakDay && (
              <div>
                <span className="inline-block rounded-full bg-[#FFF0F6] px-3 py-1 text-[13px] font-semibold tabular-nums text-[#B80056]">
                  Peak day: {formatDayLabel(usage.peakDay.day)} · {usage.peakDay.totalGb.toFixed(1)} GB
                </span>
              </div>
            )}
          </div>

          {/* Airy vertical bar chart — neutral soft-grey normal bars + vertical pink-coral peak bar */}
          {loadingUsage ? (
            <UsageChartBarsSkeleton />
          ) : days.length > 0 ? (
            <div className="overflow-x-auto pb-1">
              <div
                className={`grid h-48 items-end gap-3 pt-4 ${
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
                  return (
                    <div
                      key={d.day}
                      className="flex h-full flex-col items-center justify-end gap-1.5"
                      title={`${d.day}: ${d.totalGb.toFixed(1)} GB`}
                    >
                      <span
                        className={`text-[12px] tabular-nums whitespace-nowrap ${
                          isPeak ? "font-extrabold text-[#B80056]" : "font-semibold text-zinc-500"
                        }`}
                      >
                        {days.length <= 10 || isPeak ? `${d.totalGb.toFixed(1)} GB` : ""}
                      </span>
                      <div className="flex w-full flex-1 items-end justify-center">
                        <div
                          className={`w-full max-w-10 rounded-t-lg transition-all ${
                            isPeak ? "" : "bg-[#F1F5F9]"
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
                        className={`text-[13px] ${
                          isPeak ? "font-extrabold text-[#B80056]" : "text-zinc-500"
                        }`}
                      >
                        {days.length <= 7 ? formatDayLabel(d.day) : d.day.slice(8)}
                      </span>
                    </div>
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

        {/* Right 5 cols: Monthly Unlimited Allowance (FUP) */}
        <article className="card-elevation flex flex-col justify-between gap-5 rounded-[24px] border border-[#E5E7EB] bg-white p-6 sm:p-7 lg:col-span-5">
          <div>
            <h2 className="font-outfit text-[20px] font-bold text-zinc-900">
              Monthly Unlimited Allowance (FUP)
            </h2>
            <p className="mt-2 font-outfit text-[34px] font-extrabold leading-none tabular-nums text-zinc-900 sm:text-[38px]">
              {cycleUsedGb.toFixed(1)} GB
            </p>
            <p className="mt-1 text-[15px] text-zinc-500">
              {usage?.cycle?.start
                ? `used this billing cycle (${formatDateShort(usage.cycle.start)}${overview?.profile?.planExpiry ? ` – ${formatDateShort(overview.profile.planExpiry)}` : ""})`
                : `used in the last ${range} days`}
            </p>
          </div>

          {cycleCapGb ? (
            <div className="flex flex-col gap-2.5 rounded-xl border border-[#E5E7EB] bg-[#ECFDF5] p-4">
              <p className="font-outfit text-[16px] font-extrabold text-[#065F46]">
                Plenty of data left — {cycleRemainingGb?.toLocaleString("en-IN")} GB remaining
              </p>
              <p className="text-[14px] tabular-nums text-[#065F46]">
                {usage?.cycle?.percentUsed ?? 0}% of {cycleCapGb.toLocaleString("en-IN")} GB monthly FUP used
              </p>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-white">
                <div
                  className="h-full rounded-full bg-[#16A34A]"
                  style={{ width: `${Math.max(8, usage?.cycle?.percentUsed ?? 0)}%` }}
                />
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-1.5 rounded-xl border border-[#E5E7EB] bg-[#ECFDF5] p-4">
              <div className="flex items-center gap-2 font-outfit text-[16px] font-extrabold text-[#065F46]">
                <InfinityIcon className="h-5 w-5" />
                <span>Unlimited Data Plan</span>
              </div>
              <p className="text-[14px] text-[#065F46]">
                No monthly data cap on your current plan — browse freely without FUP slowdown.
              </p>
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div className="rounded-xl border border-[#E5E7EB] bg-[#F7F8FA] p-4">
              <p className="text-[12px] font-medium text-zinc-500">Downloaded</p>
              <p className="mt-1 font-outfit text-[22px] font-extrabold tabular-nums text-zinc-900">
                {displayDownGb.toFixed(1)} GB
              </p>
            </div>
            <div className="rounded-xl border border-[#E5E7EB] bg-[#F7F8FA] p-4">
              <p className="text-[12px] font-medium text-zinc-500">Uploaded</p>
              <p className="mt-1 font-outfit text-[22px] font-extrabold tabular-nums text-zinc-900">
                {displayUpGb.toFixed(1)} GB
              </p>
            </div>
          </div>
        </article>
      </section>

      {/* Row 2: Full-Width Calm Card: Daily Usage History */}
      <section className="card-elevation flex flex-col gap-4 rounded-[24px] border border-[#E5E7EB] bg-white p-6 sm:p-7">
        <div>
          <h2 className="font-outfit text-[20px] font-bold text-zinc-900">Daily Usage History</h2>
          <p className="mt-0.5 text-[15px] text-zinc-500">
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
                    onClick={() => setExpandedDay(isExpanded ? null : dayItem.day)}
                    className="flex w-full items-center justify-between gap-4 text-left cursor-pointer"
                  >
                    <p
                      className={`font-outfit text-[16px] text-zinc-900 ${
                        isExpanded ? "font-extrabold" : "font-semibold"
                      }`}
                    >
                      {formatFullWeekdayDate(dayItem.day)}
                    </p>
                    <div className="flex items-center gap-4 shrink-0">
                      <span
                        className={`text-[14px] tabular-nums text-zinc-900 ${
                          isExpanded ? "font-extrabold" : "font-semibold"
                        }`}
                      >
                        {dayItem.totalGb.toFixed(1)} GB
                      </span>
                      <span className="text-[14px] tabular-nums text-zinc-500">
                        {formatDuration(dayItem.sessionSecs)}
                      </span>
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="grid grid-cols-2 gap-4 rounded-xl border border-[#E5E7EB] bg-[#F7F8FA] px-4 py-3 text-[14px] sm:grid-cols-4">
                      <div>
                        <p className="text-[12px] text-zinc-500">Session</p>
                        <p className="mt-0.5 font-semibold tabular-nums text-zinc-900">
                          {sessionTiming}
                        </p>
                      </div>
                      <div>
                        <p className="text-[12px] text-zinc-500">Download</p>
                        <p className="mt-0.5 font-semibold tabular-nums text-zinc-900">
                          {dayItem.downloadGb.toFixed(1)} GB
                        </p>
                      </div>
                      <div>
                        <p className="text-[12px] text-zinc-500">Upload</p>
                        <p className="mt-0.5 font-semibold tabular-nums text-zinc-900">
                          {dayItem.uploadGb.toFixed(1)} GB
                        </p>
                      </div>
                      <div>
                        <p className="text-[12px] text-zinc-500">IP</p>
                        <p className="mt-0.5 font-mono text-[13px] font-semibold tabular-nums text-zinc-900">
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
