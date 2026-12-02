"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  CalendarClock,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  CreditCard,
  Globe,
  Radio,
  Receipt,
  RefreshCw,
  Router as RouterIcon,
  ShieldCheck,
  User as UserIcon,
  Wallet,
  Wifi,
  WifiOff,
  Wrench,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import {
  DevDatasetMode,
  EndUserOverviewResponse,
  EndUserPaymentItem,
} from "@/components/end-user/types";
import { getDevFixture } from "@/components/end-user/fixtures";
import { DevDataToggle } from "@/components/end-user/DevDataToggle";

type PaymentFilter = "all" | "recharge" | "invoice" | "receipt" | "wallet";

const PAGE_SIZE = 20;
const DEV_MODES: DevDatasetMode[] = ["live", "demo", "worst", "empty", "one", "huge"];

const pluralRules = new Intl.PluralRules("en");
const numberFormatter = new Intl.NumberFormat("en-IN");
const dateTimeFormatter = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
});
const dateOnlyFormatter = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
});
const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

function formatCount(count: number, singular: string, plural: string): string {
  const formatted = numberFormatter.format(count);
  return `${formatted} ${pluralRules.select(count) === "one" ? singular : plural}`;
}

function formatMoney(amount: number, currency = "INR"): string {
  if (!Number.isFinite(amount)) return "—";
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: currency || "INR",
      minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `₹${numberFormatter.format(Math.round(amount * 100) / 100)}`;
  }
}

function parseSafeDate(iso?: string | null): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  // Reject invalid dates or Unix epoch zero placeholders (1970-01-01)
  if (Number.isNaN(d.getTime()) || d.getTime() <= 86_400_000) return null;
  return d;
}

function formatDateTime(iso?: string | null): string | null {
  const d = parseSafeDate(iso);
  return d ? dateTimeFormatter.format(d) : null;
}

function formatDateOnly(iso?: string | null): string | null {
  const d = parseSafeDate(iso);
  return d ? dateOnlyFormatter.format(d) : null;
}

function formatRelativeDays(iso?: string | null, nowMs?: number): string | null {
  const d = parseSafeDate(iso);
  if (!d) return null;
  const refNow = nowMs ?? Date.now();
  const diffDays = Math.round((d.getTime() - refNow) / (24 * 60 * 60 * 1000));
  if (Math.abs(diffDays) <= 30) {
    return rtf.format(diffDays, "day");
  }
  const diffMonths = Math.round(diffDays / 30);
  if (Math.abs(diffMonths) < 12) {
    return rtf.format(diffMonths, "month");
  }
  return rtf.format(Math.round(diffDays / 365), "year");
}

