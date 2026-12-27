"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useCustomerData } from "@/components/customer/CustomerDataContext";
import { formatDuration, formatOpticalQuality, formatRelativeDate } from "@/components/customer/data/formatters";
import { CopyValue } from "@/components/customer/ui/CopyValue";
import { Sticker } from "@/components/customer/ui/Sticker";
import { WifiPageSkeleton } from "@/components/customer/ui/CustomerSkeletons";

export default function CustomerWifiPage() {
  const { fetched, overview, loadingOverview, wifi, loadingWifi, loadWifi } =
    useCustomerData();

  useEffect(() => {
    loadWifi();
  }, [loadWifi]);

  const profile = overview?.profile;
  const snapshot = wifi?.snapshot ?? overview?.snapshot;
  const device = wifi?.device;

  const isOnline = snapshot?.online === true;
  const uptime = formatDuration(snapshot?.lastSession?.durationSeconds);
  const optical = formatOpticalQuality(snapshot?.cpe?.opticalRxDbm);
  const liveIp = snapshot?.lastSession?.framedIp || profile?.staticIp || null;
  const routerMac = snapshot?.lastSession?.mac || device?.mac || profile?.macBinding || null;
  const hasStaticIp = Boolean(profile?.staticIp);

  if (
    ((!fetched.overview || loadingOverview) && !overview) ||
    ((!fetched.wifi || loadingWifi) && !wifi)
  ) {
    return <WifiPageSkeleton />;
  }

  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      {/* Mobile Top Pill Switcher: Router & WiFi | Data Usage */}
      <div className="flex rounded-full border border-[#E5E7EB] bg-white p-1 md:hidden">
        <span className="flex-1 rounded-full bg-[#FFF0F6] py-2 text-center text-xs font-extrabold text-[#B80056]">
          Router &amp; WiFi
        </span>
        <Link
          href="/customer/usage"
          className="flex-1 rounded-full py-2 text-center text-xs font-semibold text-zinc-500"
        >
          Data Usage
        </Link>
      </div>

      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <h1 className="font-outfit text-[22px] font-extrabold leading-tight text-zinc-900 sm:text-[28px] lg:text-[30px]">
            My WiFi
          </h1>
          <p className="mt-0.5 text-[13px] text-zinc-500 sm:text-[15px]">
            Check your live WiFi health or view your router setup details.
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-2 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13px] font-semibold sm:px-4 sm:py-2 sm:text-[14px] ${
            isOnline ? "bg-[#ECFDF5] text-[#065F46]" : "bg-zinc-100 text-zinc-600"
          }`}
        >
          <span className={`h-2.5 w-2.5 rounded-full ${isOnline ? "bg-[#16A34A]" : "bg-zinc-400"}`} />
          <span>{isOnline ? `Online · ${uptime}` : "Offline"}</span>
        </span>
      </header>

      {/* Row 1: Full-Width Live Connection Health (Concentric: 24px - 14px = 10px mobile; 28px - 16px = 12px desktop) */}
      <article className="card-elevation flex flex-col gap-4 rounded-[24px] border border-[#E5E7EB] bg-white p-3.5 sm:gap-5 sm:rounded-[28px] sm:p-4">
        <div className="flex items-center gap-3 px-1 pt-0.5 sm:gap-4 sm:px-1.5 sm:pt-1">
          <Sticker name="fiber-signal" size={40} alt="Fiber signal" className="sm:h-12 sm:w-12" />
          <div className="min-w-0">
            <h2 className="font-outfit text-[18px] font-extrabold leading-snug text-zinc-900 sm:text-[21px]">
              {isOnline ? "Your Fiber Line is Strong" : "Router Currently Offline"}
            </h2>
            <span className="mt-1 inline-block rounded-full bg-[#ECFDF5] px-3 py-0.5 text-[12px] font-semibold tabular-nums text-[#065F46]">
              {optical
                ? `Optical Signal: ${snapshot?.cpe?.opticalRxDbm} dBm`
                : `Area Hub: ${snapshot?.nasStatus?.popName || profile?.popArea || "Local"} · ${snapshot?.nasStatus?.status === "likely_down" ? "Issue" : "Up"}`}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 sm:gap-4">
          <div className="rounded-[10px] border border-[#E5E7EB] bg-[#F7F8FA] p-3.5 sm:rounded-[12px] sm:p-4">
            <p className="text-[12px] font-medium text-zinc-500">
              {snapshot?.cpe?.wifi?.ssid ? "WiFi Name (SSID)" : "Live IP Address"}
            </p>
            <p className="mt-1 break-all font-outfit text-[16px] font-extrabold tabular-nums text-zinc-900 sm:text-[17px]">
              {snapshot?.cpe?.wifi?.ssid || liveIp || "—"}
            </p>
          </div>

          <div className="rounded-[10px] border border-[#E5E7EB] bg-[#F7F8FA] p-3.5 sm:rounded-[12px] sm:p-4">
            <p className="text-[12px] font-medium text-zinc-500">
              {snapshot?.cpe?.wifi?.clients != null ? "Connected Devices" : "Plan Speed"}
            </p>
            <p className="mt-1 font-outfit text-[16px] font-extrabold tabular-nums text-zinc-900 sm:text-[17px]">
              {snapshot?.cpe?.wifi?.clients != null
                ? `${snapshot.cpe.wifi.clients} devices active`
                : profile?.planDownloadMbps
                  ? `${profile.planDownloadMbps} Mbps Unlimited`
                  : profile?.planName || "Fiber"}
            </p>
          </div>

          <div className="rounded-[10px] border border-[#E5E7EB] bg-[#F7F8FA] p-3.5 sm:rounded-[12px] sm:p-4">
            <p className="text-[12px] font-medium text-zinc-500">Online Since</p>
            <p className="mt-1 break-words font-outfit text-[15px] font-extrabold leading-snug tabular-nums text-zinc-900 sm:text-[16px]">
              {snapshot?.lastSession?.startedAt
                ? `${formatRelativeDate(snapshot.lastSession.startedAt)} (${uptime})`
                : uptime}
            </p>
          </div>

          <div className="rounded-[10px] border border-[#E5E7EB] bg-[#F7F8FA] p-3.5 sm:rounded-[12px] sm:p-4">
            <p className="text-[12px] font-medium text-zinc-500">Area POP Hub</p>
            <p className="mt-1 break-words font-outfit text-[15px] font-extrabold leading-snug text-zinc-900 sm:text-[16px]">
              {snapshot?.nasStatus?.nasName || snapshot?.nasStatus?.popName || profile?.popArea || "Local Fiber Hub"}
            </p>
          </div>
        </div>
      </article>

      {/* Row 2: Full-Width Technical Setup Details (1-col until lg so 768px never collides; stacks vertically on < sm) */}
      <section className="card-elevation flex flex-col gap-4 rounded-[18px] border border-[#E5E7EB] bg-white p-4 sm:gap-5 sm:rounded-[24px] sm:p-6 lg:p-7">
        <div>
          <h2 className="font-outfit text-[18px] font-extrabold text-zinc-900 sm:text-[20px]">
            Technical Setup Details
          </h2>
          <p className="mt-0.5 text-[13px] text-zinc-500 sm:text-[15px]">
            Always visible for you or your technician.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-x-10 gap-y-1 lg:grid-cols-2 lg:gap-y-4">
          <div className="flex flex-col items-start gap-2 border-b border-[#E5E7EB] py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            <div className="min-w-0">
              <p className="text-[14px] font-semibold text-zinc-900">Router Login ID (PPPoE)</p>
              <p className="text-[12px] text-zinc-500 sm:text-[13px]">Used to configure your WiFi router</p>
            </div>
            <CopyValue value={profile?.pppoeUsername} label="PPPoE Login ID" />
          </div>

          <div className="flex flex-col items-start gap-2 border-b border-[#E5E7EB] py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            <div className="min-w-0">
              <p className="text-[14px] font-semibold text-zinc-900">Live IP Address</p>
              <p className="text-[12px] text-zinc-500 sm:text-[13px]">Your current internet address</p>
            </div>
            <CopyValue value={liveIp} label="Live IP Address" />
          </div>

          <div className="flex flex-col items-start gap-2 border-b border-[#E5E7EB] py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            <div className="min-w-0">
              <p className="text-[14px] font-semibold text-zinc-900">Router Hardware ID (MAC)</p>
              <p className="text-[12px] text-zinc-500 sm:text-[13px]">Unique ID of your WiFi box</p>
            </div>
            <CopyValue value={routerMac} label="Router MAC" />
          </div>

          <div className="flex flex-col items-start gap-2 border-b border-[#E5E7EB] py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            <div className="min-w-0">
              <p className="text-[14px] font-semibold text-zinc-900">Customer ID</p>
              <p className="text-[12px] text-zinc-500 sm:text-[13px]">Quote this when calling support</p>
            </div>
            <CopyValue value={profile?.customerNumber} label="Customer ID" />
          </div>

          <div className="flex flex-col items-start gap-1.5 border-b border-[#E5E7EB] py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4 lg:border-b-0 lg:py-2">
            <div className="min-w-0">
              <p className="text-[14px] font-semibold text-zinc-900">Connection Type</p>
              <p className="text-[12px] text-zinc-500 sm:text-[13px]">Home Fiber broadband</p>
            </div>
            <span className="font-mono text-[13px] font-medium text-zinc-900 sm:text-right">
              FTTH · {(profile?.connectionType || "PPPoE").toUpperCase()} · {hasStaticIp ? "Static IP" : "Dynamic IP"}
            </span>
          </div>

          <div className="flex flex-col items-start gap-1.5 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4 lg:py-2">
            <div className="min-w-0 shrink-0">
              <p className="text-[14px] font-semibold text-zinc-900">Local Service Partner</p>
              <p className="text-[12px] text-zinc-500 sm:text-[13px]">Your local area fiber team</p>
            </div>
            <span className="break-words text-left text-[13px] font-semibold text-zinc-900 sm:text-right sm:text-[14px]">
              {profile?.resellerName || "Your Service Provider"}
              {profile?.resellerCode ? (
                <>
                  {" "}
                  <span className="whitespace-nowrap">({profile.resellerCode})</span>
                </>
              ) : (
                ""
              )}
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
