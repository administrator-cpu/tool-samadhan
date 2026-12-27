"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileCheck2, Lock, LogOut, Upload } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useAuthStore } from "@/store/useAuthStore";
import { useCustomerData } from "@/components/customer/CustomerDataContext";
import { SUPPORT_PHONE_CONFIG } from "@/components/customer/data/config";
import { formatDateShort, formatDisplayAddress, formatDisplayName } from "@/components/customer/data/formatters";
import { Sticker } from "@/components/customer/ui/Sticker";
import { AccountPageSkeleton, KycDocumentsSkeleton } from "@/components/customer/ui/CustomerSkeletons";

export default function CustomerAccountPage() {
  const router = useRouter();
  const { user, clearAuth, setLoggingOut } = useAuthStore();
  const { mode, fetched, overview, loadingOverview, kyc, loadingKyc, loadKyc } = useCustomerData();
  const [activeTab, setActiveTab] = useState<"personal" | "kyc">("personal");
  const [openingDocId, setOpeningDocId] = useState<string | null>(null);

  useEffect(() => {
    loadKyc();
  }, [loadKyc]);

  const profile = overview?.profile;
  const kycStatus = (kyc?.status || profile?.kycStatus || "pending").toLowerCase();
  const isKycVerified = kycStatus === "verified" || kycStatus === "approved";
  const docCount = kyc?.documents?.length ?? 0;
  const accountStatusRaw = (profile?.accountStatus || "active").toLowerCase();
  const isAccountHealthy =
    accountStatusRaw === "active" || accountStatusRaw === "online" || accountStatusRaw === "enabled";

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
          <h1 className="font-outfit text-[22px] font-extrabold leading-tight text-zinc-900 sm:text-[28px] lg:text-[30px]">
            Account &amp; KYC
          </h1>
          <p className="mt-0.5 text-[13px] text-zinc-500 sm:text-[15px]">
            Manage your telecom ID documents and installation address.
          </p>
        </div>
      </header>

      {/* Clean 2-Tab Navigation: Personal & Address (1st) · KYC & Documents (2nd) */}
      <div
        role="tablist"
        aria-label="Account sections"
        className="flex items-center gap-4 border-b border-[#E5E7EB] sm:gap-7"
        onKeyDown={(e) => {
          if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
            e.preventDefault();
            setActiveTab((prev) => (prev === "personal" ? "kyc" : "personal"));
          }
        }}
      >
        <button
          id="tab-personal"
          type="button"
          role="tab"
          aria-selected={activeTab === "personal"}
          aria-controls="panel-personal"
          onClick={() => setActiveTab("personal")}
          className={`relative whitespace-nowrap pb-3 text-[13px] font-semibold transition-colors sm:text-[14px] cursor-pointer ${
            activeTab === "personal"
              ? "text-[#B80056]"
              : "text-zinc-500 hover:text-zinc-900"
          }`}
        >
          Personal &amp; Address
          {activeTab === "personal" && (
            <span
              aria-hidden="true"
              className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[#B80056]"
            />
          )}
        </button>

        <button
          id="tab-kyc"
          type="button"
          role="tab"
          aria-selected={activeTab === "kyc"}
          aria-controls="panel-kyc"
          onClick={() => setActiveTab("kyc")}
          className={`relative inline-flex items-center gap-1.5 whitespace-nowrap pb-3 text-[13px] font-semibold transition-colors sm:gap-2 sm:text-[14px] cursor-pointer ${
            activeTab === "kyc"
              ? "text-[#B80056]"
              : "text-zinc-500 hover:text-zinc-900"
          }`}
        >
          <span>KYC &amp; Documents</span>
          {!isKycVerified && (
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#FEF3C7] px-1.5 text-[11px] font-extrabold text-[#92400E]">
              1
            </span>
          )}
          {activeTab === "kyc" && (
            <span
              aria-hidden="true"
              className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[#B80056]"
            />
          )}
        </button>
      </div>

      {/* Tab 1: Personal & Address (Line-free 2x2 grid + structured Installation Address) */}
      {activeTab === "personal" && (() => {
        const addr = profile?.addressDetails;
        const hasStructuredAddr = Boolean(
          addr && (addr.line1 || addr.line2 || addr.city || addr.district || addr.state || addr.pincode)
        );
        const localityCount = addr
          ? [addr.city, addr.district, addr.state, addr.pincode].filter(Boolean).length
          : 0;

        return (
          <section
            id="panel-personal"
            role="tabpanel"
            aria-labelledby="tab-personal"
            className="card-elevation overflow-hidden rounded-[20px] border border-[#E5E7EB] bg-white sm:rounded-[24px]"
          >
            <div className="p-4 sm:p-6 lg:p-7">
              <h2 className="font-outfit text-[17px] font-extrabold text-zinc-900 sm:text-[18px]">
                Personal Details
              </h2>

              <dl className="mt-5 grid grid-cols-1 gap-x-10 gap-y-5 sm:grid-cols-2">
                <div className="flex flex-col gap-1">
                  <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-zinc-400">
                    Full Name
                  </dt>
                  <dd className="break-words text-[15px] font-semibold text-zinc-900">
                    {formatDisplayName(profile?.name || user?.name) || "—"}
                  </dd>
                </div>

                <div className="flex flex-col gap-1">
                  <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-zinc-400">
                    Registered Mobile
                  </dt>
                  <dd className="font-mono text-[15px] font-medium tabular-nums text-zinc-900">
                    {profile?.phone || user?.phone || "—"}
                  </dd>
                </div>

                <div className="flex flex-col gap-1">
                  <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-zinc-400">
                    Email
                  </dt>
                  <dd className="break-all text-[15px] font-medium text-zinc-900">
                    {profile?.email || "Not added"}
                  </dd>
                </div>

                <div className="flex flex-col gap-1">
                  <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-zinc-400">
                    Account Status
                  </dt>
                  <dd
                    className={`text-[15px] font-semibold capitalize ${
                      isAccountHealthy ? "text-zinc-900" : "text-rose-700"
                    }`}
                  >
                    {profile?.accountStatus || "Active"}
                  </dd>
                </div>

                {profile?.alternatePhone && (
                  <div className="flex flex-col gap-1">
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-zinc-400">
                      Alternate Mobile
                    </dt>
                    <dd className="font-mono text-[15px] font-medium tabular-nums text-zinc-900">
                      {profile.alternatePhone}
                    </dd>
                  </div>
                )}

                {SUPPORT_PHONE_CONFIG.enabled && profile?.resellerPhone && (
                  <div className="flex flex-col gap-1">
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-zinc-400">
                      Support Helpline
                    </dt>
                    <dd className="font-mono text-[15px] font-semibold text-[#B80056]">
                      <a href={`tel:${profile.resellerPhone}`} className="hover:underline">
                        {profile.resellerPhone}
                      </a>
                    </dd>
                  </div>
                )}
              </dl>

              {/* Installation Address separated by one clean hairline */}
              <div className="mt-6 border-t border-[#E5E7EB] pt-5">
                <h3 className="font-outfit text-[15px] font-extrabold text-zinc-900 sm:text-[16px]">
                  Installation Address
                </h3>

                {hasStructuredAddr && addr ? (
                  <dl className="mt-4 flex flex-col gap-4">
                    {addr.line1 && (
                      <div className="flex flex-col gap-1">
                        <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-zinc-400">
                          Address Line 1
                        </dt>
                        <dd className="break-words text-[15px] font-medium leading-relaxed text-zinc-900">
                          {formatDisplayAddress(addr.line1)}
                        </dd>
                      </div>
                    )}

                    {addr.line2 && (
                      <div className="flex flex-col gap-1">
                        <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-zinc-400">
                          Address Line 2
                        </dt>
                        <dd className="break-words text-[15px] font-medium leading-relaxed text-zinc-900">
                          {formatDisplayAddress(addr.line2)}
                        </dd>
                      </div>
                    )}

                    {localityCount > 0 && (
                      <div
                        className={`grid grid-cols-2 gap-x-8 gap-y-4 ${
                          localityCount >= 4 ? "sm:grid-cols-4" : "sm:grid-cols-3"
                        }`}
                      >
                        {addr.city && (
                          <div className="flex flex-col gap-1">
                            <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-zinc-400">
                              City
                            </dt>
                            <dd className="break-words text-[15px] font-medium text-zinc-900">
                              {formatDisplayAddress(addr.city)}
                            </dd>
                          </div>
                        )}

                        {addr.district && (
                          <div className="flex flex-col gap-1">
                            <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-zinc-400">
                              District
                            </dt>
                            <dd className="break-words text-[15px] font-medium text-zinc-900">
                              {formatDisplayAddress(addr.district)}
                            </dd>
                          </div>
                        )}

                        {addr.state && (
                          <div className="flex flex-col gap-1">
                            <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-zinc-400">
                              State
                            </dt>
                            <dd className="break-words text-[15px] font-medium text-zinc-900">
                              {formatDisplayAddress(addr.state)}
                            </dd>
                          </div>
                        )}

                        {addr.pincode && (
                          <div className="flex flex-col gap-1">
                            <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-zinc-400">
                              Pincode
                            </dt>
                            <dd className="font-mono text-[15px] font-medium tabular-nums text-zinc-900">
                              {addr.pincode}
                            </dd>
                          </div>
                        )}
                      </div>
                    )}
                  </dl>
                ) : (
                  <p className="mt-2 break-words text-[15px] font-medium leading-relaxed text-zinc-900">
                    {formatDisplayAddress(profile?.address) || "Not updated"}
                  </p>
                )}
              </div>
            </div>

            {/* Conditional KYC Pending Reminder Footer (auto-hidden once verified) */}
            {!isKycVerified && (
              <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[#E5E7EB] bg-[#FAFAFB] px-4 py-3.5 sm:px-6 lg:px-7">
                <p className="flex items-center gap-2 text-[13px] text-zinc-600">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-[#D97706]" aria-hidden="true" />
                  <span>
                    <strong className="font-semibold text-[#B45309]">KYC Pending</strong> — upload your CAF form or contact support
                  </span>
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab("kyc")}
                  className="shrink-0 whitespace-nowrap text-[13px] font-semibold text-[#B80056] transition-colors hover:text-[#960046] cursor-pointer"
                >
                  Complete KYC →
                </button>
              </div>
            )}
          </section>
        );
      })()}

      {/* Tab 2: Focused KYC Verification & Uploaded Documents */}
      {activeTab === "kyc" && (
        <section
          id="panel-kyc"
          role="tabpanel"
          aria-labelledby="tab-kyc"
          className="card-elevation flex flex-col gap-5 rounded-[20px] border border-[#E5E7EB] bg-white p-4 sm:gap-6 sm:rounded-[24px] sm:p-6 lg:p-7"
        >
          {/* Top Section: KYC Verification Status */}
          <div className="flex flex-col gap-3.5 sm:gap-4">
            <div className="flex items-center gap-3 sm:items-start sm:gap-4">
              <Sticker name="kyc-id" size={40} alt="KYC ID verification" className="sm:h-14 sm:w-14" />
              <div className="flex min-w-0 flex-col gap-1.5">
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

            <p className="max-w-[68ch] text-[13px] text-zinc-500 sm:text-[14px]">
              {isKycVerified
                ? "Your telecom KYC verification is complete and compliant with DoT guidelines."
                : "Upload your signed CAF form or contact our support team to complete verification and avoid service interruption."}
            </p>

            {!isKycVerified && (
              <div className="flex flex-col gap-2.5 pt-1 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
                <Link
                  href="/customer/help/new?topic=kyc"
                  className="btn-fab5-primary w-full rounded-full px-5 py-2.5 text-center text-[13px] font-extrabold shadow-sm transition-opacity hover:opacity-95 sm:w-auto"
                >
                  Submit KYC via Support
                </Link>
                {SUPPORT_PHONE_CONFIG.enabled && profile?.resellerPhone && (
                  <a
                    href={`tel:${profile.resellerPhone}`}
                    className="w-full rounded-full border border-[#D4D4D8] bg-white px-4 py-2.5 text-center text-[13px] font-semibold text-[#3B4254] transition-colors hover:bg-zinc-50 sm:w-auto"
                  >
                    Call Support ({profile.resellerPhone})
                  </a>
                )}
              </div>
            )}
          </div>

          {/* Bottom Section: Uploaded Documents */}
          <div className="flex flex-col gap-3.5 border-t border-[#E5E7EB] pt-5 sm:pt-6">
            <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
              <h3 className="font-outfit text-[15px] font-extrabold text-zinc-900 sm:text-[16px]">
                Uploaded Documents
              </h3>
              {docCount > 0 && (
                <span className="inline-flex items-center gap-1.5 text-[11px] text-zinc-500 sm:text-[12px]">
                  <Lock className="h-3.5 w-3.5 shrink-0" />
                  <span>Links expire in a few minutes for your privacy</span>
                </span>
              )}
            </div>

            {(!fetched.kyc || loadingKyc) && !kyc ? (
              <KycDocumentsSkeleton />
            ) : docCount === 0 ? (
              <div className="flex items-start gap-3 rounded-[12px] border border-[#E5E7EB]/80 bg-[#F7F8FA] p-3.5 sm:items-center sm:p-4">
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#FEF3C7] text-[#92400E]">
                  <Upload className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold text-zinc-900">No documents uploaded yet</p>
                  <p className="text-[12px] text-zinc-500">
                    Our team will upload your CAF &amp; ID proof once verified.
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex flex-col divide-y divide-[#E5E7EB]">
                {kyc!.documents.map((doc) => (
                  <div key={doc.id} className="flex items-center justify-between gap-3 py-3.5 first:pt-0 last:pb-0">
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                          isKycVerified
                            ? "bg-[#ECFDF5] text-[#065F46]"
                            : "bg-amber-50 text-amber-700"
                        }`}
                      >
                        <FileCheck2 className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[14px] font-semibold capitalize text-zinc-900">
                          {doc.kind.replace(/_/g, " ")}
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate font-mono text-[12px] text-zinc-500">
                            {doc.maskedNumber ||
                              (doc.createdAt
                                ? `${isKycVerified ? "Verified" : "Uploaded"} ${formatDateShort(doc.createdAt)}`
                                : "On file")}
                          </p>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold sm:hidden ${
                              isKycVerified
                                ? "bg-[#ECFDF5] text-[#065F46]"
                                : "bg-amber-50 text-amber-800"
                            }`}
                          >
                            {isKycVerified ? "Verified" : "Uploaded"}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2.5">
                      <span
                        className={`hidden rounded-full px-2.5 py-0.5 text-[12px] font-semibold sm:inline-block ${
                          isKycVerified
                            ? "bg-[#ECFDF5] text-[#065F46]"
                            : "bg-amber-50 text-amber-800"
                        }`}
                      >
                        {isKycVerified ? "Verified" : "Uploaded"}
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
          </div>
        </section>
      )}

      {/* Mobile-only Sign Out (desktop uses sidebar Sign Out) */}
      <div className="md:hidden">
        <button
          type="button"
          onClick={handleLogout}
          className="card-elevation flex w-full items-center justify-center gap-2 rounded-[18px] border border-[#E5E7EB] bg-white px-4 py-3 text-[14px] font-semibold text-zinc-700 transition-colors hover:bg-red-50 hover:text-red-600 cursor-pointer"
        >
          <LogOut className="h-4 w-4" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );
}
