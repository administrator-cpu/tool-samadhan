"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, ImagePlus, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useAuthStore } from "@/store/useAuthStore";
import { useCategoryStore } from "@/store/useCategoryStore";
import { useCustomerData } from "@/components/customer/CustomerDataContext";
import { SUPPORT_PHONE_CONFIG } from "@/components/customer/data/config";
import { Sticker, StickerName } from "@/components/customer/ui/Sticker";

const DEFAULT_QUICK_CHIPS = [
  "Slow since morning",
  "Red light blinking",
  "Already restarted router",
];

const DEFAULT_PLACEHOLDER =
  "Select an issue above or tell us what's happening...";

type CustomerIssueKey = "no-internet" | "slow-browsing" | "bill-recharge" | "other-issue";

interface CustomerIssueOption {
  key: CustomerIssueKey;
  label: string;
  subtitle: string;
  sticker: StickerName;
  matchKeywords: string[];
  quickChips: string[];
  placeholder: string;
}

const CUSTOMER_ISSUE_OPTIONS: CustomerIssueOption[] = [
  {
    key: "no-internet",
    label: "No Internet",
    subtitle: "Red light or offline",
    sticker: "no-internet",
    matchKeywords: ["no internet", "link down", "disconnect", "down", "los"],
    quickChips: [
      "Red light blinking",
      "No internet since morning",
      "Already restarted router",
    ],
    placeholder:
      "Example: Red light is blinking on the router since 9 AM even after restarting.",
  },
  {
    key: "slow-browsing",
    label: "Slow Browsing",
    subtitle: "Buffering or lag",
    sticker: "slow-wifi",
    matchKeywords: ["slow browsing", "slow wifi", "slow", "latency", "fluctuat"],
    quickChips: [
      "Slow since morning",
      "Buffering on video calls / YouTube",
      "Frequent WiFi disconnects",
    ],
    placeholder:
      "Example: YouTube and video calls are buffering since morning even near the router.",
  },
  {
    key: "bill-recharge",
    label: "Bill & Recharge",
    subtitle: "Payment or GST PDF",
    sticker: "bill-receipt",
    matchKeywords: ["bill", "recharge", "payment", "invoice"],
    quickChips: [
      "Paid but plan not activated",
      "Wrong bill amount",
      "Plan change request",
    ],
    placeholder:
      "Example: Paid via UPI today morning, but my plan still shows expired.",
  },
  {
    key: "other-issue",
    label: "Other Issue",
    subtitle: "Shifting homes",
    sticker: "help-chat",
    matchKeywords: ["other"],
    quickChips: [
      "Shifting to a new address",
      "Change WiFi name or password",
      "New router setup",
    ],
    placeholder:
      "Example: Shifting to a new flat next week — please help relocate my fiber line.",
  },
];

function resolveBackendCategory(
  option: CustomerIssueOption,
  categories: Array<{ id: number; name: string; code: string }>
): { id: number; exactMatch: boolean } | null {
  if (categories.length === 0) return null;
  for (const kw of option.matchKeywords) {
    const match = categories.find(
      (c) => c.name.toLowerCase().includes(kw) || c.code.toLowerCase().includes(kw)
    );
    if (match) return { id: match.id, exactMatch: true };
  }
  const others = categories.find(
    (c) => c.name.toLowerCase().includes("other") || c.code.toLowerCase().includes("other")
  );
  return { id: (others ?? categories[0]).id, exactMatch: false };
}

