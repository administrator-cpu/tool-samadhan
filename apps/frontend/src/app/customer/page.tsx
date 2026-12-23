"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Download, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { useCustomerData } from "@/components/customer/CustomerDataContext";
import {
  daysUntil,
  formatDateShort,
  formatInr,
  formatOpticalQuality,
  getFirstName,
  getGreeting,
} from "@/components/customer/data/formatters";
import { Sticker } from "@/components/customer/ui/Sticker";
import { HomePageSkeleton } from "@/components/customer/ui/CustomerSkeletons";

export default function CustomerHomePage() {
  const {
    mode,
    fetched,
    overview,
    loadingOverview,
    bills,
    loadBills,
    plans,
    loadPlans,
    tickets,
    refreshLine,
    createPaymentLink,
  } = useCustomerData();

  const [paying, setPaying] = useState(false);
  const [refreshingLine, setRefreshingLine] = useState(false);

  useEffect(() => {
    loadBills();
    loadPlans();
  }, [loadBills, loadPlans]);

  const profile = overview?.profile;
  const snapshot = overview?.snapshot;
  const currentPlan = plans.find((p) => p.current) || null;
  const daysLeft = daysUntil(profile?.planExpiry ?? snapshot?.expiresAt);
  const validityTotal = profile?.planValidityDays || currentPlan?.validityDays || 30;
  const progressPct =
    daysLeft !== null ? Math.max(4, Math.min(100, Math.round((daysLeft / validityTotal) * 100))) : 53;

  const isOnline = snapshot?.online === true;
  const openIncident =
    snapshot?.openIncident && snapshot.openIncident.status !== "resolved"
      ? snapshot.openIncident
      : null;

  const kycPending = (profile?.kycStatus || "").toLowerCase() === "pending";
  const activeTicket = tickets.find((t) =>
    ["OPEN", "IN_PROGRESS", "ESCALATED", "REOPENED"].includes(t.status)
  );
  const latestInvoice = bills?.invoices?.[0] ?? null;
  const amountDue = bills?.amountDueInr ?? 0;

  const optical = formatOpticalQuality(snapshot?.cpe?.opticalRxDbm);
  const downloadMbps = profile?.planDownloadMbps ?? currentPlan?.downloadMbps ?? null;
  const liveIp = snapshot?.lastSession?.framedIp || profile?.staticIp || null;

  const handleQuickRecharge = async () => {
    setPaying(true);
    await createPaymentLink({ planId: profile?.planId ?? currentPlan?.id });
    setPaying(false);
  };

  const handleRefreshLine = async () => {
    setRefreshingLine(true);
    await refreshLine();
    setRefreshingLine(false);
  };

  const handleDownloadLatestPdf = async () => {
    if (!latestInvoice) return;
    if (mode === "demo") {
      toast.success(`Demo Mode: Downloaded ${latestInvoice.number}.pdf`);
      return;
    }
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("accessToken") : null;
      const apiBase = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api").replace(/\/$/, "");
      const res = await fetch(`${apiBase}/end-user/invoices/${encodeURIComponent(latestInvoice.id)}/pdf`, {
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error("Unable to download invoice PDF right now.");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${latestInvoice.number}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      toast.error(err?.message || "Could not download invoice PDF.");
    }
  };

  if ((!fetched.overview || loadingOverview) && !overview) {
    return <HomePageSkeleton />;
  }

  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      {/* 1. Top Welcome Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <h1 className="font-outfit text-[22px] font-extrabold leading-tight text-zinc-900 sm:text-[28px] lg:text-[30px]">
            {getGreeting()}, {getFirstName(profile?.name)}
          </h1>
          <p className="mt-0.5 text-[13px] text-zinc-500 sm:text-[15px]">
            FAB5 Fiber · {profile?.popArea || snapshot?.nasStatus?.popName || "Home Fiber"} ·{" "}
            {profile?.billingType === "postpaid" ? "Postpaid" : "Prepaid"}
          </p>
        </div>

        <span
          className={`hidden md:inline-flex items-center gap-2 whitespace-nowrap rounded-full px-4 py-2 text-[14px] font-semibold ${
            isOnline ? "bg-[#ECFDF5] text-[#065F46]" : "bg-zinc-100 text-zinc-600"
          }`}
        >
          <span className={`h-2.5 w-2.5 rounded-full ${isOnline ? "bg-[#16A34A]" : "bg-zinc-400"}`} />
          <span>
            {isOnline ? "Your WiFi is Working" : snapshot === null ? "Checking WiFi..." : "WiFi Offline"}
          </span>
        </span>
      </header>

      {/* Conditional Area Outage Strip (ONLY when an open outage exists) */}
      {openIncident && (
        <section className="flex flex-col gap-3 rounded-[18px] border border-amber-200 bg-[#FFFBEB] p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:rounded-[20px] sm:px-6 sm:py-4">
          <div className="flex items-start gap-3 min-w-0 sm:items-center sm:gap-4">
            <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-amber-600 sm:mt-0 sm:h-7 sm:w-7" />
            <div className="min-w-0">
              <p className="font-outfit text-[15px] font-extrabold text-zinc-900">
                Area Fiber Maintenance in Progress
              </p>
              <p className="mt-0.5 text-[13px] text-zinc-600 sm:text-[14px]">
                {openIncident.message ||
                  "Our local fiber team is already working on an area hub interruption."}
              </p>
            </div>
          </div>
          {openIncident.eta && (
            <span className="w-fit shrink-0 rounded-full border border-amber-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-amber-900">
              Est. fix: {formatDateShort(openIncident.eta)}
            </span>
          )}
        </section>
      )}

      {/* 2. Important Reminder Strip (ONLY when KYC pending) */}
      {kycPending && (
        <section
          aria-label="Important KYC reminder"
          className="flex flex-col gap-3 rounded-[18px] border p-4 sm:rounded-[20px] sm:px-5 sm:py-4 lg:flex-row lg:items-center lg:justify-between lg:gap-4 lg:px-6"
          style={{ backgroundColor: "#FFFBEB", borderColor: "#FDE68A" }}
        >
          <div className="flex flex-col gap-1.5 min-w-0 sm:flex-row sm:items-center sm:gap-3.5">
            <div className="flex items-center gap-2.5 sm:contents">
              <Sticker name="kyc-id" size={30} alt="KYC document reminder" className="sm:h-9 sm:w-9" />
              <p className="font-outfit text-[15px] font-extrabold leading-snug text-zinc-900 sm:hidden">
                Important Reminder: 1 KYC document pending
              </p>
            </div>
            <div className="min-w-0">
              <p className="hidden font-outfit text-[15px] font-extrabold text-zinc-900 sm:block">
                Important Reminder: 1 KYC document pending
              </p>
              <p className="text-[13px] leading-snug text-zinc-600 sm:text-[14px]">
                Upload your Signed CAF form to keep your WiFi uninterrupted.
              </p>
            </div>
          </div>
          <Link
            href="/customer/account"
            className="btn-fab5-slate w-full shrink-0 whitespace-nowrap rounded-full px-5 py-2.5 text-center text-[13px] font-semibold transition-opacity hover:opacity-95 sm:w-fit"
          >
            Upload Document →
          </Link>
        </section>
      )}

      {/* 3. Live Help Request Strip (ONLY when an active ticket exists) */}
      {activeTicket && (
        <section
          aria-label="Active help request"
          className="card-elevation flex flex-col gap-3 rounded-[18px] border border-[#E5E7EB] bg-white p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:rounded-[20px] sm:px-6 sm:py-4"
        >
          <div className="flex items-start gap-3 min-w-0 sm:items-center sm:gap-4">
            <Sticker name="help-chat" size={32} alt="Help chat" className="sm:h-9 sm:w-9" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-outfit text-[15px] font-extrabold text-zinc-900">
                  Active Help Request · #{activeTicket.ticket_no}
                </p>
                <span className="whitespace-nowrap rounded-full bg-[#FEF3C7] px-2.5 py-0.5 text-[12px] font-semibold text-[#92400E]">
                  {activeTicket.status === "IN_PROGRESS" ? "In Progress" : activeTicket.status.replace(/_/g, " ")}
                </span>
              </div>
              <p className="mt-0.5 text-[13px] text-zinc-500 sm:text-[14px]">
                {activeTicket.subject || "WiFi Support"}
                {activeTicket.assigned_employee_name
                  ? ` · Engineer ${activeTicket.assigned_employee_name} is working on it`
                  : ""}
              </p>
            </div>
          </div>

          <div className="flex items-center shrink-0">
            <Link
              href={`/customer/help/${activeTicket.id}`}
              className="w-full rounded-full border border-[#D4D4D8] bg-white px-5 py-2.5 text-center text-[13px] font-semibold text-[#3B4254] transition-colors hover:bg-zinc-50 whitespace-nowrap sm:w-fit"
            >
              Open Chat →
            </Link>
          </div>
        </section>
      )}

      {/* 4. Full-Width Hero Card — Your Current Plan (60% / 40% Horizontal Split matching Stitch) */}
      <article
        aria-label="Your current WiFi plan"
        className="card-elevation flex flex-col gap-5 rounded-[18px] border border-[#E5E7EB] bg-white p-4 sm:gap-6 sm:rounded-[24px] sm:p-6 lg:flex-row lg:items-center lg:justify-between lg:gap-8 lg:p-7"
      >
        {/* Left 60% */}
        <div className="flex flex-col gap-4 lg:w-[60%]">
          <div className="flex items-center gap-3 sm:gap-3.5">
            <Sticker name="speed-bolt" size={36} alt="High speed plan" className="sm:h-11 sm:w-11" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-outfit text-[19px] font-extrabold leading-tight text-zinc-900 sm:text-[22px]">
                  {profile?.planName || currentPlan?.name || "Active Fiber Plan"}
                </h2>
                <span className="whitespace-nowrap rounded-full bg-[#FFF0F6] px-2.5 py-0.5 text-[11px] font-semibold text-[#B80056] sm:text-[12px]">
                  {profile?.billingType === "postpaid" ? "Postpaid" : "Prepaid"}
                </span>
              </div>
              <p className="mt-0.5 text-[13px] text-zinc-500 sm:text-[15px]">
                {downloadMbps ? `${downloadMbps} Mbps Unlimited Data` : "High-Speed Unlimited Fiber"}
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <p className="font-outfit text-[32px] font-extrabold leading-none tabular-nums text-zinc-900 sm:text-[42px]">
                {daysLeft !== null ? `${daysLeft} ${daysLeft === 1 ? "day" : "days"} left` : "Active"}
              </p>
              <span className="text-[13px] text-zinc-500 sm:text-[14px]">
                {profile?.planExpiry ? `Valid till ${formatDateShort(profile.planExpiry)}` : ""}
              </span>
            </div>
            <div
              className="h-2.5 w-full overflow-hidden rounded-full bg-[#F1F5F9] sm:h-3"
              role="progressbar"
              aria-valuenow={progressPct}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="h-full rounded-full bg-[#16A34A] transition-all duration-500"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* Right 40% */}
        <div className="flex flex-col gap-4 border-t border-[#E5E7EB] pt-4 sm:gap-5 sm:pt-5 lg:w-[40%] lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
          <div className="grid grid-cols-2 gap-3 sm:gap-4">
            <div>
              <p className="text-[12px] font-semibold text-zinc-500">Amount due</p>
              <p
                className={`mt-0.5 font-outfit text-[18px] font-extrabold tabular-nums ${
                  amountDue === 0 ? "text-[#065F46]" : "text-rose-600"
                }`}
              >
                {amountDue === 0 ? "₹0.00" : formatInr(amountDue)}
              </p>
              <p className={`text-[12px] sm:text-[13px] ${amountDue === 0 ? "text-[#065F46]" : "text-rose-600"}`}>
                {amountDue === 0 ? "Nothing to pay" : "Due now"}
              </p>
            </div>
            <div>
              <p className="text-[12px] font-semibold text-zinc-500">Next recharge</p>
              <p className="mt-0.5 font-outfit text-[18px] font-extrabold tabular-nums text-zinc-900">
                {currentPlan ? formatInr(currentPlan.priceInr) : "—"}
              </p>
              <p className="text-[12px] text-zinc-500 sm:text-[13px]">incl. GST</p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
            <button
              type="button"
              disabled={paying}
              onClick={handleQuickRecharge}
              className="btn-fab5-primary w-full whitespace-nowrap rounded-full px-6 py-3 text-[14px] font-extrabold shadow-sm transition-opacity hover:opacity-95 disabled:opacity-60 cursor-pointer sm:w-auto"
            >
              {paying ? "Opening..." : "Recharge Now →"}
            </button>
            <Link
              href="/customer/bills"
              className="w-full whitespace-nowrap rounded-full border border-[#D4D4D8] bg-white px-5 py-3 text-center text-[14px] font-semibold text-[#3B4254] transition-colors hover:bg-zinc-50 sm:w-auto"
            >
              Change Plan
            </Link>
          </div>
        </div>
      </article>

      {/* 5. Bottom Row — ONLY 2 Spacious Single-Purpose 50/50 Cards */}
      <section className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-2 items-stretch">
        {/* Left Card: Latest Bill */}
        <article className="card-elevation flex flex-col gap-4 rounded-[24px] border border-[#E5E7EB] bg-white p-3.5 sm:rounded-[28px] sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0 sm:gap-3">
              <Sticker name="bill-receipt" size={34} alt="Bill receipt" className="sm:h-10 sm:w-10" />
              <h2 className="truncate font-outfit text-[17px] font-extrabold text-zinc-900 sm:text-[20px]">
                Latest Bill
              </h2>
            </div>
            <Link
              href="/customer/bills"
              className="shrink-0 whitespace-nowrap text-[13px] font-semibold text-[#B80056] hover:underline sm:text-[14px]"
            >
              All bills →
            </Link>
          </div>

          {latestInvoice ? (
            <>
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-3">
                  <span className="font-outfit text-[28px] font-extrabold leading-none tabular-nums text-zinc-900 sm:text-[32px]">
                    {formatInr(latestInvoice.totalInr)}
                  </span>
                  <span className="rounded-full bg-[#ECFDF5] px-3 py-1 text-[12px] font-semibold capitalize text-[#065F46] sm:text-[13px]">
                    {latestInvoice.status || "Paid"}
                  </span>
                </div>
                <p className="mt-1 text-[14px] text-zinc-500 sm:text-[15px]">
                  {formatDateShort(latestInvoice.issueDate)} · {latestInvoice.number}
                </p>
              </div>

              <div className="mt-auto flex flex-wrap items-center gap-2.5 pt-1 sm:gap-3">
                <button
                  type="button"
                  onClick={handleDownloadLatestPdf}
                  className="btn-fab5-slate inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-4 py-2.5 text-[13px] font-semibold transition-opacity hover:opacity-95 cursor-pointer sm:px-5"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download PDF</span>
                </button>
                <Link
                  href="/customer/bills"
                  className="whitespace-nowrap rounded-full border border-[#D4D4D8] bg-white px-4 py-2.5 text-[13px] font-semibold text-[#3B4254] transition-colors hover:bg-zinc-50 sm:px-5"
                >
                  GST Invoice
                </Link>
              </div>
            </>
          ) : (
            <div className="flex flex-1 flex-col gap-3">
              <p className="text-[14px] text-zinc-500 sm:text-[15px]">
                No GST bills have been issued yet for this connection.
              </p>
              <div className="mt-auto pt-1">
                <Link
                  href="/customer/bills"
                  className="btn-fab5-slate inline-flex w-full items-center justify-center rounded-full px-5 py-2.5 text-[13px] font-semibold sm:w-fit"
                >
                  View Plans &amp; Recharge →
                </Link>
              </div>
            </div>
          )}
        </article>

        {/* Right Card: Your WiFi at a Glance (Concentric: 24px - 14px = 10px mobile; 28px - 16px = 12px desktop) */}
        <article className="card-elevation flex flex-col gap-4 rounded-[24px] border border-[#E5E7EB] bg-white p-3.5 sm:rounded-[28px] sm:p-4">
          <div className="flex items-center justify-between gap-2 px-1.5 pt-1 sm:px-2 sm:pt-1.5">
            <div className="flex items-center gap-2 min-w-0 sm:gap-3">
              <Sticker name="fiber-signal" size={30} alt="Fiber signal" className="sm:h-10 sm:w-10" />
              <h2 className="truncate font-outfit text-[15px] font-extrabold text-zinc-900 min-[360px]:text-[17px] sm:text-[20px]">
                Your WiFi at a Glance
              </h2>
            </div>
            <Link
              href="/customer/wifi"
              className="shrink-0 whitespace-nowrap text-[12px] font-semibold text-[#B80056] hover:underline min-[360px]:text-[13px] sm:text-[14px]"
            >
              My WiFi →
            </Link>
          </div>

          <div className="grid grid-cols-2 gap-3 rounded-[10px] border border-[#E5E7EB] bg-[#F7F8FA] p-3 sm:grid-cols-3 sm:rounded-[12px] sm:p-4">
            <div className="col-span-2 min-w-0 sm:col-span-1">
              <p className="text-[12px] text-zinc-500">
                {snapshot?.cpe?.wifi?.ssid ? "WiFi Name" : "Live IP"}
              </p>
              <p className="mt-0.5 break-all font-outfit text-[15px] font-extrabold tabular-nums text-zinc-900 sm:text-[16px]">
                {snapshot?.cpe?.wifi?.ssid || liveIp || "—"}
              </p>
            </div>
            <div className="min-w-0">
              <p className="text-[12px] text-zinc-500">
                {snapshot?.cpe?.wifi?.clients != null ? "Connected" : "Area Hub"}
              </p>
              <p className="mt-0.5 break-words font-outfit text-[15px] font-extrabold tabular-nums text-zinc-900 sm:text-[16px]">
                {snapshot?.cpe?.wifi?.clients != null
                  ? `${snapshot.cpe.wifi.clients} devices`
                  : snapshot?.nasStatus?.popName || profile?.popArea || "Up"}
              </p>
            </div>
            <div className="min-w-0">
              <p className="text-[12px] text-zinc-500">Signal</p>
              <p className="mt-0.5 font-outfit text-[15px] font-extrabold text-[#065F46] sm:text-[16px]">
                {optical ? optical.label.split(" ")[0] : isOnline ? "Strong" : "Offline"}
              </p>
            </div>
          </div>

          <div className="mt-auto flex flex-wrap items-center gap-2.5 pt-1 sm:gap-3">
            <button
              type="button"
              disabled={refreshingLine}
              onClick={handleRefreshLine}
              className="inline-flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-[#D4D4D8] bg-white px-5 py-2.5 text-[13px] font-semibold text-[#3B4254] transition-colors hover:bg-zinc-50 disabled:opacity-60 cursor-pointer sm:w-auto"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshingLine ? "animate-spin" : ""}`} />
              <span>{refreshingLine ? "Refreshing..." : "Refresh Connection"}</span>
            </button>
            <span className="text-[13px] text-zinc-500 sm:text-[14px]">Fixes slow WiFi in 10 seconds</span>
          </div>
        </article>
      </section>
    </div>
  );
}
