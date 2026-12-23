"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, FileCheck2, Lock, Upload } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useAuthStore } from "@/store/useAuthStore";
import { useCustomerData } from "@/components/customer/CustomerDataContext";
import { formatDateShort } from "@/components/customer/data/formatters";
import { Sticker } from "@/components/customer/ui/Sticker";
import { AccountPageSkeleton, KycDocumentsSkeleton } from "@/components/customer/ui/CustomerSkeletons";

export default function CustomerAccountPage() {
  const router = useRouter();
  const { user, clearAuth, setLoggingOut } = useAuthStore();
  const { mode, fetched, overview, loadingOverview, kyc, loadingKyc, loadKyc } = useCustomerData();
  const [openingDocId, setOpeningDocId] = useState<string | null>(null);

  useEffect(() => {
    loadKyc();
  }, [loadKyc]);

  const profile = overview?.profile;
  const kycStatus = (kyc?.status || profile?.kycStatus || "pending").toLowerCase();
  const isKycVerified = kycStatus === "verified" || kycStatus === "approved";
  const docCount = kyc?.documents?.length ?? 0;

  const handleOpenKycDoc = async (docId: string, kind: string) => {
    if (mode === "demo") {
      toast.success(`Demo Mode: Opened ${kind.replace(/_/g, " ")} document`);
      return;
    }
    setOpeningDocId(docId);
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("accessToken") : null;
      const apiBase = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api").replace(/\/$/, "");
      const res = await fetch(`${apiBase}/end-user/kyc/documents/${encodeURIComponent(docId)}/file`, {
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error("Unable to open this KYC document right now.");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank", "noopener,noreferrer");
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err: any) {
      toast.error(err?.message || "Could not open document.");
    } finally {
      setOpeningDocId(null);
    }
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await api.post("/logout");
    } catch {
      // Ignore
    } finally {
      clearAuth();
      toast.success("Signed out");
      router.replace("/auth/login?mode=phone");
    }
  };

  if ((!fetched.overview || loadingOverview) && !overview) {
    return <AccountPageSkeleton />;
  }

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        <div>
          <h1 className="font-outfit text-[22px] font-extrabold leading-tight text-zinc-900 sm:text-[26px]">
            Account &amp; KYC
          </h1>
          <p className="mt-0.5 text-[13px] text-zinc-500 sm:text-[14px]">
            Manage your telecom ID documents, installation address, and privacy consent.
          </p>
        </div>
      </header>

      {/* 12-col Split: Left 7 cols (KYC Hero + Documents + Security/Relocation) + Right 5 cols (Personal + Partner + DPDP) */}
      <section className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-12 items-start">
        {/* Left 7 cols */}
        <div className="flex flex-col gap-4 sm:gap-5 lg:col-span-7">
          {/* KYC Verification Hero Card */}
          <article className="card-elevation flex flex-col gap-3.5 rounded-[18px] border border-[#E5E7EB] bg-white p-4 sm:gap-4 sm:rounded-[24px] sm:p-6">
            <div className="flex items-center gap-3 sm:items-start sm:gap-4">
              <Sticker name="kyc-id" size={40} alt="KYC ID verification" className="sm:h-14 sm:w-14" />
              <div className="flex flex-col gap-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-outfit text-[18px] font-extrabold text-zinc-900 sm:text-[20px]">
                    KYC Verification
                  </h2>
                  {isKycVerified ? (
                    <span className="whitespace-nowrap rounded-full bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-extrabold text-[#065F46] sm:text-[12px]">
                      KYC Verified
                    </span>
                  ) : (
                    <span className="whitespace-nowrap rounded-full bg-[#FEF3C7] px-2.5 py-0.5 text-[11px] font-semibold text-[#92400E] sm:text-[12px]">
                      {docCount > 0 ? `${docCount} Uploaded · 1 Action Needed` : "KYC Pending"}
                    </span>
                  )}
                </div>
                <div className="hidden flex-wrap items-center gap-2 sm:flex">
                  <span className="rounded-lg border border-[#E5E7EB] bg-[#F7F8FA] px-2.5 py-1 font-mono text-[12px] tabular-nums text-zinc-900">
                    CAF No: {kyc?.cafNo || profile?.kycCafNo || "Pending"}
                  </span>
                  <span className="rounded-lg border border-[#E5E7EB] bg-[#F7F8FA] px-2.5 py-1 font-mono text-[12px] tabular-nums text-zinc-900">
                    Aadhaar: {kyc?.aadhaar || profile?.maskedAadhaar || "Not linked"}
                  </span>
                </div>
              </div>
            </div>

            {/* Full-width chips on mobile so zero dead whitespace sits below the icon */}
            <div className="flex flex-wrap items-center gap-2 sm:hidden">
              <span className="rounded-lg border border-[#E5E7EB] bg-[#F7F8FA] px-2.5 py-1 font-mono text-[12px] tabular-nums text-zinc-900">
                CAF No: {kyc?.cafNo || profile?.kycCafNo || "Pending"}
              </span>
              <span className="rounded-lg border border-[#E5E7EB] bg-[#F7F8FA] px-2.5 py-1 font-mono text-[12px] tabular-nums text-zinc-900">
                Aadhaar: {kyc?.aadhaar || profile?.maskedAadhaar || "Not linked"}
              </span>
            </div>

            <p className="text-[13px] text-zinc-500 sm:text-[14px]">
              {isKycVerified
                ? "Your telecom KYC verification is complete and compliant with DoT guidelines."
                : "Upload your signed CAF form or contact your local service partner to complete verification and avoid service interruption."}
            </p>

            {!isKycVerified && (
              <div className="flex flex-col gap-2.5 pt-1 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
                <Link
                  href="/customer/help/new"
                  className="btn-fab5-primary w-full rounded-full px-5 py-2.5 text-center text-[13px] font-extrabold shadow-sm transition-opacity hover:opacity-95 sm:w-auto"
                >
                  Submit KYC via Support
                </Link>
                {profile?.resellerPhone && (
                  <a
                    href={`tel:${profile.resellerPhone}`}
                    className="w-full rounded-full border border-[#D4D4D8] bg-white px-4 py-2.5 text-center text-[13px] font-semibold text-[#3B4254] transition-colors hover:bg-zinc-50 sm:w-auto"
                  >
                    Call Partner ({profile.resellerPhone})
                  </a>
                )}
              </div>
            )}
          </article>

          {/* Submitted Documents Card (Concentric: 24px - 14px = 10px mobile; 28px - 16px = 12px desktop) */}
          <article className="card-elevation flex flex-col gap-3.5 rounded-[24px] border border-[#E5E7EB] bg-white p-3.5 sm:gap-4 sm:rounded-[28px] sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-1.5 px-1.5 pt-1 sm:gap-2 sm:px-2 sm:pt-1.5">
              <h2 className="font-outfit text-[17px] font-extrabold text-zinc-900 sm:text-[18px]">
                Your KYC Documents
              </h2>
              <span className="inline-flex items-center gap-1.5 text-[11px] text-zinc-500 sm:text-[12px]">
                <Lock className="h-3.5 w-3.5 shrink-0" />
                <span>Links expire in a few minutes for your privacy</span>
              </span>
            </div>

            {(!fetched.kyc || loadingKyc) && !kyc ? (
              <KycDocumentsSkeleton />
            ) : docCount === 0 ? (
              <div className="flex items-start gap-3 rounded-[10px] border border-dashed border-[#D4D4D8] bg-[#F7F8FA] p-3.5 sm:items-center sm:rounded-[12px] sm:p-4">
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#FEF3C7] text-[#92400E]">
                  <Upload className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold text-zinc-900">No documents uploaded yet</p>
                  <p className="text-[12px] text-zinc-500">
                    Your local partner ({profile?.resellerName || "FAB5 Fiber"}) will upload your CAF &amp; ID proof.
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex flex-col divide-y divide-[#E5E7EB]">
                {kyc!.documents.map((doc) => (
                  <div key={doc.id} className="flex items-center justify-between gap-3 py-3.5 first:pt-0 last:pb-0">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#065F46]">
                        <FileCheck2 className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[14px] font-semibold capitalize text-zinc-900">
                          {doc.kind.replace(/_/g, " ")}
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate font-mono text-[12px] text-zinc-500">
                            {doc.maskedNumber || (doc.createdAt ? `Verified ${formatDateShort(doc.createdAt)}` : "On file")}
                          </p>
                          <span className="rounded-full bg-[#ECFDF5] px-2 py-0.5 text-[10px] font-semibold text-[#065F46] sm:hidden">
                            Verified
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0">
                      <span className="hidden rounded-full bg-[#ECFDF5] px-2.5 py-0.5 text-[12px] font-semibold text-[#065F46] sm:inline-block">
                        Verified
                      </span>
                      <button
                        type="button"
                        disabled={openingDocId === doc.id}
                        onClick={() => handleOpenKycDoc(doc.id, doc.kind)}
                        className="rounded-full border border-[#D4D4D8] bg-white px-3.5 py-1.5 text-[12px] font-semibold text-[#3B4254] transition-colors hover:bg-zinc-50 cursor-pointer"
                      >
                        {openingDocId === doc.id ? "Opening..." : "View"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </article>

          {/* Account Security & Relocation Card (Concentric: 24px - 14px = 10px mobile; 28px - 16px = 12px desktop) */}
          <article className="card-elevation flex flex-col gap-3.5 rounded-[24px] border border-[#E5E7EB] bg-white p-3.5 sm:gap-4 sm:rounded-[28px] sm:p-4">
            <div className="flex items-center justify-between gap-2 px-1.5 pt-1 sm:px-2 sm:pt-1.5">
              <div className="min-w-0">
                <h2 className="font-outfit text-[16px] font-extrabold text-zinc-900 sm:text-[17px]">
                  Account Security &amp; Relocation
                </h2>
                <p className="text-[12px] text-zinc-500">
                  Mobile login protection and home address shifting
                </p>
              </div>
              <span className="shrink-0 rounded-full bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-semibold text-[#065F46]">
                Protected
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-3.5">
              <div className="flex flex-col justify-between gap-3 rounded-[10px] border border-[#E5E7EB] bg-[#F7F8FA] p-3.5 sm:rounded-[12px]">
                <div>
                  <p className="text-[12px] font-semibold text-zinc-900">Portal Login</p>
                  <p className="mt-0.5 text-[12px] text-zinc-500">
                    Signed in via{" "}
                    <span className="font-mono text-zinc-900">{profile?.phone || user?.phone || "—"}</span>
                  </p>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#065F46]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#16A34A]" />
                    <span>Verified mobile</span>
                  </span>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="text-[12px] font-semibold text-zinc-600 hover:text-zinc-900 hover:underline cursor-pointer"
                  >
                    Sign Out
                  </button>
                </div>
              </div>

              <div className="flex flex-col justify-between gap-3 rounded-[10px] border border-[#E5E7EB] bg-[#F7F8FA] p-3.5 sm:rounded-[12px]">
                <div>
                  <p className="text-[12px] font-semibold text-zinc-900">Shifting Homes?</p>
                  <p className="mt-0.5 text-[12px] text-zinc-500">
                    Move your FAB5 Fiber line to a new address easily.
                  </p>
                </div>
                <div>
                  <Link
                    href="/customer/help/new"
                    className="inline-block rounded-full border border-[#D4D4D8] bg-white px-3 py-1.5 text-[12px] font-semibold text-[#3B4254] transition-colors hover:bg-zinc-50"
                  >
                    Request Address Shift
                  </Link>
                </div>
              </div>
            </div>
          </article>
        </div>

        {/* Right 5 cols */}
        <div className="flex flex-col gap-4 lg:col-span-5">
          {/* Personal & Installation Address */}
          <article className="card-elevation flex flex-col gap-3 rounded-[18px] border border-[#E5E7EB] bg-white p-4 sm:rounded-[24px] sm:p-5">
            <h2 className="font-outfit text-[16px] font-extrabold text-zinc-900">
              Personal &amp; Installation Address
            </h2>
            <dl className="flex flex-col divide-y divide-[#E5E7EB] text-[13px]">
              <div className="flex items-center justify-between gap-3 py-2">
                <dt className="shrink-0 text-zinc-500">Full Name</dt>
                <dd className="min-w-0 break-words text-right font-semibold text-zinc-900">
                  {profile?.name || user?.name || "—"}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-2">
                <dt className="shrink-0 text-zinc-500">Registered Mobile</dt>
                <dd className="text-right font-mono font-medium tabular-nums text-zinc-900">
                  {profile?.phone || user?.phone || "—"}
                </dd>
              </div>
              {profile?.alternatePhone && (
                <div className="flex items-center justify-between gap-3 py-2">
                  <dt className="shrink-0 text-zinc-500">Alternate Mobile</dt>
                  <dd className="text-right font-mono font-medium tabular-nums text-zinc-900">
                    {profile.alternatePhone}
                  </dd>
                </div>
              )}
              <div className="flex flex-col items-start gap-0.5 py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                <dt className="shrink-0 text-zinc-500">Email</dt>
                <dd className="w-full break-all text-left font-medium text-zinc-900 sm:w-auto sm:text-right">
                  {profile?.email || "Not added"}
                </dd>
              </div>
              <div className="flex flex-col items-start gap-0.5 py-2 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                <dt className="shrink-0 text-zinc-500">Installation Address</dt>
                <dd className="break-words text-left font-medium leading-snug text-zinc-900 sm:text-right">
                  {profile?.address || "Not updated"}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 pt-2">
                <dt className="shrink-0 text-zinc-500">Account Status</dt>
                <dd className="inline-flex items-center gap-1.5 font-semibold text-[#065F46]">
                  <span className="h-2 w-2 rounded-full bg-[#16A34A]" />
                  <span className="capitalize">
                    {profile?.accountStatus || "Active"} ({profile?.billingType || "Prepaid"})
                  </span>
                </dd>
              </div>
            </dl>
          </article>

          {/* Local Service Partner & Area POP */}
          <article className="card-elevation flex flex-col gap-3 rounded-[18px] border border-[#E5E7EB] bg-white p-4 sm:rounded-[24px] sm:p-5">
            <h2 className="font-outfit text-[16px] font-extrabold text-zinc-900">
              Local Service Partner &amp; Area POP
            </h2>
            <dl className="flex flex-col divide-y divide-[#E5E7EB] text-[13px]">
              <div className="flex items-center justify-between gap-3 py-2">
                <dt className="shrink-0 text-zinc-500">ISP Brand</dt>
                <dd className="font-semibold text-zinc-900">FAB5 Fiber</dd>
              </div>
              <div className="flex flex-col items-start gap-0.5 py-2 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                <dt className="shrink-0 text-zinc-500">Local Partner</dt>
                <dd className="break-words text-left font-semibold leading-snug text-zinc-900 sm:text-right">
                  {profile?.resellerName || "FAB5 Local Team"}
                  {profile?.resellerCode ? (
                    <>
                      {" "}
                      <span className="whitespace-nowrap">({profile.resellerCode})</span>
                    </>
                  ) : (
                    ""
                  )}
                </dd>
              </div>
              <div className="flex flex-col items-start gap-0.5 py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                <dt className="shrink-0 text-zinc-500">Area POP</dt>
                <dd className="break-words text-left font-semibold text-zinc-900 sm:text-right">
                  {overview?.snapshot?.nasStatus?.popName || profile?.popArea || "Local Hub"}
                </dd>
              </div>
              {profile?.resellerPhone && (
                <div className="flex items-center justify-between gap-3 py-2">
                  <dt className="shrink-0 text-zinc-500">Partner Support</dt>
                  <dd className="font-mono font-semibold text-[#B80056]">
                    <a href={`tel:${profile.resellerPhone}`} className="hover:underline">
                      {profile.resellerPhone}
                    </a>
                  </dd>
                </div>
              )}
              <div className="flex items-center justify-between gap-3 pt-2">
                <dt className="shrink-0 text-zinc-500">Billing Cycle</dt>
                <dd className="font-semibold capitalize text-zinc-900">
                  {profile?.billingType || "Prepaid"} · {profile?.planValidityDays || 30} days
                </dd>
              </div>
            </dl>
          </article>

          {/* DPDP Privacy Consent Card */}
          <article className="card-elevation flex flex-col gap-2.5 rounded-[18px] border border-[#E5E7EB] bg-white p-4 sm:rounded-[24px] sm:p-5">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ECFDF5] px-2.5 py-1 text-[12px] font-semibold text-[#065F46]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>DPDP Privacy Consent Active</span>
              </span>
            </div>
            <p className="text-[13px] text-zinc-500">
              {profile?.subscriberCreatedAt
                ? `Active since ${formatDateShort(profile.subscriberCreatedAt)} · `
                : ""}
              Used strictly for DoT telecom KYC compliance and connection support.
            </p>
          </article>
        </div>
      </section>
    </div>
  );
}
