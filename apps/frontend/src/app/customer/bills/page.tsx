"use client";

import { useEffect, useState } from "react";
import { Download, ReceiptText } from "lucide-react";
import { toast } from "sonner";
import { useCustomerData } from "@/components/customer/CustomerDataContext";
import { daysUntil, formatDateShort, formatInr } from "@/components/customer/data/formatters";
import { Sticker } from "@/components/customer/ui/Sticker";
import {
  BillsHistoryTableSkeleton,
  BillsPlanListSkeleton,
  BillsRechargeCardSkeleton,
} from "@/components/customer/ui/CustomerSkeletons";

type BillingTab = "invoices" | "payments" | "recharges";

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
  const [payingPlanId, setPayingPlanId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  useEffect(() => {
    loadPlans();
    loadBills();
  }, [loadPlans, loadBills]);

  const profile = overview?.profile;
  const currentPlan = plans.find((p) => p.current) || null;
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

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <header>
        <h1 className="font-outfit text-[26px] font-extrabold leading-tight text-zinc-900 sm:text-[30px]">
          Bills &amp; Recharge
        </h1>
        <p className="mt-0.5 text-[15px] text-zinc-500">
          Renew your WiFi plan, switch speed, or download GST bill PDFs anytime.
        </p>
      </header>

      {/* Row 1: 2 Spacious Cards (5 cols Next Recharge + 7 cols Switch/Upgrade Plan) */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
        {/* Left 5 cols: Next Recharge */}
        <article className="card-elevation flex flex-col justify-between gap-5 rounded-[24px] border border-[#E5E7EB] bg-white p-6 sm:p-7 lg:col-span-5">
          {isRechargeLoading ? (
            <BillsRechargeCardSkeleton />
          ) : (
            <>
              <div className="flex flex-col gap-5">
                <div className="flex items-center gap-3.5">
                  <Sticker name="bill-receipt" size={44} alt="Next recharge bill" />
                  <h2 className="font-outfit text-[20px] font-bold text-zinc-900">Next Recharge</h2>
                </div>

                <div className="flex flex-col gap-2">
                  <div className="flex items-baseline gap-2.5">
                    <span className="font-outfit text-[40px] font-extrabold leading-none tabular-nums text-zinc-900 sm:text-[42px]">
                      {currentPlan ? formatInr(currentPlan.priceInr) : profile?.planName || "Active"}
                    </span>
                    {currentPlan && (
                      <span className="rounded-full border border-[#E5E7EB] bg-[#F7F8FA] px-2.5 py-0.5 text-[12px] font-semibold text-zinc-500">
                        incl. GST
                      </span>
                    )}
                  </div>
                  <p className="text-[15px] text-zinc-500">
                    {profile?.planName || currentPlan?.name || "Home Fiber"}
                    {currentPlan ? ` · ${currentPlan.downloadMbps} Mbps Unlimited · ${currentPlan.validityDays} days` : ""}
                    {profile?.planExpiry
                      ? ` · Due on ${formatDateShort(profile.planExpiry)}${daysLeft !== null ? ` (${daysLeft} days left)` : ""}`
                      : ""}
                  </p>
                </div>
              </div>

              <div className="flex flex-col gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={payingPlanId !== null}
                  onClick={() => handlePayPlan(currentPlan?.id || profile?.planId || undefined)}
                  className="btn-fab5-primary w-full whitespace-nowrap rounded-full py-3.5 text-[15px] font-extrabold shadow-sm transition-opacity hover:opacity-95 disabled:opacity-60 cursor-pointer"
                >
                  {payingPlanId === (currentPlan?.id || "current")
                    ? "Opening Payment..."
                    : currentPlan
                      ? `Pay ${formatInr(currentPlan.priceInr)} Now →`
                      : "Recharge Now →"}
                </button>
                <p className="text-center text-[13px] text-zinc-500">
                  Pay easily via UPI, Card, or NetBanking
                </p>
              </div>
            </>
          )}
        </article>

        {/* Right 7 cols: Switch or Upgrade Plan (Stacked Horizontal Rows matching Stitch) */}
        <article className="card-elevation flex flex-col gap-4 rounded-[24px] border border-[#E5E7EB] bg-white p-6 sm:p-7 lg:col-span-7">
          <h2 className="font-outfit text-[20px] font-bold text-zinc-900">Switch or Upgrade Plan</h2>

          {isPlansLoading ? (
            <BillsPlanListSkeleton />
          ) : plans.length === 0 ? (
            <div className="rounded-xl bg-[#F7F8FA] p-6 text-center text-sm text-zinc-500">
              No plans available online yet. Contact your local service partner to renew.
            </div>
          ) : (
            <div className="flex flex-col gap-3 max-h-[340px] overflow-y-auto pr-1">
              {plans.map((plan) => {
                const isUpgrade = currentPlan ? plan.downloadMbps > currentPlan.downloadMbps : false;
                return (
                  <div
                    key={plan.id}
                    className={`flex items-center justify-between gap-4 rounded-xl bg-white p-4 ${
                      plan.current
                        ? "border-[1.5px] border-[#16A34A]"
                        : "border border-[#E5E7EB]"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <p className="font-outfit text-[16px] font-bold text-zinc-900">
                          {plan.name} · {plan.downloadMbps} Mbps{" "}
                          {plan.dataCapGb ? `${plan.dataCapGb} GB` : "Unlimited"}
                        </p>
                        {plan.current && (
                          <span className="rounded-full bg-[#ECFDF5] px-2.5 py-0.5 text-[12px] font-semibold text-[#065F46]">
                            Your Current Plan
                          </span>
                        )}
                        {!plan.current && plan.description && (
                          <span className="rounded-full bg-[#FFF0F6] px-2.5 py-0.5 text-[12px] font-semibold text-[#B80056]">
                            {plan.description}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[14px] text-zinc-500">
                        {formatInr(plan.priceInr)} / {plan.validityDays} days
                      </p>
                    </div>

                    {plan.current ? (
                      <span className="shrink-0 whitespace-nowrap rounded-full bg-[#ECFDF5] px-4 py-1.5 text-[13px] font-semibold text-[#065F46]">
                        Active
                      </span>
                    ) : isUpgrade ? (
                      <button
                        type="button"
                        disabled={payingPlanId !== null}
                        onClick={() => handlePayPlan(plan.id)}
                        className="shrink-0 whitespace-nowrap rounded-full border border-[#FF007A] bg-[#FFF0F6] px-5 py-2 text-[13px] font-semibold text-[#B80056] transition-opacity hover:opacity-90 disabled:opacity-60 cursor-pointer"
                      >
                        {payingPlanId === plan.id ? "Opening..." : "Upgrade"}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={payingPlanId !== null}
                        onClick={() => handlePayPlan(plan.id)}
                        className="shrink-0 whitespace-nowrap rounded-full border border-[#D4D4D8] bg-white px-5 py-2 text-[13px] font-semibold text-[#3B4254] transition-colors hover:bg-zinc-50 disabled:opacity-60 cursor-pointer"
                      >
                        {payingPlanId === plan.id ? "Opening..." : "Switch"}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </article>
      </section>

      {/* Row 2: Full-Width Billing & Payment History (5-Column Table on Desktop matching Stitch) */}
      <section className="card-elevation flex flex-col gap-5 rounded-[24px] border border-[#E5E7EB] bg-white p-6 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="font-outfit text-[20px] font-bold text-zinc-900">
            Billing &amp; Payment History
          </h2>
          <div
            role="tablist"
            aria-label="Billing history tabs"
            className="inline-flex rounded-full border border-[#E5E7EB] bg-[#F7F8FA] p-1"
          >
            {(
              [
                { id: "invoices", label: "Bills (Invoices)" },
                { id: "payments", label: "Payments" },
                { id: "recharges", label: "Recharges" },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                role="tab"
                type="button"
                aria-selected={tab === item.id}
                onClick={() => setTab(item.id)}
                className={`whitespace-nowrap rounded-full px-4 py-1.5 text-[13px] font-semibold transition-colors cursor-pointer ${
                  tab === item.id
                    ? "bg-[#FFF0F6] text-[#B80056]"
                    : "text-zinc-500 hover:text-zinc-900"
                }`}
              >
                {item.label}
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
              <div className="overflow-x-auto">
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
