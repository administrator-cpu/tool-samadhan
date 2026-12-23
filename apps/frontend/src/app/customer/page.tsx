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
    <div className="flex flex-col gap-6">
      {/* 1. Top Welcome Bar */}
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-outfit text-[26px] font-bold leading-tight text-zinc-900 sm:text-[30px]">
            {getGreeting()}, {getFirstName(profile?.name)}
          </h1>
          <p className="mt-0.5 text-[15px] text-zinc-500">
            FAB5 Fiber · {profile?.popArea || snapshot?.nasStatus?.popName || "Home Fiber"} ·{" "}
            {profile?.billingType === "postpaid" ? "Postpaid" : "Prepaid"}
          </p>
        </div>

        <span
          className={`inline-flex items-center gap-2 whitespace-nowrap rounded-full px-4 py-2 text-[14px] font-semibold ${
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
        <section className="flex flex-col gap-4 rounded-[20px] border border-amber-200 bg-[#FFFBEB] px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4 min-w-0">
            <AlertTriangle className="h-7 w-7 shrink-0 text-amber-600" />
            <div className="min-w-0">
              <p className="font-outfit text-[15px] font-extrabold text-zinc-900">
                Area Fiber Maintenance in Progress
              </p>
              <p className="text-[14px] text-zinc-600">
                {openIncident.message ||
                  "Our local fiber team is already working on an area hub interruption."}
              </p>
            </div>
          </div>
          {openIncident.eta && (
            <span className="shrink-0 rounded-full border border-amber-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-amber-900">
              Est. fix: {formatDateShort(openIncident.eta)}
            </span>
          )}
        </section>
      )}

      {/* 2. Important Reminder Strip (ONLY when KYC pending) */}
      {kycPending && (
        <section
          aria-label="Important KYC reminder"
          className="flex flex-col gap-4 rounded-[20px] border px-6 py-4 sm:flex-row sm:items-center sm:justify-between"
          style={{ backgroundColor: "#FFFBEB", borderColor: "#FDE68A" }}
        >
          <div className="flex items-center gap-4 min-w-0">
            <Sticker name="kyc-id" size={36} alt="KYC document reminder" />
            <div className="min-w-0">
              <p className="font-outfit text-[15px] font-extrabold text-zinc-900">
                Important Reminder: 1 KYC document pending
              </p>
              <p className="text-[14px] text-zinc-600">
                Upload your Signed CAF form to keep your WiFi uninterrupted.
              </p>
            </div>
          </div>
          <Link
            href="/customer/account"
            className="btn-fab5-slate w-fit shrink-0 whitespace-nowrap rounded-full px-5 py-2.5 text-[13px] font-semibold transition-opacity hover:opacity-95"
          >
            Upload Document →
          </Link>
        </section>
      )}

      {/* 3. Live Help Request Strip (ONLY when an active ticket exists) */}
      {activeTicket && (
        <section
          aria-label="Active help request"
          className="card-elevation flex flex-wrap items-center justify-between gap-4 rounded-[20px] border border-[#E5E7EB] bg-white px-6 py-4"
        >
          <div className="flex items-center gap-4 min-w-0">
            <Sticker name="help-chat" size={36} alt="Help chat" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <p className="font-outfit text-[15px] font-extrabold text-zinc-900">
                  Active Help Request · #{activeTicket.ticket_no}
                </p>
                <span className="rounded-full bg-[#FEF3C7] px-2.5 py-0.5 text-[12px] font-semibold text-[#92400E]">
                  {activeTicket.status === "IN_PROGRESS" ? "In Progress" : activeTicket.status.replace(/_/g, " ")}
                </span>
              </div>
              <p className="mt-0.5 text-[14px] text-zinc-500">
                {activeTicket.subject || "WiFi Support"}
                {activeTicket.assigned_employee_name
                  ? ` · Engineer ${activeTicket.assigned_employee_name} is working on it`
                  : ""}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 shrink-0">
            <Link
              href={`/customer/help/${activeTicket.id}`}
              className="rounded-full border border-[#D4D4D8] bg-white px-5 py-2.5 text-[13px] font-semibold text-[#3B4254] transition-colors hover:bg-zinc-50 whitespace-nowrap"
            >
              Open Chat →
            </Link>
          </div>
        </section>
      )}

      {/* 4. Full-Width Hero Card — Your Current Plan (60% / 40% Horizontal Split matching Stitch) */}
      <article
        aria-label="Your current WiFi plan"
        className="card-elevation flex flex-col gap-6 rounded-[24px] border border-[#E5E7EB] bg-white p-6 sm:p-7 lg:flex-row lg:items-center lg:justify-between lg:gap-8"
      >
        {/* Left 60% */}
        <div className="flex flex-col gap-4 lg:w-[60%]">
          <div className="flex items-center gap-3.5">
            <Sticker name="speed-bolt" size={44} alt="High speed plan" />
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-outfit text-[22px] font-bold text-zinc-900">
                  {profile?.planName || currentPlan?.name || "Active Fiber Plan"}
                </h2>
                <span className="rounded-full bg-[#FFF0F6] px-2.5 py-0.5 text-[12px] font-semibold text-[#B80056]">
                  {profile?.billingType === "postpaid" ? "Postpaid" : "Prepaid"}
                </span>
              </div>
              <p className="text-[15px] text-zinc-500">
                {downloadMbps ? `${downloadMbps} Mbps Unlimited Data` : "High-Speed Unlimited Fiber"}
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <p className="font-outfit text-[36px] font-extrabold leading-none tabular-nums text-zinc-900 sm:text-[44px]">
                {daysLeft !== null ? `${daysLeft} ${daysLeft === 1 ? "day" : "days"} left` : "Active"}
              </p>
              <span className="text-[14px] text-zinc-500">
                {profile?.planExpiry ? `Valid till ${formatDateShort(profile.planExpiry)}` : ""}
              </span>
            </div>
            <div
              className="h-3 w-full overflow-hidden rounded-full bg-[#F1F5F9]"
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
        <div className="flex flex-col gap-5 border-t border-[#E5E7EB] pt-5 lg:w-[40%] lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <p className="text-[12px] font-semibold text-zinc-500">Amount due</p>
              <p
                className={`mt-0.5 font-outfit text-[18px] font-extrabold tabular-nums ${
                  amountDue === 0 ? "text-[#065F46]" : "text-rose-600"
                }`}
              >
                {amountDue === 0 ? "₹0.00" : formatInr(amountDue)}
              </p>
              <p className={`text-[13px] ${amountDue === 0 ? "text-[#065F46]" : "text-rose-600"}`}>
                {amountDue === 0 ? "Nothing to pay" : "Due now"}
              </p>
            </div>
            <div>
              <p className="text-[12px] font-semibold text-zinc-500">Next recharge</p>
              <p className="mt-0.5 font-outfit text-[18px] font-extrabold tabular-nums text-zinc-900">
                {currentPlan ? formatInr(currentPlan.priceInr) : "—"}
              </p>
              <p className="text-[13px] text-zinc-500">incl. GST</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={paying}
              onClick={handleQuickRecharge}
              className="btn-fab5-primary flex-1 sm:flex-none whitespace-nowrap rounded-full px-6 py-3 text-[14px] font-bold shadow-sm transition-opacity hover:opacity-95 disabled:opacity-60 cursor-pointer"
            >
              {paying ? "Opening..." : "Recharge Now →"}
            </button>
            <Link
              href="/customer/bills"
              className="flex-1 sm:flex-none whitespace-nowrap rounded-full border border-[#D4D4D8] bg-white px-5 py-3 text-center text-[14px] font-semibold text-[#3B4254] transition-colors hover:bg-zinc-50"
            >
              Change Plan
            </Link>
          </div>
        </div>
      </article>

      {/* 5. Bottom Row — ONLY 2 Spacious Single-Purpose 50/50 Cards */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2 items-stretch">
        {/* Left Card: Latest Bill */}
        <article className="card-elevation flex flex-col justify-between gap-4 rounded-[24px] border border-[#E5E7EB] bg-white p-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Sticker name="bill-receipt" size={40} alt="Bill receipt" />
              <h2 className="font-outfit text-[20px] font-extrabold text-zinc-900">Latest Bill</h2>
            </div>
            <Link
              href="/customer/bills"
              className="whitespace-nowrap text-[14px] font-semibold text-[#B80056] hover:underline"
            >
              All bills →
            </Link>
          </div>

          {latestInvoice ? (
            <>
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-3">
                  <span className="font-outfit text-[32px] font-extrabold leading-none tabular-nums text-zinc-900">
                    {formatInr(latestInvoice.totalInr)}
                  </span>
                  <span className="rounded-full bg-[#ECFDF5] px-3 py-1 text-[13px] font-semibold capitalize text-[#065F46]">
                    {latestInvoice.status || "Paid"}
                  </span>
                </div>
                <p className="mt-1 text-[15px] text-zinc-500">
                  {formatDateShort(latestInvoice.issueDate)} · {latestInvoice.number}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleDownloadLatestPdf}
                  className="btn-fab5-slate inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-5 py-2.5 text-[13px] font-semibold transition-opacity hover:opacity-95 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download PDF</span>
                </button>
                <Link
                  href="/customer/bills"
                  className="whitespace-nowrap rounded-full border border-[#D4D4D8] bg-white px-5 py-2.5 text-[13px] font-semibold text-[#3B4254] transition-colors hover:bg-zinc-50"
                >
                  GST Invoice
                </Link>
              </div>
            </>
          ) : (
            <div className="flex flex-col gap-3">
              <p className="text-[15px] text-zinc-500">
                No GST bills have been issued yet for this connection.
              </p>
              <div>
                <Link
                  href="/customer/bills"
                  className="btn-fab5-slate inline-flex items-center rounded-full px-5 py-2.5 text-[13px] font-semibold"
                >
                  View Plans &amp; Recharge →
                </Link>
              </div>
            </div>
          )}
        </article>

        {/* Right Card: Your WiFi at a Glance */}
        <article className="card-elevation flex flex-col justify-between gap-4 rounded-[24px] border border-[#E5E7EB] bg-white p-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Sticker name="fiber-signal" size={40} alt="Fiber signal" />
              <h2 className="font-outfit text-[20px] font-extrabold text-zinc-900">Your WiFi at a Glance</h2>
            </div>
            <Link
              href="/customer/wifi"
              className="whitespace-nowrap text-[14px] font-semibold text-[#B80056] hover:underline"
            >
              My WiFi →
            </Link>
          </div>

          <div className="grid grid-cols-3 gap-3 rounded-xl border border-[#E5E7EB] bg-[#F7F8FA] p-4">
            <div className="min-w-0">
              <p className="text-[12px] text-zinc-500">
                {snapshot?.cpe?.wifi?.ssid ? "WiFi Name" : "Live IP"}
              </p>
              <p className="mt-0.5 truncate font-outfit text-[15px] font-extrabold text-zinc-900 sm:text-[16px]">
                {snapshot?.cpe?.wifi?.ssid || liveIp || "—"}
              </p>
            </div>
            <div className="min-w-0">
              <p className="text-[12px] text-zinc-500">
                {snapshot?.cpe?.wifi?.clients != null ? "Connected" : "Area Hub"}
              </p>
              <p className="mt-0.5 truncate font-outfit text-[15px] font-extrabold tabular-nums text-zinc-900 sm:text-[16px]">
                {snapshot?.cpe?.wifi?.clients != null
                  ? `${snapshot.cpe.wifi.clients} devices`
                  : snapshot?.nasStatus?.popName || profile?.popArea || "Up"}
              </p>
            </div>
            <div className="min-w-0">
              <p className="text-[12px] text-zinc-500">Signal</p>
              <p className="mt-0.5 truncate font-outfit text-[15px] font-extrabold text-[#065F46] sm:text-[16px]">
                {optical ? optical.label.split(" ")[0] : isOnline ? "Strong" : "Offline"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              disabled={refreshingLine}
              onClick={handleRefreshLine}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[#D4D4D8] bg-white px-5 py-2.5 text-[13px] font-semibold text-[#3B4254] transition-colors hover:bg-zinc-50 disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshingLine ? "animate-spin" : ""}`} />
              <span>{refreshingLine ? "Refreshing..." : "Refresh Connection"}</span>
            </button>
            <span className="text-[14px] text-zinc-500">Fixes slow WiFi in 10 seconds</span>
          </div>
        </article>
      </section>
    </div>
  );
}
