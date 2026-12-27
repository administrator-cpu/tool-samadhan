"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Download, Lock, ReceiptText } from "lucide-react";
import { toast } from "sonner";
import { useCustomerData } from "@/components/customer/CustomerDataContext";
import { BILLING_CONFIG } from "@/components/customer/data/config";
import { CustomerPlanItem } from "@/components/customer/data/types";
import { daysUntil, formatDateShort, formatInr } from "@/components/customer/data/formatters";
import { Sticker } from "@/components/customer/ui/Sticker";
import {
  BillsHistoryTableSkeleton,
  BillsPlanListSkeleton,
  BillsRechargeCardSkeleton,
} from "@/components/customer/ui/CustomerSkeletons";

type BillingTab = "invoices" | "payments" | "recharges";

function formatValidityLabel(days: number): string {
  if (days === 30) return "1 Month";
  if (days === 90) return "3 Months";
  if (days === 180) return "6 Months";
  if (days === 365) return "1 Year";
  return `${days} Days`;
}

function sortPlansForCustomer(plans: CustomerPlanItem[]): CustomerPlanItem[] {
  const current = plans.find((p) => p.current);
  const currentSpeed = current?.downloadMbps ?? 0;

  return [...plans].sort((a, b) => {
    if (a.current !== b.current) return a.current ? -1 : 1;

    if (current) {
      const aUpgrade = a.downloadMbps > currentSpeed;
      const bUpgrade = b.downloadMbps > currentSpeed;
      if (aUpgrade !== bUpgrade) return aUpgrade ? -1 : 1;

      if (aUpgrade && bUpgrade) {
        if (a.downloadMbps !== b.downloadMbps) return a.downloadMbps - b.downloadMbps;
      } else if (a.downloadMbps !== b.downloadMbps) {
        return b.downloadMbps - a.downloadMbps;
      }
    } else if (a.downloadMbps !== b.downloadMbps) {
      return a.downloadMbps - b.downloadMbps;
    }

    if (a.validityDays !== b.validityDays) return a.validityDays - b.validityDays;
    return a.priceInr - b.priceInr;
  });
}

function formatMonthYear(isoDate?: string | null): string {
  if (!isoDate) return "—";
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString("en-IN", { month: "short", year: "numeric" });
}

