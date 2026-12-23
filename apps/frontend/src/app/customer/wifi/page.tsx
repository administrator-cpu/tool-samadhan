"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { useCustomerData } from "@/components/customer/CustomerDataContext";
import {
  formatDateShort,
  formatDuration,
  formatOpticalQuality,
  formatRelativeDate,
} from "@/components/customer/data/formatters";
import { CopyValue } from "@/components/customer/ui/CopyValue";
import { Sticker } from "@/components/customer/ui/Sticker";
import { WifiPageSkeleton } from "@/components/customer/ui/CustomerSkeletons";

export default function CustomerWifiPage() {
  const { fetched, overview, loadingOverview, wifi, loadingWifi, loadWifi, refreshLine, resetMac } =
    useCustomerData();
  const [refreshingLine, setRefreshingLine] = useState(false);
  const [confirmMacOpen, setConfirmMacOpen] = useState(false);
  const [resettingMac, setResettingMac] = useState(false);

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
  const macLocked = Boolean(profile?.macBinding);

  const handleRefreshLine = async () => {
    setRefreshingLine(true);
    await refreshLine();
    setRefreshingLine(false);
  };

  const handleResetMac = async () => {
    setResettingMac(true);
    const ok = await resetMac();
    setResettingMac(false);
    if (ok) setConfirmMacOpen(false);
  };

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
            Check your live WiFi health, refresh your connection, or view your router setup details.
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

      {/* Refused New Router MAC Alert */}
      {device?.refused?.mac && (
        <div className="flex flex-col gap-3 rounded-[18px] border border-amber-200 bg-[#FFFBEB] p-4 sm:flex-row sm:items-center sm:justify-between sm:rounded-[20px] sm:px-6">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div className="min-w-0">
              <p className="text-sm font-extrabold text-amber-950">New Router Blocked by MAC Lock</p>
              <p className="mt-0.5 text-xs text-amber-900">
                Router <span className="font-mono font-semibold break-all">{device.refused.mac}</span> tried to connect
                {device.refused.at ? ` on ${formatDateShort(device.refused.at)}` : ""}. Tap Reset MAC Lock if you replaced your WiFi box.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setConfirmMacOpen(true)}
            className="btn-fab5-slate w-full shrink-0 rounded-full px-4 py-2 text-xs font-semibold cursor-pointer sm:w-auto"
          >
            Reset MAC Lock
          </button>
        </div>
      )}

      {/* Row 1: 2 Spacious Cards (7 cols + 5 cols matching Stitch) */}
      <section className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-12 items-stretch">
        {/* Left 7 cols: Live Connection Health (Concentric: 24px - 14px = 10px mobile; 28px - 16px = 12px desktop) */}
        <article className="card-elevation flex flex-col justify-between gap-4 rounded-[24px] border border-[#E5E7EB] bg-white p-3.5 sm:gap-5 sm:rounded-[28px] sm:p-4 lg:col-span-7">
          <div className="flex flex-col gap-4 sm:gap-5">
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

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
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
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1 sm:gap-4">
            <button
              type="button"
              disabled={refreshingLine}
              onClick={handleRefreshLine}
              className="btn-fab5-primary inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-full px-6 py-3 text-[14px] font-extrabold shadow-sm transition-opacity hover:opacity-95 disabled:opacity-60 cursor-pointer sm:w-auto"
            >
              <RefreshCw className={`h-4 w-4 ${refreshingLine ? "animate-spin" : ""}`} />
              <span>{refreshingLine ? "Refreshing..." : "Refresh Connection"}</span>
            </button>
            <span className="text-[13px] text-zinc-500 sm:text-[14px]">
              Takes ~10 seconds · Does not change your WiFi password
            </span>
          </div>
        </article>

        {/* Right 5 cols: Router MAC Lock */}
        <article className="card-elevation flex flex-col justify-between gap-4 rounded-[24px] border border-[#E5E7EB] bg-white p-3.5 sm:rounded-[28px] sm:p-4 lg:col-span-5">
          <div className="flex flex-col gap-3.5 sm:gap-4">
            <div className="flex items-center gap-3 px-1 pt-0.5 sm:gap-3.5 sm:px-1.5 sm:pt-1">
              <Sticker name="router-restart" size={38} alt="Router MAC lock" className="sm:h-11 sm:w-11" />
              <div className="min-w-0">
                <h2 className="font-outfit text-[18px] font-extrabold text-zinc-900 sm:text-[20px]">
                  Router MAC Lock
                </h2>
                <span
                  className={`mt-1 inline-block rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${
                    macLocked
                      ? "bg-[#ECFDF5] text-[#065F46]"
                      : "bg-zinc-100 text-zinc-600"
                  }`}
                >
                  {macLocked ? "Protected" : "Not Locked"}
                </span>
              </div>
            </div>

            <p className="text-[14px] text-zinc-500 sm:text-[15px]">
              {macLocked
                ? "Your fiber line is locked to your home WiFi router so nobody else can connect to your account."
                : "Your active router MAC is detected automatically by RADIUS."}
            </p>

            <div className="flex flex-col gap-1 rounded-[10px] border border-[#E5E7EB] bg-[#F7F8FA] p-3.5 sm:rounded-[12px] sm:p-4">
              <p className="text-[12px] font-medium text-zinc-500">
                {macLocked ? "Bound Router MAC" : "Connected Router MAC"}
              </p>
              <p className="break-all font-mono text-[14px] font-semibold tabular-nums text-zinc-900 sm:text-[15px]">
                {routerMac || "—"}
              </p>
              <p className="text-[12px] text-zinc-500 sm:text-[13px]">
                {hasStaticIp ? "Static IP Connection" : "FTTH Home WiFi Router"}
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-3 pt-1">
            <p className="text-[13px] text-zinc-500 sm:text-[14px]">
              {hasStaticIp
                ? "Static IP connections require support assistance for router swaps."
                : "Bought a new WiFi router? Tap Reset MAC once, then plug in the new router."}
            </p>
            <div>
              <button
                type="button"
                disabled={hasStaticIp}
                onClick={() => setConfirmMacOpen(true)}
                className="w-full whitespace-nowrap rounded-full border border-[#D4D4D8] bg-white px-5 py-2.5 text-[13px] font-semibold text-[#3B4254] transition-colors hover:bg-zinc-50 disabled:opacity-50 cursor-pointer sm:w-auto"
              >
                Reset MAC Lock
              </button>
            </div>
          </div>
        </article>
      </section>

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
              {profile?.resellerName || "FAB5 Fiber"}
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

      {/* Confirm Reset MAC Dialog */}
      {confirmMacOpen && (
        <div className="customer-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-zinc-900/50 p-4 backdrop-blur-xs">
          <div className="customer-modal-panel w-full max-w-md rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-xl">
            <h3 className="font-outfit text-lg font-extrabold text-zinc-900">Reset Router MAC Lock?</h3>
            <p className="mt-2 text-sm leading-relaxed text-zinc-600">
              This clears the hardware lock on your current WiFi box so your new router can sign in automatically.
            </p>
            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmMacOpen(false)}
                className="rounded-full border border-[#D4D4D8] px-4 py-2 text-sm font-semibold text-zinc-700 hover:bg-zinc-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={resettingMac}
                onClick={handleResetMac}
                className="btn-fab5-primary rounded-full px-5 py-2 text-sm font-semibold disabled:opacity-60 cursor-pointer"
              >
                {resettingMac ? "Resetting..." : "Yes, Reset MAC"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
