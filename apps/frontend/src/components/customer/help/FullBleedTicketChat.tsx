"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Paperclip,
  RotateCcw,
  Send,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useSocket } from "@/hooks/useSocket";
import { useSocketStore } from "@/store/useSocketStore";
import { useLanguageStore } from "@/store/useLanguageStore";
import Lightbox from "@/components/Lightbox";
import ReopenTicketModal from "@/components/ReopenTicketModal";
import { useCustomerData } from "@/components/customer/CustomerDataContext";
import {
  canReopenWithin24h,
  formatRelativeDate,
  formatTimeShort,
  getInitials,
} from "@/components/customer/data/formatters";
import { getRatingLabel, StarRating } from "@/components/customer/ui/StarRating";
import { Sticker } from "@/components/customer/ui/Sticker";
import { TicketChatSkeleton } from "@/components/customer/ui/CustomerSkeletons";
import {
  classifyCustomerEvent,
  formatMilestoneText,
} from "@/components/customer/help/formatCustomerEvent";

interface FullTicket {
  id: number | string;
  ticket_no: string;
  status: string;
  subject: string;
  rca: string | null;
  rca_images?: string[];
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
  rating: number | null;
  rating_feedback: string | null;
  allow_customer_reply: boolean;
  assigned_employee: {
    id: number | string;
    name: string;
    profile_image?: string | null;
  } | null;
}

interface ChatEvent {
  id: number;
  event_type: string;
  message: string | null;
  actor_user_id?: string | null;
  actor_name: string | null;
  created_at: string;
  metadata?: {
    attachments?: string[];
    oldStatus?: string;
    newStatus?: string;
    old_status?: string;
    new_status?: string;
    status?: string;
    autoClosed?: boolean;
    source?: string;
    [key: string]: any;
  };
  translations?: Record<string, string>;
}

const DEMO_DETAIL_TICKET: FullTicket = {
  id: "demo-11880",
  ticket_no: "TCK-11880",
  status: "RESOLVED",
  subject: "Slow WiFi Speed",
  rca: "Cleaned dust on splitter port #14 and reset your PPPoE session. Optical signal restored from -24.1 dBm to Strong (-18.4 dBm).",
  rca_images: [],
  created_at: new Date(Date.now() - 3 * 3600 * 1000).toISOString(),
  updated_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
  resolved_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
  rating: null,
  rating_feedback: null,
  allow_customer_reply: false,
  assigned_employee: { id: 1, name: "Amit Kumar" },
};

const DEMO_DETAIL_EVENTS: ChatEvent[] = [
  {
    id: 1,
    event_type: "TICKET_CREATED",
    message: "Hi, my WiFi speed dropped to 12 Mbps since morning even though my plan is 100 Mbps.",
    actor_name: "Rajesh Sharma",
    created_at: new Date(Date.now() - 3 * 3600 * 1000).toISOString(),
    translations: {
      hi: "नमस्ते, सुबह से मेरी वाई-फाई स्पीड 12 Mbps पर आ गई है जबकि मेरा प्लान 100 Mbps का है।",
    },
  },
  {
    id: 2,
    event_type: "AGENT_REPLY",
    message:
      "Hi Rajesh! I checked your fiber line — the optical signal dipped to -24 dBm. I'm cleaning the splitter connector and resetting your port now.",
    actor_name: "Amit Kumar",
    created_at: new Date(Date.now() - 2.7 * 3600 * 1000).toISOString(),
    translations: {
      hi: "नमस्ते राजेश! मैंने आपकी फाइबर लाइन चेक की — ऑप्टिकल सिग्नल -24 dBm पर गिर गया था। मैं अभी स्प्लिटर कनेक्टर साफ करके आपका पोर्ट रीसेट कर रहा हूँ।",
    },
  },
  {
    id: 3,
    event_type: "USER_REPLY",
    message: "Thanks Amit! Speed is back to 98 Mbps now.",
    actor_name: "Rajesh Sharma",
    created_at: new Date(Date.now() - 2.1 * 3600 * 1000).toISOString(),
    translations: {
      hi: "धन्यवाद अमित! स्पीड अब वापस 98 Mbps आ गई है।",
    },
  },
];