export default function CustomerReportProblemPage() {
  const router = useRouter();
  const { user } = useAuthStore();
  const { categories, fetchCategories } = useCategoryStore();
  const { mode, overview, refreshLine, loadTickets } = useCustomerData();

  const [selectedIssue, setSelectedIssue] = useState<CustomerIssueKey | "">("");
  const [selectedChips, setSelectedChips] = useState<string[]>([]);
  const [description, setDescription] = useState("");
  const [attachments, setAttachments] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [refreshingLine, setRefreshingLine] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetchCategories();
  }, [fetchCategories]);

  const profile = overview?.profile;
  const snapshot = overview?.snapshot;
  const isOnline = snapshot?.online === true;
  const helplinePhone = SUPPORT_PHONE_CONFIG.businessNumber;
  const autoConnectionId =
    profile?.pppoeUsername ||
    user?.endUserProfile?.pppoe_username ||
    profile?.customerNumber ||
    user?.endUserProfile?.customer_number ||
    profile?.phone ||
    user?.phone ||
    "SUBSCRIBER";

  const activeIssueOption = CUSTOMER_ISSUE_OPTIONS.find((opt) => opt.key === selectedIssue) ?? null;
  const activeQuickChips = activeIssueOption?.quickChips ?? DEFAULT_QUICK_CHIPS;
  const activePlaceholder = activeIssueOption?.placeholder ?? DEFAULT_PLACEHOLDER;

  const handleSelectIssue = (nextKey: CustomerIssueKey) => {
    if (nextKey === selectedIssue) return;
    if (selectedChips.length > 0 && description.trim() === selectedChips.join(". ")) {
      setDescription("");
    }
    setSelectedChips([]);
    setSelectedIssue(nextKey);
  };

  const toggleChip = (chip: string) => {
    const exists = selectedChips.includes(chip);
    const next = exists ? selectedChips.filter((c) => c !== chip) : [...selectedChips, chip];
    setSelectedChips(next);

    if (exists) {
      if (description.trim() === selectedChips.join(". ")) {
        setDescription(next.join(". "));
      }
      return;
    }

    if (!description.toLowerCase().includes(chip.toLowerCase())) {
      setDescription((cur) => (cur.trim() ? `${cur.trim()}. ${chip}` : chip));
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files) return;
    const chosen = Array.from(e.target.files);
    const valid: File[] = [];
    for (const file of chosen) {
      if (!file.type.startsWith("image/")) {
        toast.error(`${file.name} is not an image.`);
        continue;
      }
      if (file.size > 5 * 1024 * 1024) {
        toast.error(`${file.name} is larger than 5MB.`);
        continue;
      }
      valid.push(file);
    }
    setAttachments((prev) => [...prev, ...valid].slice(0, 10));
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const issueOption = CUSTOMER_ISSUE_OPTIONS.find((opt) => opt.key === selectedIssue);
    if (!issueOption) {
      toast.error("Please select what went wrong.");
      return;
    }
    const baseMessage =
      description.trim() || selectedChips.join(". ") || `Customer reported: ${issueOption.label}.`;

    if (mode === "demo") {
      toast.success("Demo Mode: Your help request has been submitted!");
      router.push("/customer/help");
      return;
    }

    let availableCategories = categories;
    if (availableCategories.length === 0) {
      await fetchCategories();
      availableCategories = useCategoryStore.getState().categories;
    }
    const resolved = resolveBackendCategory(issueOption, availableCategories);
    if (!resolved) {
      toast.error("Could not load support categories. Please try again.");
      return;
    }

    // Preserve customer-chosen topic if backend fell back to "Others" (e.g. Bill & Recharge)
    const finalMessage = resolved.exactMatch
      ? baseMessage
      : `[${issueOption.label}] ${baseMessage}`;

    setSubmitting(true);
    try {
      let res: any;
      if (attachments.length > 0) {
        const fd = new FormData();
        fd.append("message", finalMessage);
        fd.append("circuitDescription", autoConnectionId);
        fd.append("issueCategoryId", String(resolved.id));
        attachments.forEach((f) => fd.append("files", f));
        res = await api.post("/tickets", fd);
      } else {
        res = await api.post("/tickets", {
          message: finalMessage,
          circuitDescription: autoConnectionId,
          issueCategoryId: String(resolved.id),
        });
      }

      toast.success("Help request submitted! Our team will respond shortly.");
      await loadTickets(true);
      const createdId = res?.data?.id || res?.data?.ticket?.id;
      router.push(createdId ? `/customer/help/${createdId}` : "/customer/help");
    } catch (err: any) {
      toast.error(err?.message || "Could not submit your request. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickRefresh = async () => {
    setRefreshingLine(true);
    await refreshLine();
    setRefreshingLine(false);
  };

  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      {/* Top Back + Title Header + Live Connection Chip (matching Stitch 1:1) */}
      <header className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        <div className="flex items-center gap-3 min-w-0 sm:gap-3.5">
          <Link
            href="/customer/help"
            aria-label="Back to Help & Support"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E5E7EB] bg-white text-zinc-900 transition-colors hover:bg-zinc-50 sm:h-10 sm:w-10"
          >
            <ArrowLeft className="h-4 w-4 sm:h-5 sm:w-5" />
          </Link>
          <div className="min-w-0">
            <h1 className="font-outfit text-[20px] font-extrabold leading-tight text-zinc-900 sm:text-[26px] lg:text-[28px]">
              Report a WiFi Problem
            </h1>
            <p className="mt-0.5 text-[13px] text-zinc-500 sm:text-[15px]">
              Takes under 1 minute · Your connection details are attached automatically
            </p>
          </div>
        </div>

        {/* <span className="inline-flex max-w-full items-center gap-2 rounded-full border border-[#E5E7EB] bg-white px-3 py-1.5 font-mono text-[11px] font-medium text-zinc-900 sm:px-3.5 sm:py-2 sm:text-[12px]">
          <span className={`h-2 w-2 shrink-0 rounded-full ${isOnline ? "bg-[#16A34A]" : "bg-zinc-400"}`} />
          <span className="truncate">
            {[profile?.planName || "Fiber", autoConnectionId, profile?.popArea || snapshot?.nasStatus?.popName]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </span> */}
      </header>

      {/* Calm 2-Column Layout (Left 7 cols Form + Right 5 cols Helpful Guide) */}
      <section className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-12 items-start">
        {/* Left 7 cols: Step-by-Step Plain-English Form */}
        <form
          onSubmit={handleSubmit}
          className="card-elevation flex flex-col gap-5 rounded-[18px] border border-[#E5E7EB] bg-white p-4 sm:gap-6 sm:rounded-[24px] sm:p-6 lg:col-span-7 lg:p-7"
        >
          {/* Step 1: Curated 4 Customer Issue Cards (1-col at 768px sidebar width so zero labels truncate!) */}
          <div className="flex flex-col gap-3">
            <h2 className="font-outfit text-[16px] font-extrabold text-zinc-900 sm:text-[17px]">
              1. What went wrong?
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2 sm:gap-3.5">
              {CUSTOMER_ISSUE_OPTIONS.map((opt) => {
                const selected = selectedIssue === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => handleSelectIssue(opt.key)}
                    className={`relative flex items-center gap-3 rounded-[12px] p-3.5 text-left transition-colors cursor-pointer sm:gap-3.5 sm:p-4 ${
                      selected
                        ? "border-2 border-[#FF007A] bg-[#FFF0F6]"
                        : "border border-[#E5E7EB] bg-white hover:border-[#D4D4D8]"
                    }`}
                  >
                    {selected && (
                      <span className="absolute right-3 top-3 inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#FF007A] text-white">
                        <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                      </span>
                    )}
                    <Sticker name={opt.sticker} size={36} alt={opt.label} className="sm:h-[42px] sm:w-[42px]" />
                    <div className="min-w-0 pr-5">
                      <p className="font-outfit text-[15px] font-extrabold leading-snug text-zinc-900">
                        {opt.label}
                      </p>
                      <p className="text-[12px] leading-snug text-zinc-500">{opt.subtitle}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2: Tell us what's happening + Quick-Symptom Chips */}
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <h2 className="font-outfit text-[16px] font-extrabold text-zinc-900 sm:text-[17px]">
                2. Tell us what&apos;s happening
              </h2>
              <span className="text-[12px] text-zinc-500 sm:text-[13px]">(Optional)</span>
            </div>

            <div className="flex flex-wrap gap-2">
              {activeQuickChips.map((chip) => {
                const active = selectedChips.includes(chip);
                return (
                  <button
                    key={chip}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleChip(chip)}
                    className={`rounded-full px-3 py-1.5 text-[12px] transition-colors cursor-pointer sm:px-3.5 ${
                      active
                        ? "btn-fab5-slate font-semibold"
                        : "border border-[#E5E7EB] bg-[#F7F8FA] font-medium text-zinc-800 hover:border-[#D4D4D8]"
                    }`}
                  >
                    {active ? `✓ ${chip}` : chip}
                  </button>
                );
              })}
            </div>

            <textarea
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={activePlaceholder}
              className="w-full rounded-xl border border-[#E5E7EB] bg-[#F7F8FA] px-3.5 py-3 text-[14px] text-zinc-900 placeholder:text-zinc-400 focus:border-[#E1006A] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#FBCFE8] sm:px-4"
            />
          </div>

          {/* Step 3: Add Photos (3-col Stitch Grid) */}
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <h2 className="font-outfit text-[16px] font-extrabold text-zinc-900 sm:text-[17px]">
                3. Add Photos
              </h2>
              <span className="text-[12px] text-zinc-500 sm:text-[13px]">(Optional · up to 10 images)</span>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#D4D4D8] bg-[#F7F8FA] p-3.5 text-center transition-colors hover:bg-zinc-100 cursor-pointer sm:p-4"
              >
                <ImagePlus className="h-6 w-6 text-zinc-500" />
                <span className="text-[12px] font-semibold text-zinc-900">Add Photo</span>
                <span className="text-[11px] text-zinc-500">JPG, PNG · 5MB</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={handleFileChange}
              />

              {attachments.map((file, idx) => (
                <div
                  key={`${file.name}-${idx}`}
                  className="relative flex flex-col justify-between gap-2 rounded-[14px] border border-[#E5E7EB] bg-white p-1.5"
                >
                  <button
                    type="button"
                    aria-label={`Remove ${file.name}`}
                    onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                    className="btn-fab5-slate absolute -right-2 -top-2 inline-flex h-6 w-6 items-center justify-center rounded-full cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                  <div className="h-16 overflow-hidden rounded-lg border border-[#E5E7EB] bg-[#F7F8FA]">
                    <img
                      src={URL.createObjectURL(file)}
                      alt={file.name}
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <p className="truncate font-mono text-[11px] text-zinc-700">{file.name}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-col-reverse gap-2.5 border-t border-[#E5E7EB] pt-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            <Link
              href="/customer/help"
              className="py-2 text-center text-[13px] font-semibold text-zinc-500 hover:text-zinc-900 sm:py-0 sm:text-left"
            >
              Cancel
            </Link>
            <button
              type="submit"
              disabled={submitting}
              className="btn-fab5-primary w-full whitespace-nowrap rounded-full px-5 py-3 text-[14px] font-extrabold shadow-sm transition-opacity hover:opacity-95 disabled:opacity-60 cursor-pointer sm:w-auto sm:px-7"
            >
              {submitting ? "Submitting..." : "Submit Help Request →"}
            </button>
          </div>
        </form>

        {/* Right 5 cols: Calm Self-Help & What Happens Next (1:1 Stitch!) */}
        {/* <aside className="flex flex-col gap-4 sm:gap-5 lg:col-span-5">
           <article className="card-elevation flex flex-col gap-3.5 rounded-[18px] border border-[#E5E7EB] bg-white p-4 sm:gap-4 sm:rounded-[24px] sm:p-6">
            <div className="flex items-center gap-3 sm:gap-3.5">
              <Sticker name="router-restart" size={36} alt="Quick refresh" className="sm:h-11 sm:w-11" />
              <div className="min-w-0">
                <h2 className="font-outfit text-[16px] font-extrabold leading-snug text-zinc-900 sm:text-[17px]">
                  Try a 10-second line refresh first
                </h2>
                <p className="text-[12px] text-zinc-500 sm:text-[13px]">Fixes most slow WiFi issues automatically</p>
              </div>
            </div>
            <p className="text-[13px] text-zinc-500 sm:text-[14px]">
              Refreshes your fiber port at{" "}
              {snapshot?.nasStatus?.popName || profile?.popArea || "your local hub"} without changing
              your WiFi name or password.
            </p>
            <div>
              <button
                type="button"
                disabled={refreshingLine}
                onClick={handleQuickRefresh}
                className="inline-flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-[#D4D4D8] bg-white px-5 py-2.5 text-[13px] font-semibold text-[#3B4254] transition-colors hover:bg-zinc-50 disabled:opacity-60 cursor-pointer sm:w-auto"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshingLine ? "animate-spin" : ""}`} />
                <span>{refreshingLine ? "Refreshing..." : "Refresh Connection Now"}</span>
              </button>
            </div> 
          </article> 

          <article className="card-elevation flex flex-col gap-3.5 rounded-[18px] border border-[#E5E7EB] bg-white p-4 sm:gap-4 sm:rounded-[24px] sm:p-6">
            <h2 className="font-outfit text-[16px] font-extrabold text-zinc-900 sm:text-[17px]">
              What happens after you submit?
            </h2>
            <ol className="flex flex-col gap-3.5 text-[13px] sm:text-[14px]">
              <li className="flex items-start gap-3">
                <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#FFF0F6] text-[12px] font-extrabold text-[#B80056]">
                  1
                </span>
                <div>
                  <p className="font-semibold text-zinc-900">Instant ticket &amp; line diagnostics</p>
                  <p className="text-[12px] text-zinc-500 sm:text-[13px]">
                    Your router signal and area hub are checked automatically.
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3">
                <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#FFF0F6] text-[12px] font-extrabold text-[#B80056]">
                  2
                </span>
                <div>
                  <p className="font-semibold text-zinc-900">Local engineer assigned</p>
                  <p className="text-[12px] text-zinc-500 sm:text-[13px]">
                    {profile?.resellerName || "Your local fiber team"} gets your request immediately.
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3">
                <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#FFF0F6] text-[12px] font-extrabold text-[#B80056]">
                  3
                </span>
                <div>
                  <p className="font-semibold text-zinc-900">Live chat in English or हिंदी</p>
                  <p className="text-[12px] text-zinc-500 sm:text-[13px]">
                    Reply anytime, attach photos, or rate our support once resolved.
                  </p>
                </div>
              </li>
            </ol>
          </article> 

          {SUPPORT_PHONE_CONFIG.enabled && (
            <article className="card-elevation flex flex-col items-start gap-3 rounded-[18px] border border-[#E5E7EB] bg-white p-4 sm:flex-row sm:items-center sm:justify-between sm:rounded-[24px] sm:p-5">
              <div>
                <p className="text-[13px] font-semibold text-zinc-900">Need urgent phone help?</p>
                <p className="text-[12px] text-zinc-500">
                  {profile?.resellerName ? `${profile.resellerName} Helpline` : "Support Helpline"} · {SUPPORT_PHONE_CONFIG.hours}
                </p>
              </div>
              <a
                href={`tel:${helplinePhone}`}
                className="w-full whitespace-nowrap rounded-full border border-[#E5E7EB] bg-[#F7F8FA] px-3.5 py-2 text-center font-mono text-[13px] font-semibold tabular-nums text-zinc-900 hover:bg-zinc-100 sm:w-auto"
              >
                {helplinePhone}
              </a>
            </article>
          )}
        </aside> */}
      </section>
    </div>
  );
}