export default function CustomerBillsPage() {
  const {
    mode,
    fetched,
    overview,
    loadingOverview,
    plans,
    loadingPlans,
    loadPlans,
    bills,
    loadingBills,
    loadBills,
    createPaymentLink,
  } = useCustomerData();

  const [tab, setTab] = useState<BillingTab>("invoices");
  const [validityFilter, setValidityFilter] = useState<number | "all">("all");
  const [payingPlanId, setPayingPlanId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  useEffect(() => {
    if (!BILLING_CONFIG.enabled) return;
    loadPlans();
    loadBills();
  }, [loadPlans, loadBills]);

  const profile = overview?.profile;
  const sortedPlans = useMemo(() => sortPlansForCustomer(plans), [plans]);
  const currentPlan = useMemo(() => sortedPlans.find((p) => p.current) || null, [sortedPlans]);
  const otherPlans = useMemo(() => sortedPlans.filter((p) => !p.current), [sortedPlans]);
  const uniqueValidities = useMemo(
    () => Array.from(new Set(otherPlans.map((p) => p.validityDays))).sort((a, b) => a - b),
    [otherPlans]
  );
  const activeValidityFilter =
    validityFilter !== "all" && uniqueValidities.includes(validityFilter) ? validityFilter : "all";
  const filteredOtherPlans = useMemo(
    () =>
      activeValidityFilter === "all"
        ? otherPlans
        : otherPlans.filter((p) => p.validityDays === activeValidityFilter),
    [otherPlans, activeValidityFilter]
  );
  const daysLeft = daysUntil(profile?.planExpiry);
  const isRechargeLoading =
    ((!fetched.overview || loadingOverview) && !overview) ||
    ((!fetched.plans || loadingPlans) && plans.length === 0);
  const isPlansLoading = (!fetched.plans || loadingPlans) && plans.length === 0;
  const isBillsLoading = (!fetched.bills || loadingBills) && !bills;

  const handlePayPlan = async (planId?: string) => {
    setPayingPlanId(planId || "current");
    await createPaymentLink({ planId });
    setPayingPlanId(null);
  };

  const handleDownloadPdf = async (invoiceId: string, invoiceNumber: string) => {
    if (mode === "demo") {
      toast.success(`Demo Mode: Downloaded ${invoiceNumber}.pdf`);
      return;
    }
    setDownloadingId(invoiceId);
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("accessToken") : null;
      const apiBase = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api").replace(/\/$/, "");
      const res = await fetch(`${apiBase}/end-user/invoices/${encodeURIComponent(invoiceId)}/pdf`, {
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error("Unable to download invoice PDF right now.");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${invoiceNumber}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      toast.error(err?.message || "Could not download invoice PDF.");
    } finally {
      setDownloadingId(null);
    }
  };

  if (!BILLING_CONFIG.enabled) {
    return (
      <div className="flex flex-col gap-4 sm:gap-6">
        <header>
          <h1 className="font-outfit text-[22px] font-extrabold leading-tight text-zinc-900 sm:text-[28px] lg:text-[30px]">
            Bills &amp; Recharge
          </h1>
          <p className="mt-0.5 text-[13px] text-zinc-500 sm:text-[15px]">
            Online billing and renewals for your fiber connection.
          </p>
        </header>

        <section className="card-elevation flex flex-col items-center justify-center rounded-[24px] border border-[#E5E7EB] bg-white px-6 py-12 text-center sm:px-10 sm:py-16">
          <Sticker name="bill-receipt" size={56} alt="Bills and recharge disabled" />
          <span className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-zinc-100 px-3 py-1 text-[12px] font-semibold text-zinc-600">
            <Lock className="h-3.5 w-3.5" />
            <span>Currently Disabled</span>
          </span>
          <h2 className="mt-3 font-outfit text-[20px] font-extrabold text-zinc-900 sm:text-[22px]">
            Bills &amp; Recharge is Currently Disabled
          </h2>
          <p className="mt-2 max-w-md text-[14px] leading-relaxed text-zinc-500 sm:text-[15px]">
            Online billing, plan renewals, and invoices are currently turned off for your account.
            Please contact {profile?.resellerName || "service provider"} to enable this
            section.
          </p>
          <Link
            href="/customer/help/new"
            className="btn-fab5-primary mt-6 inline-flex items-center justify-center rounded-full px-6 py-2.5 text-[14px] font-extrabold shadow-sm transition-opacity hover:opacity-95"
          >
            Contact Support →
          </Link>
        </section>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      {/* Header */}
      <header>
        <h1 className="font-outfit text-[22px] font-extrabold leading-tight text-zinc-900 sm:text-[28px] lg:text-[30px]">
          Bills &amp; Recharge
        </h1>
        <p className="mt-0.5 text-[13px] text-zinc-500 sm:text-[15px]">
          Renew your WiFi plan, switch speed, or download GST bill PDFs anytime.
        </p>
      </header>

      {/* Row 1: 2 Spacious Cards (5 cols Next Recharge + 7 cols Switch/Upgrade Plan) */}
      <section className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-12 items-stretch">
        {/* Left 5 cols: Next Recharge */}
        <article className="card-elevation flex flex-col gap-5 rounded-[18px] border border-[#E5E7EB] bg-white p-4 sm:rounded-[24px] sm:p-6 lg:col-span-5 lg:p-7">
          {isRechargeLoading ? (
            <BillsRechargeCardSkeleton />
          ) : (
            <>
              <div className="flex flex-col gap-4 sm:gap-5">
                <div className="flex items-center gap-3 sm:gap-3.5">
                  <Sticker name="bill-receipt" size={36} alt="Next recharge bill" className="sm:h-11 sm:w-11" />
                  <h2 className="font-outfit text-[18px] font-extrabold text-zinc-900 sm:text-[20px]">
                    Next Recharge
                  </h2>
                </div>

                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-baseline gap-2.5">
                    <span className="font-outfit text-[34px] font-extrabold leading-none tabular-nums text-zinc-900 sm:text-[42px]">
                      {currentPlan ? formatInr(currentPlan.priceInr) : profile?.planName || "Active"}
                    </span>
                    {currentPlan && (
                      <span className="rounded-full border border-[#E5E7EB] bg-[#F7F8FA] px-2.5 py-0.5 text-[12px] font-semibold text-zinc-500">
                        incl. GST
                      </span>
                    )}
                  </div>
                  <p className="text-[14px] text-zinc-500 sm:text-[15px]">
                    {profile?.planName || currentPlan?.name || "Home Fiber"}
                    {currentPlan ? ` · ${currentPlan.downloadMbps} Mbps Unlimited · ${currentPlan.validityDays} days` : ""}
                    {profile?.planExpiry
                      ? ` · Due on ${formatDateShort(profile.planExpiry)}${daysLeft !== null ? ` (${daysLeft} days left)` : ""}`
                      : ""}
                  </p>
                </div>
              </div>

              <div className="mt-auto flex flex-col gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={payingPlanId !== null}
                  onClick={() => handlePayPlan(currentPlan?.id || profile?.planId || undefined)}
                  className="btn-fab5-primary w-full whitespace-nowrap rounded-full py-3 text-[14px] font-extrabold shadow-sm transition-opacity hover:opacity-95 disabled:opacity-60 cursor-pointer sm:py-3.5 sm:text-[15px]"
                >
                  {payingPlanId === (currentPlan?.id || "current")
                    ? "Opening Payment..."
                    : currentPlan
                      ? `Pay ${formatInr(currentPlan.priceInr)} Now →`
                      : "Recharge Now →"}
                </button>
                <p className="text-center text-[12px] text-zinc-500 sm:text-[13px]">
                  Pay easily via UPI, Card, or NetBanking
                </p>
              </div>
            </>
          )}
        </article>

        {/* Right 7 cols: Switch or Upgrade Plan (Concentric: 24px - 14px = 10px mobile; 28px - 16px = 12px desktop) */}
        <article className="card-elevation flex flex-col gap-3.5 rounded-[24px] border border-[#E5E7EB] bg-white p-3.5 sm:rounded-[28px] sm:p-4 lg:col-span-7">
          <div className="flex flex-wrap items-baseline justify-between gap-2 px-1.5 pt-1 sm:px-2 sm:pt-2">
            <h2 className="font-outfit text-[18px] font-extrabold text-zinc-900 sm:text-[20px]">
              Switch or Upgrade Plan
            </h2>
          </div>

          {isPlansLoading ? (
            <BillsPlanListSkeleton />
          ) : sortedPlans.length === 0 ? (
            <div className="rounded-xl bg-[#F7F8FA] p-6 text-center text-sm text-zinc-500">
              No plans available online yet. Contact your local service partner to renew.
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {/* Pinned Current Plan — quiet neutral slate surface + single crisp live dot pill */}
              {currentPlan && (
                <div className="flex flex-col items-start gap-3 rounded-[10px] border border-[#DDE2EA] bg-[#F7F8FA] p-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:rounded-[12px] sm:p-4">
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-[0.06em] text-zinc-500">
                      Current Plan
                    </p>
                    <p className="mt-0.5 font-outfit text-[15px] font-extrabold leading-snug text-zinc-900 sm:text-[16px]">
                      {currentPlan.name} · {currentPlan.downloadMbps} Mbps{" "}
                      {currentPlan.dataCapGb ? `${currentPlan.dataCapGb} GB` : "Unlimited"}
                    </p>
                    <p className="mt-0.5 text-[13px] text-zinc-500 sm:text-[14px]">
                      {formatInr(currentPlan.priceInr)} / {currentPlan.validityDays} days
                    </p>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#E5E7EB] bg-white px-3.5 py-1.5 text-[12px] font-semibold text-zinc-900 sm:text-[13px]">
                    <span className="h-2 w-2 rounded-full bg-[#16A34A]" aria-hidden="true" />
                    Active
                  </span>
                </div>
              )}

              {/* Duration filter pills — positioned directly above the alternative plans list they filter */}
              {uniqueValidities.length > 1 && (
                <div
                  role="group"
                  aria-label="Filter plans by duration"
                  className="flex flex-wrap items-center gap-1.5"
                >
                  <button
                    type="button"
                    onClick={() => setValidityFilter("all")}
                    aria-pressed={activeValidityFilter === "all"}
                    className={`rounded-full px-3 py-1 text-[12px] font-semibold transition-colors cursor-pointer ${
                      activeValidityFilter === "all"
                        ? "bg-[#FFF0F6] text-[#B80056]"
                        : "border border-[#E5E7EB] bg-white text-zinc-600 hover:text-zinc-900"
                    }`}
                  >
                    All
                  </button>
                  {uniqueValidities.map((days) => (
                    <button
                      key={days}
                      type="button"
                      onClick={() => setValidityFilter(days)}
                      aria-pressed={activeValidityFilter === days}
                      className={`rounded-full px-3 py-1 text-[12px] font-semibold transition-colors cursor-pointer ${
                        activeValidityFilter === days
                          ? "bg-[#FFF0F6] text-[#B80056]"
                          : "border border-[#E5E7EB] bg-white text-zinc-600 hover:text-zinc-900"
                      }`}
                    >
                      {formatValidityLabel(days)}
                    </button>
                  ))}
                </div>
              )}

              {/* Scrollable Other Plans — sorted Upgrades first, then speed & duration */}
              {filteredOtherPlans.length > 0 && (
                <div className="flex flex-col gap-2.5 lg:max-h-[260px] lg:overflow-y-auto lg:pr-1">
                  {filteredOtherPlans.map((plan) => {
                    const isUpgrade = currentPlan ? plan.downloadMbps > currentPlan.downloadMbps : false;
                    return (
                      <div
                        key={plan.id}
                        className="flex flex-col items-start gap-3 rounded-[10px] border border-[#E5E7EB] bg-white p-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:rounded-[12px] sm:p-4"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-outfit text-[15px] font-medium leading-snug text-zinc-900 sm:text-[16px]">
                              {plan.name} · {plan.downloadMbps} Mbps{" "}
                              {plan.dataCapGb ? `${plan.dataCapGb} GB` : "Unlimited"}
                            </p>
                            {plan.description && (
                              <span className="rounded-full bg-[#FFF0F6] px-2.5 py-0.5 text-[11px] font-semibold text-[#B80056] sm:text-[12px]">
                                {plan.description}
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-[13px] text-zinc-500 sm:text-[14px]">
                            {formatInr(plan.priceInr)} / {plan.validityDays} days
                          </p>
                        </div>

                        {isUpgrade ? (
                          <button
                            type="button"
                            disabled={payingPlanId !== null}
                            onClick={() => handlePayPlan(plan.id)}
                            className="w-full shrink-0 whitespace-nowrap rounded-full border border-[#FF007A] bg-[#FFF0F6] px-5 py-2 text-[13px] font-semibold text-[#B80056] transition-opacity hover:opacity-90 disabled:opacity-60 cursor-pointer sm:w-auto"
                          >
                            {payingPlanId === plan.id ? "Opening..." : "Upgrade"}
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={payingPlanId !== null}
                            onClick={() => handlePayPlan(plan.id)}
                            className="w-full shrink-0 whitespace-nowrap rounded-full border border-[#D4D4D8] bg-white px-5 py-2 text-[13px] font-semibold text-[#3B4254] transition-colors hover:bg-zinc-50 disabled:opacity-60 cursor-pointer sm:w-auto"
                          >
                            {payingPlanId === plan.id ? "Opening..." : "Switch"}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </article>
      </section>

      {/* Row 2: Full-Width Billing & Payment History (Mobile Cards + Desktop 5-Column Table) */}
      <section className="card-elevation flex flex-col gap-4 rounded-[18px] border border-[#E5E7EB] bg-white p-4 sm:gap-5 sm:rounded-[24px] sm:p-6 lg:p-7">
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-4">
          <h2 className="font-outfit text-[18px] font-extrabold text-zinc-900 sm:text-[20px]">
            Billing &amp; Payment History
          </h2>
          <div
            role="tablist"
            aria-label="Billing history tabs"
            className="grid w-full grid-cols-3 rounded-full border border-[#E5E7EB] bg-[#F7F8FA] p-1 sm:inline-flex sm:w-auto"
          >
            {(
              [
                { id: "invoices", label: "Bills (Invoices)", shortLabel: "Bills" },
                { id: "payments", label: "Payments", shortLabel: "Payments" },
                { id: "recharges", label: "Recharges", shortLabel: "Recharges" },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                role="tab"
                type="button"
                aria-selected={tab === item.id}
                onClick={() => setTab(item.id)}
                className={`whitespace-nowrap rounded-full px-2 py-1.5 text-center text-[12px] font-semibold transition-colors cursor-pointer sm:px-4 sm:text-[13px] ${
                  tab === item.id
                    ? "bg-[#FFF0F6] text-[#B80056]"
                    : "text-zinc-500 hover:text-zinc-900"
                }`}
              >
                <span className="sm:hidden">{item.shortLabel}</span>
                <span className="hidden sm:inline">{item.label}</span>
              </button>
            ))}
          </div>
        </div>

        {isBillsLoading ? (
          <BillsHistoryTableSkeleton />
        ) : (
          <>
            {tab === "invoices" && (
          <>
            {(bills?.invoices?.length ?? 0) === 0 ? (
              <EmptyBillingState message="No GST bills have been issued for your account yet." />
            ) : (
              <>
                {/* Mobile stacked invoice cards (no horizontal table scrolling!) */}
                <div className="flex flex-col divide-y divide-[#E5E7EB] md:hidden">
                  {bills!.invoices.map((inv) => (
                    <div key={inv.id} className="flex flex-col gap-3 py-3.5 first:pt-0 last:pb-0">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-[14px] font-semibold text-zinc-900">
                            {formatMonthYear(inv.issueDate)}
                          </p>
                          <p className="truncate font-mono text-[12px] text-zinc-500">
                            {inv.number}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="rounded-full bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-semibold capitalize text-[#065F46]">
                            {inv.status || "Paid"}
                          </span>
                          <span className="font-outfit text-[16px] font-extrabold tabular-nums text-zinc-900">
                            {formatInr(inv.totalInr)}
                          </span>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={downloadingId === inv.id}
                          onClick={() => handleDownloadPdf(inv.id, inv.number)}
                          className="btn-fab5-slate inline-flex items-center justify-center gap-1 rounded-full px-3 py-2 text-[12px] font-semibold whitespace-nowrap cursor-pointer disabled:opacity-60"
                        >
                          <Download className="h-3 w-3" />
                          <span>{downloadingId === inv.id ? "Saving..." : "Download PDF"}</span>
                        </button>
                        <button
                          type="button"
                          disabled={downloadingId === inv.id}
                          onClick={() => handleDownloadPdf(inv.id, `${inv.number}-GST`)}
                          className="rounded-full border border-[#D4D4D8] bg-white px-3 py-2 text-[12px] font-semibold text-[#3B4254] whitespace-nowrap hover:bg-zinc-50 cursor-pointer"
                        >
                          GST Copy
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop 5-column table */}
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="border-b border-[#E5E7EB] text-[12px] font-semibold uppercase tracking-wide text-zinc-500">
                        <th className="py-3 pr-4">Month &amp; Invoice</th>
                        <th className="py-3 px-4">Plan</th>
                        <th className="py-3 px-4">Amount</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 pl-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E7EB] text-[15px]">
                      {bills!.invoices.map((inv) => (
                        <tr key={inv.id}>
                          <td className="py-3.5 pr-4 font-semibold text-zinc-900 whitespace-nowrap">
                            {formatMonthYear(inv.issueDate)} ·{" "}
                            <span className="font-mono text-[13px] font-normal text-zinc-500">
                              {inv.number}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-zinc-500 whitespace-nowrap">
                            {profile?.planName || "Fiber Plan"}
                          </td>
                          <td className="py-3.5 px-4 font-semibold tabular-nums text-zinc-900 whitespace-nowrap">
                            {formatInr(inv.totalInr)}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <span className="rounded-full bg-[#ECFDF5] px-2.5 py-0.5 text-[12px] font-semibold capitalize text-[#065F46]">
                              {inv.status || "Paid"}
                            </span>
                          </td>
                          <td className="py-3.5 pl-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                disabled={downloadingId === inv.id}
                                onClick={() => handleDownloadPdf(inv.id, inv.number)}
                                className="btn-fab5-slate inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-[12px] font-semibold whitespace-nowrap cursor-pointer disabled:opacity-60"
                              >
                                <Download className="h-3 w-3" />
                                <span>{downloadingId === inv.id ? "Saving..." : "Download PDF"}</span>
                              </button>
                              <button
                                type="button"
                                disabled={downloadingId === inv.id}
                                onClick={() => handleDownloadPdf(inv.id, `${inv.number}-GST`)}
                                className="rounded-full border border-[#D4D4D8] bg-white px-3.5 py-1.5 text-[12px] font-semibold text-[#3B4254] whitespace-nowrap hover:bg-zinc-50 cursor-pointer"
                              >
                                GST Copy
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </>
        )}

        {tab === "payments" && (
          <>
            {(bills?.payments?.length ?? 0) === 0 ? (
              <EmptyBillingState message="No online or cash payments recorded yet." />
            ) : (
              <div className="divide-y divide-[#E5E7EB]">
                {bills!.payments.map((pay) => (
                  <div
                    key={pay.id}
                    className="flex flex-col gap-2 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <p className="text-[15px] font-semibold text-zinc-900">
                        {pay.receiptNo || pay.gatewayPaymentId || "Payment Receipt"}
                      </p>
                      <p className="text-[13px] text-zinc-500">
                        {formatDateShort(pay.capturedAt || pay.createdAt)}
                        {pay.method ? ` · ${pay.method}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="rounded-full bg-[#ECFDF5] px-2.5 py-0.5 text-[12px] font-semibold capitalize text-[#065F46]">
                        {pay.status || "Captured"}
                      </span>
                      <span className="font-outfit text-[16px] font-extrabold tabular-nums text-zinc-900">
                        {formatInr(pay.amountInr)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

            {tab === "recharges" && (
              <>
                {(bills?.recharges?.length ?? 0) === 0 ? (
                  <EmptyBillingState message="No recharge history found yet." />
                ) : (
                  <div className="divide-y divide-[#E5E7EB]">
                    {bills!.recharges.map((rch) => (
                      <div
                        key={rch.id}
                        className="flex flex-col gap-2 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div>
                          <p className="text-[15px] font-semibold text-zinc-900">
                            {rch.planName || "Fiber Recharge"}
                          </p>
                          <p className="text-[13px] text-zinc-500">
                            {formatDateShort(rch.rechargeDate)}
                            {rch.newExpiresAt ? ` · Valid till ${formatDateShort(rch.newExpiresAt)}` : ""}
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-[12px] font-semibold capitalize text-zinc-700">
                            {rch.channel || "Online"}
                          </span>
                          <span className="font-outfit text-[16px] font-extrabold tabular-nums text-zinc-900">
                            {formatInr(rch.amountInr)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </>
        )}
      </section>
    </div>
  );
}

function EmptyBillingState({ message }: { message: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl bg-[#F7F8FA] px-4 py-10 text-center">
      <ReceiptText className="h-8 w-8 text-zinc-300" />
      <p className="mt-2 text-sm font-medium text-zinc-600">{message}</p>
    </div>
  );
}