interface SelectedFilePreview {
  file: File;
  previewUrl: string;
}

const CHAT_COPY = {
  en: {
    backLabel: "Back to Help & Support",
    handledBy: "Handled by",
    opened: "Opened",
    resolved: "Resolved",
    closed: "Closed",
    working: "Working on it",
    workingShort: "Working",
    open: "Open",
    you: "You",
    supportTeam: "Support Team",
    autoUpdate: "Auto update",
    resolutionSummary: "Resolution Summary",
    yourFeedback: "Your feedback:",
    wasResolved: "Was your issue resolved?",
    stillFacing: "Still facing the same issue?",
    reopenBtn: "Reopen Ticket (24h)",
    reviewPlaceholder: "Share a quick review (optional)...",
    submitFeedback: "Submit Feedback",
    submitting: "Submitting...",
    reviewingNotice: "Our support team is reviewing your request. Replies will open shortly.",
    replyPlaceholder: "Write a reply in English or Hindi...",
    send: "Send",
    sending: "Sending...",
    today: "Today",
    yesterday: "Yesterday",
  },
  hi: {
    backLabel: "सहायता और सपोर्ट पर वापस जाएं",
    handledBy: "सहायक इंजीनियर:",
    opened: "शुरू हुआ",
    resolved: "हल हो गया",
    closed: "बंद",
    working: "जांच जारी है",
    workingShort: "जांच जारी",
    open: "खुला है",
    you: "आप",
    supportTeam: "सपोर्ट टीम",
    autoUpdate: "ऑटो अपडेट",
    resolutionSummary: "समाधान विवरण",
    yourFeedback: "आपकी रेटिंग:",
    wasResolved: "क्या आपकी समस्या हल हो गई?",
    stillFacing: "क्या अभी भी वही समस्या है?",
    reopenBtn: "टिकट फिर से खोलें (24 घंटे)",
    reviewPlaceholder: "संक्षिप्त अनुभव लिखें (वैकल्पिक)...",
    submitFeedback: "रेटिंग भेजें",
    submitting: "भेज रहे हैं...",
    reviewingNotice: "हमारी टीम आपके अनुरोध की जांच कर रही है। जल्द ही जवाब का विकल्प खुलेगा।",
    replyPlaceholder: "हिंदी या अंग्रेजी में जवाब लिखें...",
    send: "भेजें",
    sending: "भेज रहे हैं...",
    today: "आज",
    yesterday: "कल",
  },
} as const;

function getCalendarDayKey(isoDate?: string | null): string {
  if (!isoDate) return "";
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function formatDayDivider(isoDate: string, lang: "en" | "hi"): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === now.toDateString()) return CHAT_COPY[lang].today;
  if (d.toDateString() === yesterday.toDateString()) return CHAT_COPY[lang].yesterday;
  return d.toLocaleDateString(lang === "hi" ? "hi-IN" : "en-IN", {
    day: "numeric",
    month: "short",
    year: d.getFullYear() !== now.getFullYear() ? "numeric" : undefined,
  });
}