function formatDuration(seconds?: number | null): string | null {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return null;
  }
  const totalMinutes = Math.floor(seconds / 60);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;
  if (days > 0) return `${numberFormatter.format(days)}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

function middleTruncate(text: string, maxLen = 26): string {
  if (text.length <= maxLen) return text;
  const side = Math.floor((maxLen - 1) / 2);
  return `${text.slice(0, side)}…${text.slice(text.length - side)}`;
}

function statusTone(status?: string | null): string {
  const s = (status || "").toLowerCase();
  if (s.includes("active") || s.includes("paid") || s.includes("settled") || s.includes("verified") || s.includes("credited") || s === "up") {
    return "border-emerald-200 bg-emerald-50 text-emerald-800";
  }
  if (s.includes("suspend") || s.includes("expir") || s.includes("overdue") || s.includes("fail") || s.includes("down")) {
    return "border-red-200 bg-red-50 text-red-800";
  }
  if (s.includes("pending") || s.includes("warn") || s.includes("investigat")) {
    return "border-amber-200 bg-amber-50 text-amber-800";
  }
  return "border-slate-200 bg-slate-100 text-slate-700";
}

function paymentTypeLabel(type: EndUserPaymentItem["type"]): string {
  switch (type) {
    case "recharge":
      return "Recharge";
    case "invoice":
      return "Invoice";
    case "receipt":
      return "Receipt";
    case "wallet":
      return "Wallet";
  }
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast.success(`${label} copied`);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      toast.error("Could not copy to clipboard");
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={`Copy ${label}`}
      title={`Copy ${label}`}
      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 transition-[transform,color,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-slate-50 hover:text-slate-800 active:scale-[0.95]"
    >
      {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  );
}

function InfoField({
  label,
  value,
  mono = false,
  copyable = false,
  wrapAnywhere = false,
}: {
  label: string;
  value?: string | null;
  mono?: boolean;
  copyable?: boolean;
  wrapAnywhere?: boolean;
}) {
  if (!value || !value.trim()) return null;

  return (
    <div className="flex items-start justify-between gap-2.5 rounded-xl border border-slate-100 bg-slate-50/70 p-3 sm:p-3.5 min-w-0">
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          {label}
        </p>
        <p
          className={`mt-1 text-sm font-semibold text-slate-800 leading-snug ${
            mono ? "font-mono tabular-nums" : ""
          } ${wrapAnywhere ? "[overflow-wrap:anywhere]" : "break-words"}`}
          title={value}
        >
          {value}
        </p>
      </div>
      {copyable && <CopyButton value={value} label={label} />}
    </div>
  );
}

function MyInternetSkeleton() {
  return (
    <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-4 sm:gap-6 px-3 pt-4 pb-16 sm:px-6 md:px-8 md:py-10 animate-pulse motion-reduce:animate-none">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="h-8 w-48 rounded-lg bg-slate-200" />
          <div className="h-4 w-72 rounded bg-slate-100" />
        </div>
        <div className="h-10 w-32 rounded-xl bg-slate-200" />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="h-44 rounded-2xl bg-white border border-slate-100 p-6 lg:col-span-2" />
        <div className="h-44 rounded-2xl bg-white border border-slate-100 p-6" />
      </div>

      <div className="h-60 rounded-2xl bg-white border border-slate-100 p-6" />
      <div className="h-72 rounded-2xl bg-white border border-slate-100 p-6" />
    </div>
  );
}

function MyInternetContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const initialDevMode = useMemo<DevDatasetMode>(() => {
    if (process.env.NODE_ENV !== "development") return "live";
    const param = searchParams.get("data") as DevDatasetMode | null;
    return param && DEV_MODES.includes(param) ? param : "live";
  }, [searchParams]);

  const [devMode, setDevMode] = useState<DevDatasetMode>(initialDevMode);
  const [liveOverview, setLiveOverview] = useState<EndUserOverviewResponse | null>(null);
  const [livePayments, setLivePayments] = useState<EndUserPaymentItem[]>([]);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [loadingPayments, setLoadingPayments] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [paymentsError, setPaymentsError] = useState<string | null>(null);
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>("all");
  const [page, setPage] = useState(1);
  const [now, setNow] = useState(() => Date.now());

  const handleDevModeChange = (next: DevDatasetMode) => {
    setDevMode(next);
    setPage(1);
    setNow(Date.now());
    const params = new URLSearchParams(searchParams.toString());
    if (next === "live") {
      params.delete("data");
    } else {
      params.set("data", next);
    }
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  const fetchAll = useCallback(async (forceRefresh = false) => {
    const query = forceRefresh ? "?refresh=true" : "";
    if (forceRefresh) {
      setRefreshing(true);
    } else {
      setLoadingOverview(true);
      setLoadingPayments(true);
    }
    setOverviewError(null);
    setPaymentsError(null);

    const [overviewRes, paymentsRes] = await Promise.allSettled([
      api.get(`/end-user/overview${query}`),
      api.get(`/end-user/payments${query}`),
    ]);

    if (overviewRes.status === "fulfilled" && !overviewRes.value?._isSilent) {
      setLiveOverview(overviewRes.value.data);
    } else if (overviewRes.status === "rejected") {
      setOverviewError(
        overviewRes.reason?.message || "Unable to load your subscription details."
      );
    }

    if (paymentsRes.status === "fulfilled" && !paymentsRes.value?._isSilent) {
      setLivePayments(paymentsRes.value.data?.payments || []);
    } else if (paymentsRes.status === "rejected") {
      setPaymentsError(
        paymentsRes.reason?.message || "Unable to load payment history right now."
      );
    }

    setNow(Date.now());
    setLoadingOverview(false);
    setLoadingPayments(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    if (devMode === "live") {
      fetchAll(false);
    } else {
      setLoadingOverview(false);
      setLoadingPayments(false);
      setOverviewError(null);
      setPaymentsError(null);
    }
  }, [devMode, fetchAll]);

  const activeData = useMemo(() => {
    if (devMode !== "live") {
      return getDevFixture(devMode);
    }
    return {
      overview: liveOverview,
      payments: livePayments,
    };
  }, [devMode, liveOverview, livePayments]);

  const overview = activeData.overview;
  const payments = activeData.payments;

  const filterCounts = useMemo(() => {
    const counts = { all: payments.length, recharge: 0, invoice: 0, receipt: 0, wallet: 0 };
    for (const p of payments) {
      counts[p.type] += 1;
    }
    return counts;
  }, [payments]);

  const filteredPayments = useMemo(() => {
    if (paymentFilter === "all") return payments;
    return payments.filter((p) => p.type === paymentFilter);
  }, [payments, paymentFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredPayments.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedPayments = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredPayments.slice(start, start + PAGE_SIZE);
  }, [filteredPayments, safePage]);

  const rangeStart = filteredPayments.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(safePage * PAGE_SIZE, filteredPayments.length);

  if (devMode === "live" && loadingOverview) {
    return (
      <>
        <MyInternetSkeleton />
        <DevDataToggle mode={devMode} onChange={handleDevModeChange} />
      </>
    );
  }

  if (devMode === "live" && overviewError && !overview) {
    return (
      <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-6 px-4 py-10 sm:px-8">
        <div className="rounded-2xl border border-red-200 bg-white p-8 text-center shadow-xs">
          <AlertTriangle className="mx-auto mb-3 h-10 w-10 text-red-500" />
          <h1 className="text-xl font-bold text-slate-900">Unable to load My Internet</h1>
          <p className="mt-1 text-sm text-slate-500">{overviewError}</p>
          <button
            type="button"
            onClick={() => fetchAll(true)}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-brand-gradient px-5 py-2.5 text-sm font-semibold text-white transition-[transform,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97]"
          >
            <RefreshCw className="h-4 w-4 shrink-0" />
            Try Again
          </button>
        </div>
        <DevDataToggle mode={devMode} onChange={handleDevModeChange} />
      </div>
    );
  }

  const profile = overview?.profile;
  const snapshot = overview?.snapshot;
  const expiryDate = parseSafeDate(profile?.planExpiry);
  const expiryDateText = expiryDate ? dateOnlyFormatter.format(expiryDate) : null;
  const expiryRelative = formatRelativeDays(profile?.planExpiry, now);
  const isExpired = expiryDate !== null && expiryDate.getTime() < now;

  const hasAddressOrPersonal = Boolean(
    profile?.phone ||
      profile?.alternatePhone ||
      profile?.email ||
      profile?.address ||
      profile?.popArea ||
      profile?.resellerName
  );
  const hasTechnicalFields = Boolean(
    profile?.pppoeUsername ||
      profile?.customerNumber ||
      profile?.staticIp ||
      profile?.macBinding ||
      profile?.nasName ||
      profile?.kycStatus ||
      profile?.maskedAadhaar ||
      profile?.maskedPan
  );

  const nasLikelyDown = snapshot?.nasStatus?.status === "likely_down";

  return (
    <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-4 sm:gap-6 px-3 pt-4 pb-24 sm:px-6 md:px-8 md:py-10">
      {/* Header */}
      <header className="flex flex-col gap-3.5 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between sm:gap-4">
        <div className="min-w-0 flex-1 pr-14 md:pr-0">
          <h1
            className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900"
            style={{ fontFamily: "'Outfit', sans-serif" }}
          >
            My Internet
          </h1>
          <p className="mt-1 text-sm text-slate-500 [overflow-wrap:anywhere]">
            {profile?.name ? `Broadband plan, live link status, and billing for ${profile.name}` : "Your broadband plan, live status, and billing history."}
          </p>
        </div>

        <div className="grid w-full grid-cols-2 gap-2.5 sm:flex sm:w-auto sm:items-center shrink-0">
          <button
            type="button"
            onClick={() => (devMode === "live" ? fetchAll(true) : toast.info("Showing dev fixture data"))}
            disabled={refreshing}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 sm:gap-2 rounded-xl border border-slate-200 bg-white px-3 sm:px-4 py-2.5 text-[13px] sm:text-sm font-semibold text-slate-700 shadow-xs transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-slate-50 active:scale-[0.97] active:bg-slate-100 disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 shrink-0 ${refreshing ? "animate-spin" : ""}`} />
            <span className="truncate">{refreshing ? "Refreshing…" : "Refresh Status"}</span>
          </button>

          <Link
            href="/customer/raise-new-ticket"
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 sm:gap-2 rounded-xl bg-brand-gradient px-3 sm:px-4 py-2.5 text-[13px] sm:text-sm font-semibold text-white shadow-sm transition-[transform,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-brand-gradient-hover active:scale-[0.97]"
          >
            <Wrench className="h-4 w-4 shrink-0" />
            <span className="truncate">Report Issue</span>
          </Link>
        </div>
      </header>

      {/* Active Outage / Area Incident Alert */}
      {(snapshot?.openIncident || nasLikelyDown) && (
        <section
          role="alert"
          className="rounded-2xl border border-amber-200 bg-amber-50/90 p-4 sm:p-5 text-amber-950 shadow-xs"
        >
          <div className="flex items-start gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-amber-950 break-words">
                  {snapshot?.openIncident?.title || "Area Network Disruption Detected"}
                </h2>
                {snapshot?.openIncident?.status && (
                  <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                    {snapshot.openIncident.status}
                  </span>
                )}
              </div>
              {snapshot?.openIncident?.message && (
                <p className="mt-1.5 text-sm leading-relaxed text-amber-900/90 break-words">
                  {snapshot.openIncident.message}
                </p>
              )}
              <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-xs font-medium text-amber-900/80 tabular-nums">
                {snapshot?.openIncident?.id && (
                  <span className="[overflow-wrap:anywhere]">Incident: {snapshot.openIncident.id}</span>
                )}
                {formatDateTime(snapshot?.openIncident?.startedAt || snapshot?.nasStatus?.since) && (
                  <span>
                    Started: {formatDateTime(snapshot?.openIncident?.startedAt || snapshot?.nasStatus?.since)}
                  </span>
                )}
                {formatDateTime(snapshot?.openIncident?.eta) && (
                  <span>ETA: {formatDateTime(snapshot?.openIncident?.eta)}</span>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Top Row: Live Connection Status + Active Plan */}
      <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-3">
        {/* Live Connection Card */}
        <section className="rounded-2xl border border-slate-200/70 bg-white p-4 sm:p-6 shadow-xs lg:col-span-2 min-w-0">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <div
                className={`flex h-11 w-11 sm:h-12 sm:w-12 shrink-0 items-center justify-center rounded-2xl ${
                  snapshot?.online === true
                    ? "bg-emerald-50 text-emerald-600"
                    : snapshot?.online === false
                    ? "bg-red-50 text-red-600"
                    : "bg-slate-100 text-slate-500"
                }`}
              >
                {snapshot?.online === false ? (
                  <WifiOff className="h-5 w-5 sm:h-6 sm:w-6" />
                ) : (
                  <Wifi className="h-5 w-5 sm:h-6 sm:w-6" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Live Connection Status
                </p>
                <h2 className="mt-0.5 text-lg sm:text-xl font-bold text-slate-900">
                  {snapshot?.online === true
                    ? "Connected & Online"
                    : snapshot?.online === false
                    ? "Currently Offline"
                    : "Live Status Unavailable"}
                </h2>
                {overview?.snapshotError && (
                  <p className="mt-1 text-xs font-medium text-amber-700">
                    {overview.snapshotError}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {snapshot?.online !== null && snapshot?.online !== undefined && (
                <span
                  className={`inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
                    snapshot.online
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : "border-red-200 bg-red-50 text-red-800"
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      snapshot.online ? "bg-emerald-500" : "bg-red-500"
                    }`}
                  />
                  {snapshot.online ? "Online" : "Offline"}
                </span>
              )}

              {snapshot?.nasStatus && (
                <span
                  className={`inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${statusTone(
                    snapshot.nasStatus.status
                  )}`}
                >
                  <Radio className="h-3.5 w-3.5 shrink-0" />
                  {snapshot.nasStatus.status === "up"
                    ? "Router Up"
                    : snapshot.nasStatus.status === "likely_down"
                    ? "Area Router Down"
                    : "Router Unknown"}
                </span>
              )}
            </div>
          </div>

          {/* Session Details */}
          {snapshot?.lastSession ? (
            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <InfoField
                label="Session Started"
                value={formatDateTime(snapshot.lastSession.startedAt)}
                mono
              />
              <InfoField
                label="Session Duration"
                value={formatDuration(snapshot.lastSession.durationSeconds)}
                mono
              />
              <InfoField
                label="Last Ended"
                value={formatDateTime(snapshot.lastSession.endedAt)}
                mono
              />
              <InfoField
                label="Session IP"
                value={snapshot.lastSession.ipAddress}
                mono
                wrapAnywhere
              />
              {snapshot.lastSession.terminateCause && (
                <div className="sm:col-span-2">
                  <InfoField
                    label="Last Disconnect Reason"
                    value={snapshot.lastSession.terminateCause}
                  />
                </div>
              )}
            </div>
          ) : (
            <p className="mt-5 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-3 text-sm text-slate-500">
              No recent RADIUS session activity reported yet.
            </p>
          )}
        </section>

        {/* Plan & Expiry Card */}
        <section className="flex flex-col justify-between rounded-2xl border border-slate-200/70 bg-white p-4 sm:p-6 shadow-xs min-w-0">
          <div>
            <div className="flex items-start justify-between gap-2">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <CalendarClock className="h-5 w-5" />
              </div>
              {profile?.accountStatus && (
                <span
                  className={`inline-flex max-w-full shrink-0 items-center rounded-full border px-3 py-1 text-xs font-semibold ${statusTone(
                    profile.accountStatus
                  )}`}
                  title={profile.accountStatus}
                >
                  <span className="truncate max-w-[180px]">{profile.accountStatus}</span>
                </span>
              )}
            </div>

            <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-slate-400">
              Active Broadband Plan
            </p>
            <h2 className="mt-1 text-lg font-bold leading-snug text-slate-900 break-words">
              {profile?.planName || "Plan details not available"}
            </h2>

            {profile?.billingType && (
              <p className="mt-1 text-xs font-medium text-slate-500">
                Billing: {profile.billingType}
              </p>
            )}
          </div>

          <div className="mt-5 border-t border-slate-100 pt-4 space-y-2 text-sm tabular-nums">
            {expiryDateText && (
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-slate-500 shrink-0">
                  {isExpired ? "Expired on" : "Valid until"}
                </span>
                <span
                  className={`font-bold text-right ${
                    isExpired ? "text-red-600" : "text-slate-900"
                  }`}
                >
                  {expiryDateText}
                  {expiryRelative && (
                    <span className="ml-1.5 text-xs font-medium opacity-80">
                      ({expiryRelative})
                    </span>
                  )}
                </span>
              </div>
            )}
            {formatDateOnly(profile?.subscriberCreatedAt) && (
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-slate-500 shrink-0">Subscriber since</span>
                <span className="font-semibold text-slate-700 text-right">
                  {formatDateOnly(profile?.subscriberCreatedAt)}
                </span>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Middle Row: Technical Connection Details + Subscriber Profile */}
      <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-2">
        {/* Technical Connection & KYC */}
        <section className="rounded-2xl border border-slate-200/70 bg-white p-4 sm:p-6 shadow-xs min-w-0">
          <div className="mb-4 flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <RouterIcon className="h-4 w-4" />
            </div>
            <h2 className="text-base font-bold text-slate-900">Connection &amp; Verification</h2>
          </div>

          {hasTechnicalFields ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <InfoField
                  label="PPPoE Username"
                  value={profile?.pppoeUsername}
                  mono
                  copyable
                  wrapAnywhere
                />
              </div>
              <InfoField
                label="Customer Number"
                value={profile?.customerNumber}
                mono
                copyable
                wrapAnywhere
              />
              <InfoField label="Static IP" value={profile?.staticIp} mono copyable wrapAnywhere />
              <InfoField label="MAC Binding" value={profile?.macBinding} mono wrapAnywhere />
              <InfoField label="NAS / Gateway" value={profile?.nasName} mono wrapAnywhere />
              <InfoField label="KYC Status" value={profile?.kycStatus} />
              <InfoField label="Masked Aadhaar" value={profile?.maskedAadhaar} mono />
              <InfoField label="Masked PAN" value={profile?.maskedPan} mono />
            </div>
          ) : (
            <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-6 text-center text-sm text-slate-500">
              Technical connection parameters have not been synced yet.
            </p>
          )}
        </section>

        {/* Subscriber Contact & Location */}
        <section className="rounded-2xl border border-slate-200/70 bg-white p-4 sm:p-6 shadow-xs min-w-0">
          <div className="mb-4 flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <UserIcon className="h-4 w-4" />
            </div>
            <h2 className="text-base font-bold text-slate-900">Subscriber &amp; Location Details</h2>
          </div>

          {hasAddressOrPersonal ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <InfoField label="Registered Mobile" value={profile?.phone} mono />
              <InfoField label="Alternate Phone" value={profile?.alternatePhone} mono />
              <div className="sm:col-span-2">
                <InfoField label="Email Address" value={profile?.email} wrapAnywhere />
              </div>
              <div className="sm:col-span-2">
                <InfoField label="Installation Address" value={profile?.address} />
              </div>
              <InfoField label="POP / Service Area" value={profile?.popArea} wrapAnywhere />
              <InfoField label="Service Provider / Reseller" value={profile?.resellerName} />
            </div>
          ) : (
            <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-6 text-center text-sm text-slate-500">
              Contact and address details are not available yet.
            </p>
          )}
        </section>
      </div>

      {/* Bottom Row: Payments, Invoices & Recharge History */}
      <section className="rounded-2xl border border-slate-200/70 bg-white p-4 sm:p-6 shadow-xs min-w-0">
        <div className="flex flex-col gap-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <Receipt className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900">
                Payments, Invoices &amp; Recharges
              </h2>
              <p className="text-xs text-slate-500 tabular-nums">
                {loadingPayments && devMode === "live"
                  ? "Loading billing history…"
                  : formatCount(filteredPayments.length, "transaction", "transactions")}
              </p>
            </div>
          </div>

          {/* Filter Pills (horizontal single-row scroll on mobile, wrapped on sm:+) */}
          <div
            role="tablist"
            aria-label="Filter transactions by type"
            className="-mx-1 flex items-center gap-1.5 overflow-x-auto px-1 py-0.5 no-scrollbar sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0"
          >
            {(
              [
                ["all", "All"],
                ["recharge", "Recharges"],
                ["invoice", "Invoices"],
                ["receipt", "Receipts"],
                ["wallet", "Wallet"],
              ] as [PaymentFilter, string][]
            ).map(([key, label]) => {
              const active = paymentFilter === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setPaymentFilter(key);
                    setPage(1);
                  }}
                  className={`inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-[transform,background-color,color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] ${
                    active
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900"
                  }`}
                >
                  <span>{label}</span>
                  <span
                    className={`tabular-nums ${
                      active ? "text-slate-300" : "text-slate-400"
                    }`}
                  >
                    {numberFormatter.format(filterCounts[key])}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Payments Body */}
        {devMode === "live" && loadingPayments ? (
          <div className="mt-4 space-y-3 animate-pulse motion-reduce:animate-none">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-16 rounded-xl bg-slate-100" />
            ))}
          </div>
        ) : devMode === "live" && paymentsError ? (
          <div className="mt-4 flex flex-col items-center justify-center rounded-xl border border-red-100 bg-red-50/60 px-4 py-8 text-center">
            <p className="text-sm font-semibold text-red-800">{paymentsError}</p>
            <button
              type="button"
              onClick={() => fetchAll(true)}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 active:scale-[0.97]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </button>
          </div>
        ) : filteredPayments.length === 0 ? (
          <div className="mt-4 flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-12 text-center">
            <Wallet className="mb-2.5 h-8 w-8 text-slate-300" />
            <p className="text-sm font-semibold text-slate-700">No transactions found</p>
            <p className="mt-1 text-xs text-slate-500">
              {paymentFilter === "all"
                ? "Your recharges, invoices, receipts, and wallet transactions will appear here."
                : `No ${paymentFilter} records available for your account.`}
            </p>
          </div>
        ) : (
          <>
            <div className="mt-4 divide-y divide-slate-100">
              {paginatedPayments.map((item) => {
                const formattedDate = formatDateTime(item.date);
                const isNegative = item.amount < 0;

                return (
                  <div
                    key={item.id}
                    className="flex flex-col gap-3 py-4 sm:flex-row sm:items-start sm:justify-between"
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
                        {item.type === "wallet" ? (
                          <Wallet className="h-4 w-4" />
                        ) : item.type === "invoice" ? (
                          <Receipt className="h-4 w-4" />
                        ) : item.type === "receipt" ? (
                          <ShieldCheck className="h-4 w-4" />
                        ) : (
                          <CreditCard className="h-4 w-4" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                            {paymentTypeLabel(item.type)}
                          </span>
                          {item.status && (
                            <span
                              className={`inline-flex shrink-0 whitespace-nowrap items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusTone(
                                item.status
                              )}`}
                            >
                              {item.status}
                            </span>
                          )}
                          {item.method && (
                            <span className="text-xs font-medium text-slate-500 break-words">
                              via {item.method}
                            </span>
                          )}
                        </div>

                        {item.description && (
                          <p className="mt-1 text-sm font-semibold text-slate-800 line-clamp-2 break-words">
                            {item.description}
                          </p>
                        )}

                        <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 tabular-nums">
                          {formattedDate && <span>{formattedDate}</span>}
                          {item.gatewayReference && (
                            <span className="inline-flex items-center gap-1.5 font-mono">
                              <span title={item.gatewayReference}>
                                Ref: {middleTruncate(item.gatewayReference)}
                              </span>
                              <CopyButton value={item.gatewayReference} label="Reference ID" />
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Amount — never truncated, always tabular-nums */}
                    <div className="shrink-0 sm:text-right">
                      <p
                        className={`text-base font-bold tabular-nums whitespace-nowrap ${
                          isNegative ? "text-red-600" : "text-slate-900"
                        }`}
                      >
                        {formatMoney(item.amount, item.currency)}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Pagination */}
            {filteredPayments.length > PAGE_SIZE && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 text-xs text-slate-500 tabular-nums">
                <span>
                  Showing {numberFormatter.format(rangeStart)}–{numberFormatter.format(rangeEnd)} of{" "}
                  {numberFormatter.format(filteredPayments.length)}
                </span>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 active:scale-[0.97]"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    Previous
                  </button>
                  <span className="font-semibold text-slate-700">
                    Page {numberFormatter.format(safePage)} / {numberFormatter.format(totalPages)}
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 active:scale-[0.97]"
                  >
                    Next
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {/* Footer Sync Metadata */}
      {(formatDateTime(snapshot?.fetchedAt) || formatDateTime(profile?.lastSyncedAt)) && (
        <footer className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 tabular-nums">
          {formatDateTime(profile?.lastSyncedAt) && (
            <span className="inline-flex items-center gap-1.5">
              <Globe className="h-3.5 w-3.5 shrink-0" />
              Profile synced: {formatDateTime(profile?.lastSyncedAt)}
            </span>
          )}
          {formatDateTime(snapshot?.fetchedAt) && (
            <span className="inline-flex items-center gap-1.5">
              <Activity className="h-3.5 w-3.5 shrink-0" />
              Live status updated: {formatDateTime(snapshot?.fetchedAt)}
            </span>
          )}
        </footer>
      )}

      <DevDataToggle mode={devMode} onChange={handleDevModeChange} />
    </div>
  );
}

export default function MyInternetPage() {
  return (
    <Suspense fallback={<MyInternetSkeleton />}>
      <MyInternetContent />
    </Suspense>
  );
}