export function FullBleedTicketChat({ ticketId }: { ticketId: string }) {
  const isDemoId = ticketId.startsWith("demo-");
  const { mode, submitTicketRating, loadTickets } = useCustomerData();
  const isDemoMode = mode === "demo" || isDemoId;

  const [ticket, setTicket] = useState<FullTicket | null>(null);
  const [events, setEvents] = useState<ChatEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [replyText, setReplyText] = useState("");
  const [selectedFiles, setSelectedFiles] = useState<SelectedFilePreview[]>([]);
  const [sending, setSending] = useState(false);

  const [ratingVal, setRatingVal] = useState(0);
  const [ratingFeedback, setRatingFeedback] = useState("");
  const [submittingRating, setSubmittingRating] = useState(false);

  const [lightbox, setLightbox] = useState<{ images: string[]; currentIndex: number } | null>(null);
  const [reopenOpen, setReopenOpen] = useState(false);
  const reopenHandledRef = useRef(false);

  const { targetLang, setTargetLang } = useLanguageStore();
  const translatingRef = useRef<Set<number>>(new Set());
  const fileInputRef = useRef<HTMLInputElement>(null);
  const selectedFilesRef = useRef<SelectedFilePreview[]>([]);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    selectedFilesRef.current = selectedFiles;
  }, [selectedFiles]);

  // Revoke any remaining blob preview URLs on unmount
  useEffect(() => {
    return () => {
      selectedFilesRef.current.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    };
  }, []);

  // Auto-open Reopen modal when navigated via ?reopen=1
  useEffect(() => {
    if (!ticket || reopenHandledRef.current || typeof window === "undefined") return;
    const shouldReopen = new URLSearchParams(window.location.search).get("reopen") === "1";
    if (shouldReopen && canReopenWithin24h(ticket.status, ticket.resolved_at)) {
      reopenHandledRef.current = true;
      setReopenOpen(true);
    }
  }, [ticket]);

  const { socket } = useSocket(isDemoMode ? "" : ticketId);
  const markEventSeen = useSocketStore((s) => s.markEventSeen);

  // Initial load
  useEffect(() => {
    let active = true;
    const load = async () => {
      if (isDemoMode) {
        setTicket(DEMO_DETAIL_TICKET);
        setEvents(DEMO_DETAIL_EVENTS);
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const res = await api.get(`/tickets/${ticketId}`);
        if (!active) return;
        const t = res?.data?.ticket;
        const ev = res?.data?.events ?? [];
        setTicket(t);
        setEvents(ev);
        if (t?.rating) {
          setRatingVal(t.rating);
          setRatingFeedback(t.rating_feedback || "");
        }
      } catch (err: any) {
        if (err?.code !== "SESSION_CLEARED_SILENT") {
          setError(err?.message || "Could not load this support conversation.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [ticketId, isDemoMode]);

  // Real-time Socket.IO listener (live mode)
  useEffect(() => {
    if (!socket || isDemoMode) return;

    const handleUpdate = (data: any) => {
      if (data.event && data.event.visible_to_customer !== false) {
        setEvents((prev) => {
          if (prev.some((e) => e.id === data.event.id)) return prev;
          return [...prev, data.event].sort((a, b) => a.id - b.id);
        });
        markEventSeen(Number(ticketId), data.event.id);
      }
      if (data.type === "REPLY_TOGGLED") {
        setTicket((prev) => (prev ? { ...prev, allow_customer_reply: data.allow_customer_reply } : null));
      } else if (data.type === "TICKET_STATUS_UPDATED") {
        setTicket((prev) => (prev ? { ...prev, ...data.ticket } : null));
      } else if (data.type === "TICKET_RCA_UPDATED") {
        setTicket((prev) => (prev ? { ...prev, rca: data.rca, rca_images: data.rca_images } : null));
      } else if (data.type === "TICKET_RATING_UPDATED") {
        setTicket((prev) => (prev ? { ...prev, rating: data.rating, rating_feedback: data.rating_feedback } : null));
      } else if (data.type === "TRANSLATION_READY") {
        setEvents((prev) =>
          prev.map((e) =>
            e.id === data.eventId
              ? { ...e, translations: { ...e.translations, [data.targetLang]: data.translatedText } }
              : e
          )
        );
      }
    };

    const handleMissed = (data: { ticketId: number; events: ChatEvent[] }) => {
      if (Number(data.ticketId) !== Number(ticketId)) return;
      setEvents((prev) => {
        const fresh = data.events.filter((e) => !prev.some((p) => p.id === e.id));
        if (!fresh.length) return prev;
        return [...prev, ...fresh].sort((a, b) => a.id - b.id);
      });
    };

    socket.on("ticket_update", handleUpdate);
    socket.on("missed_events", handleMissed);
    return () => {
      socket.off("ticket_update", handleUpdate);
      socket.off("missed_events", handleMissed);
    };
  }, [socket, ticketId, isDemoMode, markEventSeen]);

  // On-demand Hindi translation
  useEffect(() => {
    if (isDemoMode || targetLang === "en") return;
    events.forEach(async (ev) => {
      if (!ev.message?.trim() || ev.translations?.[targetLang] || translatingRef.current.has(ev.id)) {
        return;
      }
      translatingRef.current.add(ev.id);
      try {
        const res = await api.post(`/events/${ev.id}/translate`, { targetLang });
        const translated = res?.data?.data?.translation ?? res?.data?.translation;
        if (translated) {
          setEvents((prev) =>
            prev.map((item) =>
              item.id === ev.id
                ? { ...item, translations: { ...item.translations, [targetLang]: translated } }
                : item
            )
          );
        }
      } catch {
        // Silent fallback to original text
      } finally {
        translatingRef.current.delete(ev.id);
      }
    });
  }, [targetLang, events, isDemoMode]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [events.length]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files?.length) return;
    const files = Array.from(e.target.files).filter((f) => {
      if (!f.type.startsWith("image/")) {
        toast.error(`${f.name} is not an image.`);
        return false;
      }
      if (f.size > 5 * 1024 * 1024) {
        toast.error(`${f.name} exceeds 5MB.`);
        return false;
      }
      return true;
    });
    setSelectedFiles((prev) => {
      const remaining = Math.max(0, 10 - prev.length);
      const added = files.slice(0, remaining).map((file) => ({
        file,
        previewUrl: URL.createObjectURL(file),
      }));
      return [...prev, ...added];
    });
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleRemoveSelectedFile = (index: number) => {
    setSelectedFiles((prev) => {
      const target = prev[index];
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((_, i) => i !== index);
    });
  };

  const clearSelectedFiles = () => {
    setSelectedFiles((prev) => {
      prev.forEach((item) => URL.revokeObjectURL(item.previewUrl));
      return [];
    });
  };

  const handleSendReply = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!replyText.trim() && selectedFiles.length === 0) return;

    if (isDemoMode) {
      setEvents((prev) => [
        ...prev,
        {
          id: Date.now(),
          event_type: "USER_REPLY",
          message: replyText.trim(),
          actor_name: "Rajesh Sharma",
          created_at: new Date().toISOString(),
        },
      ]);
      setReplyText("");
      clearSelectedFiles();
      return;
    }

    setSending(true);
    try {
      if (selectedFiles.length > 0) {
        const fd = new FormData();
        fd.append("event_type", "USER_REPLY");
        if (replyText.trim()) fd.append("message", replyText.trim());
        selectedFiles.forEach((item) => fd.append("images", item.file));
        await api.post(`/tickets/${ticketId}/events`, fd);
      } else {
        await api.post(`/tickets/${ticketId}/events`, {
          event_type: "USER_REPLY",
          message: replyText.trim(),
        });
      }
      setReplyText("");
      clearSelectedFiles();
      const res = await api.get(`/tickets/${ticketId}`);
      if (res?.data?.events) setEvents(res.data.events);
    } catch (err: any) {
      toast.error(err?.message || "Could not send message.");
    } finally {
      setSending(false);
    }
  };

  const handleSubmitRating = async (e: React.FormEvent) => {
    e.preventDefault();
    if (ratingVal < 1) {
      toast.error("Please tap a star rating first.");
      return;
    }
    setSubmittingRating(true);
    const ok = await submitTicketRating(ticketId, ratingVal, ratingFeedback);
    setSubmittingRating(false);
    if (ok) {
      setTicket((prev) =>
        prev ? { ...prev, rating: ratingVal, rating_feedback: ratingFeedback.trim() } : null
      );
    }
  };

  const handleReopenConfirm = async (reason: string) => {
    if (isDemoMode) {
      setTicket((prev) => (prev ? { ...prev, status: "OPEN", allow_customer_reply: true } : null));
      setReopenOpen(false);
      toast.success("Demo Mode: Ticket reopened!");
      return;
    }
    try {
      await api.patch(`/tickets/${ticketId}/status`, { status: "OPEN", message: reason });
      const res = await api.get(`/tickets/${ticketId}`);
      if (res?.data?.ticket) setTicket(res.data.ticket);
      if (res?.data?.events) setEvents(res.data.events);
      await loadTickets(true);
      setReopenOpen(false);
      toast.success("Ticket reopened. You can reply below.");
    } catch (err: any) {
      toast.error(err?.message || "Could not reopen ticket.");
    }
  };

  if (loading) {
    return <TicketChatSkeleton />;
  }

  if (error || !ticket) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 bg-white p-6 text-center">
        <p className="text-base font-extrabold text-zinc-900">{error || "Conversation not found"}</p>
        <Link href="/customer/help" className="text-sm font-semibold text-[#C8005E] hover:underline">
          ← Back to Help &amp; Support
        </Link>
      </div>
    );
  }

  const uiLang: "en" | "hi" = targetLang === "hi" ? "hi" : "en";
  const t = CHAT_COPY[uiLang];
  const isResolved = ticket.status === "RESOLVED" || ticket.status === "CLOSED";
  const canReopen = canReopenWithin24h(ticket.status, ticket.resolved_at);
  const alreadyRated = typeof ticket.rating === "number" && ticket.rating > 0;
  const chatMessages = events.filter(
    (ev) =>
      (ev.message && ev.message.trim().length > 0) ||
      (ev.metadata?.attachments && ev.metadata.attachments.length > 0)
  );

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col bg-white">
      {/* Unified Edge-to-Edge Top Bar — Clean 2-Row Full-Width Layout on Mobile, Single-Row on Desktop */}
      <header className="shrink-0 border-b border-[#E5E7EB] bg-white px-3 py-2.5 sm:px-8 sm:py-4">
        {/* Row 1: Back + Title + Ticket # + EN/हिंदी Toggle */}
        <div className="flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3.5">
            <Link
              href="/customer/help"
              aria-label={t.backLabel}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E5E7EB] bg-[#F7F8FA] text-zinc-900 transition-colors hover:bg-zinc-100"
            >
              <ArrowLeft className="h-[18px] w-[18px] sm:h-[19px] sm:w-[19px]" />
            </Link>

            <Sticker
              name={isResolved ? "ticket-resolved" : "slow-wifi"}
              size={40}
              alt=""
              className="hidden sm:block"
            />

            <div className="min-w-0">
              <div className="flex items-baseline gap-1.5 sm:gap-2.5">
                <h1 className="truncate font-outfit text-[16px] font-extrabold leading-tight text-zinc-900 sm:text-[21px]">
                  {ticket.subject || "WiFi Support"}
                </h1>
                <span className="shrink-0 whitespace-nowrap font-mono text-[11px] font-semibold text-zinc-500 sm:text-[12px]">
                  #{ticket.ticket_no}
                </span>
              </div>
              <p className="mt-0.5 hidden truncate text-[13px] text-zinc-500 sm:block">
                {ticket.assigned_employee?.name ? (
                  <>
                    {t.handledBy}{" "}
                    <span className="font-semibold text-zinc-900">{ticket.assigned_employee.name}</span> ·{" "}
                  </>
                ) : (
                  ""
                )}
                {t.opened} {formatRelativeDate(ticket.created_at)}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
            <span
              className={`hidden sm:inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold ${
                isResolved
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-amber-50 text-amber-800"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isResolved ? "bg-emerald-500" : "bg-amber-500"
                }`}
              />
              {ticket.status === "RESOLVED"
                ? t.resolved
                : ticket.status === "CLOSED"
                  ? t.closed
                  : ticket.status === "IN_PROGRESS"
                    ? t.working
                    : t.open}
            </span>

            {/* EN / हिंदी Toggle */}
            <div className="inline-flex rounded-full border border-zinc-200 bg-zinc-50 p-0.5 text-[11px] font-semibold sm:text-xs">
              <button
                type="button"
                onClick={() => setTargetLang("en")}
                className={`rounded-full px-2 py-1 transition-colors cursor-pointer sm:px-2.5 ${
                  targetLang === "en"
                    ? "bg-[#3B4254] text-white"
                    : "text-zinc-600 hover:text-zinc-900"
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setTargetLang("hi")}
                className={`rounded-full px-2 py-1 transition-colors cursor-pointer sm:px-2.5 ${
                  targetLang === "hi"
                    ? "bg-[#3B4254] text-white"
                    : "text-zinc-600 hover:text-zinc-900"
                }`}
              >
                हिंदी
              </button>
            </div>
          </div>
        </div>

        {/* Row 2 (Mobile Only): Full-Width Status + Engineer + Timestamp Strip (Zero dead space under toggle) */}
        <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[#F1F5F9] pt-2 sm:hidden">
          <div className="flex min-w-0 items-center gap-2">
            <span
              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                isResolved
                  ? "bg-[#ECFDF5] text-[#065F46]"
                  : "bg-[#FEF3C7] text-[#92400E]"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isResolved ? "bg-[#16A34A]" : "bg-[#D97706]"
                }`}
              />
              {ticket.status === "RESOLVED"
                ? t.resolved
                : ticket.status === "CLOSED"
                  ? t.closed
                  : ticket.status === "IN_PROGRESS"
                    ? t.workingShort
                    : t.open}
            </span>
            {ticket.assigned_employee?.name && (
              <span className="truncate text-[12px] font-semibold text-zinc-700">
                {ticket.assigned_employee.name}
              </span>
            )}
          </div>
          <span className="shrink-0 whitespace-nowrap text-[11px] font-medium text-zinc-500">
            {formatRelativeDate(ticket.created_at)}
          </span>
        </div>
      </header>

      {/* Edge-to-Edge Scrollable Chat Stream (Centered 800px on #FAFBFD) */}
      <div className="flex-1 overflow-y-auto bg-[#FAFBFD] px-3 py-5 sm:px-8 sm:py-7">
        <div className="mx-auto flex w-full max-w-[800px] flex-col gap-4 sm:gap-5">
          {chatMessages.length === 0 && (
            <div className="flex justify-center">
              <span className="rounded-full border border-[#E5E7EB] bg-white px-3 py-1 text-[11px] font-semibold text-zinc-500">
                {formatDayDivider(ticket.created_at, uiLang)}
              </span>
            </div>
          )}
          {chatMessages.map((ev, index) => {
            const eventKind = classifyCustomerEvent(ev);
            const isCustomer = eventKind === "customer";
            const isAi = eventKind === "ai";
            const displayText =
              targetLang !== "en" && ev.translations?.[targetLang]
                ? ev.translations[targetLang]
                : ev.message;
            const attachments: string[] = Array.isArray(ev.metadata?.attachments)
              ? ev.metadata!.attachments
              : [];
            const prevDayKey = index > 0 ? getCalendarDayKey(chatMessages[index - 1].created_at) : "";
            const currDayKey = getCalendarDayKey(ev.created_at);
            const showDayDivider = currDayKey && currDayKey !== prevDayKey;

            return (
              <div key={ev.id} className="flex flex-col gap-4 sm:gap-5">
                {showDayDivider && (
                  <div className="flex justify-center">
                    <span className="rounded-full border border-[#E5E7EB] bg-white px-3 py-1 text-[11px] font-semibold text-zinc-500">
                      {formatDayDivider(ev.created_at, uiLang)}
                    </span>
                  </div>
                )}

                {eventKind === "milestone" ? (
                  <div className="flex justify-center px-2">
                    <span className="rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-center text-[11px] font-medium leading-snug text-zinc-500 sm:rounded-full sm:px-3.5 sm:text-xs">
                      {formatMilestoneText(ev, uiLang)} ·{" "}
                      <span className="whitespace-nowrap">{formatTimeShort(ev.created_at)}</span>
                    </span>
                  </div>
                ) : (
                  <div className={`flex flex-col ${isCustomer ? "items-end" : "items-start"}`}>
                    {/* Sender + Timestamp */}
                    <div className="mb-1 flex items-center gap-2 text-xs text-zinc-500">
                      {isAi ? (
                        <Sticker name="samadhan-ai" size={28} alt="Samadhan AI" />
                      ) : !isCustomer ? (
                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#FFF0F6] text-[10px] font-extrabold text-[#B80056]">
                          {getInitials(ev.actor_name || ticket.assigned_employee?.name || "Support")}
                        </span>
                      ) : null}
                      <span className="font-semibold text-zinc-700">
                        {isCustomer
                          ? t.you
                          : isAi
                            ? "Samadhan AI"
                            : ev.actor_name || ticket.assigned_employee?.name || t.supportTeam}
                      </span>
                      {isAi && (
                        <span className="rounded-full border border-amber-200/80 bg-[#FFFBEB] px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                          {t.autoUpdate}
                        </span>
                      )}
                      <span>{formatTimeShort(ev.created_at)}</span>
                    </div>

                    {/* Message Bubble */}
                    {displayText && (
                      <div
                        className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed sm:max-w-[70%] ${
                          isCustomer
                            ? "rounded-tr-sm border border-[#FBCFE8] bg-[#FFF0F6] text-zinc-900"
                            : isAi
                              ? "rounded-tl-sm border border-amber-200/80 bg-[#FFFDF7] text-zinc-900"
                              : "rounded-tl-sm border border-zinc-200 bg-white text-zinc-900"
                        }`}
                      >
                        <p className="whitespace-pre-wrap break-words">{displayText}</p>
                      </div>
                    )}

                    {/* Inline Square Photo Thumbnails directly beneath bubble */}
                    {attachments.length > 0 && (
                      <div
                        className={`mt-2 flex flex-wrap gap-2 ${
                          isCustomer ? "justify-end" : "justify-start"
                        }`}
                      >
                        {attachments.map((imgUrl, idx) => (
                          <button
                            key={`${ev.id}-img-${idx}`}
                            type="button"
                            onClick={() => setLightbox({ images: attachments, currentIndex: idx })}
                            className="group relative h-[136px] w-[136px] overflow-hidden rounded-xl border border-[#E5E7EB] bg-white shadow-sm transition-transform hover:scale-[1.02] cursor-pointer"
                          >
                            <img
                              src={imgUrl}
                              alt={`Attachment ${idx + 1}`}
                              className="h-full w-full object-cover"
                            />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {/* Inline Emerald Resolution Summary Card */}
          {ticket.rca && (
            <div className="rounded-[20px] border border-emerald-200 bg-emerald-50/80 p-3.5 sm:rounded-[24px] sm:p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Sticker name="ticket-resolved" size={26} alt={t.resolved} className="sm:h-7 sm:w-7" />
                  <span className="whitespace-nowrap text-sm font-extrabold text-emerald-950">
                    {t.resolutionSummary}
                  </span>
                </div>
                {ticket.resolved_at && (
                  <span className="text-xs text-emerald-800">
                    {t.resolved} {formatRelativeDate(ticket.resolved_at)}
                  </span>
                )}
              </div>

              <p className="mt-2.5 text-sm leading-relaxed text-emerald-950 whitespace-pre-wrap">
                {ticket.rca}
              </p>

              {Array.isArray(ticket.rca_images) && ticket.rca_images.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {ticket.rca_images.map((url, idx) => (
                    <button
                      key={`rca-img-${idx}`}
                      type="button"
                      onClick={() => setLightbox({ images: ticket.rca_images!, currentIndex: idx })}
                      className="h-[130px] w-[130px] overflow-hidden rounded-[6px] border border-emerald-200 bg-white cursor-pointer sm:rounded-[8px]"
                    >
                      <img src={url} alt={`Resolution photo ${idx + 1}`} className="h-full w-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </div>

      {/* Flush Docked Bottom Bar: Rating + 24h Reopen (Resolved) OR Message Composer (Active) */}
      <footer className="shrink-0 border-t border-[#E5E7EB] bg-white px-3 py-3 sm:px-8 sm:py-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto w-full max-w-[800px]">
          {isResolved ? (
            alreadyRated ? (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-2.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  <span className="text-sm font-semibold text-zinc-900">{t.yourFeedback}</span>
                  <StarRating value={ticket.rating!} readOnly size={18} />
                  {ticket.rating_feedback && (
                    <span className="text-xs text-zinc-600 italic">
                      &ldquo;{ticket.rating_feedback}&rdquo;
                    </span>
                  )}
                </div>
                {canReopen && (
                  <button
                    type="button"
                    onClick={() => setReopenOpen(true)}
                    className="inline-flex w-fit items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>{t.reopenBtn}</span>
                  </button>
                )}
              </div>
            ) : (
              <form onSubmit={handleSubmitRating} className="space-y-3">
                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-sm font-extrabold text-zinc-900">{t.wasResolved}</span>
                    <StarRating value={ratingVal} onChange={setRatingVal} size={22} />
                    {ratingVal > 0 && (
                      <span className="text-xs font-semibold text-zinc-600">
                        {getRatingLabel(ratingVal)} ({ratingVal}/5)
                      </span>
                    )}
                  </div>
                  {canReopen && (
                    <div className="flex items-center gap-2">
                      <span className="hidden md:inline text-xs text-zinc-400">
                        {t.stillFacing}
                      </span>
                      <button
                        type="button"
                        onClick={() => setReopenOpen(true)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>{t.reopenBtn}</span>
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <input
                    type="text"
                    value={ratingFeedback}
                    onChange={(e) => setRatingFeedback(e.target.value)}
                    placeholder={t.reviewPlaceholder}
                    className="flex-1 rounded-full border border-zinc-200 bg-zinc-50 px-4 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#E1006A] focus:bg-white focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={ratingVal < 1 || submittingRating}
                    className="btn-fab5-primary rounded-full px-6 py-2.5 text-sm font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    {submittingRating ? t.submitting : t.submitFeedback}
                  </button>
                </div>
              </form>
            )
          ) : ticket.allow_customer_reply === false ? (
            <div className="text-center text-xs font-medium text-zinc-500">
              {t.reviewingNotice}
            </div>
          ) : (
            <form onSubmit={handleSendReply} className="space-y-2.5">
              {selectedFiles.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {selectedFiles.map((item, idx) => (
                    <div
                      key={`${item.file.name}-${idx}`}
                      className="relative h-14 w-14 overflow-hidden rounded-lg border border-zinc-200"
                    >
                      <img src={item.previewUrl} alt={item.file.name} className="h-full w-full object-cover" />
                      <button
                        type="button"
                        aria-label={`Remove ${item.file.name}`}
                        onClick={() => handleRemoveSelectedFile(idx)}
                        className="absolute right-0.5 top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-zinc-900/75 text-white cursor-pointer"
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  aria-label="Attach photo"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 cursor-pointer"
                >
                  <Paperclip className="h-4 w-4" />
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={handleFileChange}
                />

                <input
                  type="text"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder={t.replyPlaceholder}
                  className="min-w-0 flex-1 rounded-full border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#E1006A] focus:bg-white focus:outline-none sm:px-4"
                />

                <button
                  type="submit"
                  disabled={sending || (!replyText.trim() && selectedFiles.length === 0)}
                  aria-label={t.send}
                  className="btn-fab5-primary inline-flex h-10 w-10 shrink-0 items-center justify-center gap-1.5 rounded-full text-sm font-semibold disabled:opacity-50 cursor-pointer sm:w-auto sm:px-5"
                >
                  <Send className="h-4 w-4" />
                  <span className="hidden sm:inline">{sending ? t.sending : t.send}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </footer>

      {/* Existing Lightbox + Reopen Modal */}
      {lightbox && (
        <Lightbox
          images={lightbox.images}
          initialIndex={lightbox.currentIndex}
          onClose={() => setLightbox(null)}
        />
      )}

      <ReopenTicketModal
        isOpen={reopenOpen}
        onClose={() => setReopenOpen(false)}
        onConfirm={handleReopenConfirm}
      />
    </div>
  );
}
