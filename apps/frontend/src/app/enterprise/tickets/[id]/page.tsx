"use client";

import Link from "next/link";
import Image from "next/image";
import AgentImage from "@/assets/agent.png";
import Timeline from "@/components/ChatBoxTimelineMessages";
import Lightbox from "@/components/Lightbox";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { api } from "@/lib/api";
import { format } from "date-fns";
import { useSocket } from "@/hooks/useSocket";
import { useSocketStore } from "@/store/useSocketStore";
import { toast } from "sonner";
import { useRef } from "react";
import ReopenTicketModal from "@/components/ReopenTicketModal";
import LanguageToggle from "@/components/LanguageToggle";
import TicketDetailSkeleton from "@/components/TicketDetailSkeleton";

interface Ticket {
  id: number;
  ticket_no: string;
  status: string;
  subject: string;
  circuit_description: string | null;
  rca: string | null;
  rca_images?: string[];
  created_at: string;
  updated_at: string;
  closed_at: string | null;
  resolved_at: string | null;
  rating: number | null;
  rating_feedback: string | null;
  allow_customer_reply: boolean;
  contact_phone?: string | null;
  customer: {
    id: number;
    customer_id: string;
    name: string;
  };
  assigned_employee: {
    id: number;
    name: string;
    profile_image?: string | null;
  } | null;
}

interface TicketEvent {
  id: number;
  event_type: string;
  message: string;
  actor_name: string | null;
  created_at: string;
  metadata: any;
}

const getStatusBadgeConfig = (status: string) => {
  switch (status) {
    case "OPEN":
      return {
        dotClass: "bg-slate-400",
        pingClass: "bg-slate-600",
        textClass: "text-slate-600",
      };
    case "IN_PROGRESS":
      return {
        dotClass: "bg-amber-500",
        pingClass: "bg-amber-400",
        textClass: "text-amber-600",
      };
    case "ESCALATED":
      return {
        dotClass: "bg-red-500",
        pingClass: "bg-red-400",
        textClass: "text-red-600",
      };
    case "RESOLVED":
      return {
        dotClass: "bg-primary",
        pingClass: "bg-primary",
        textClass: "text-primary",
      };
    case "CLOSED":
    default:
      return {
        dotClass: "bg-slate-400",
        pingClass: "bg-slate-300",
        textClass: "text-slate-500",
      };
  }
};

const getSeverityConfig = (category: string) => {
  const catLower = (category || "").toLowerCase();
  if (
    catLower.includes("link down") ||
    catLower.includes("latency") ||
    catLower.includes("packet drop") ||
    catLower.includes("link fluctuating")
  ) {
    return { label: "CRITICAL", classes: "bg-red-100 text-red-700 border-red-200" };
  }
  if (
    catLower.includes("bgp issue") ||
    catLower.includes("bts access") ||
    catLower.includes("slow browsing")
  ) {
    return { label: "MEDIUM", classes: "bg-orange-100 text-orange-700 border-orange-200" };
  }
  return { label: "LOW", classes: "bg-yellow-100 text-yellow-700 border-yellow-200" };
};

export default function TicketDetailPage() {
  const { id } = useParams();
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [events, setEvents] = useState<TicketEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [replyMessage, setReplyMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [lightboxData, setLightboxData] = useState<{ images: string[], currentIndex: number } | null>(null);
  const [isReopenModalOpen, setIsReopenModalOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const statusConfig = ticket ? getStatusBadgeConfig(ticket.status) : { dotClass: "", pingClass: "", textClass: "" };

  useEffect(() => {
    if (!id) return;

    const fetchTicketDetails = async () => {
      try {
        const response = await api.get(`/tickets/${id}`);
        setTicket(response.data.ticket);
        setEvents(response.data.events);
      } catch (err: any) {
        if (err.code === "SESSION_CLEARED_SILENT") return;
        console.error("Failed to fetch ticket details:", err);
        setError("Failed to load ticket details. Please try again later.");
      } finally {
        setLoading(false);
      }
    };

    fetchTicketDetails();
  }, [id]);

  const { socket } = useSocket(id as string);
  const markEventSeen = useSocketStore((state) => state.markEventSeen);

  useEffect(() => {
    if (!socket) return;

    const handleUpdate = (data: any) => {
      console.log("[SOCKET] Received update:", data);

      if (data.event && data.event.visible_to_customer !== false) {
        setEvents((prev) => {
          if (prev.some((e) => e.id === data.event.id)) return prev;
          return [...prev, data.event].sort((a, b) => a.id - b.id);
        });
        markEventSeen(Number(id), data.event.id);
      }

      if (data.type === "NEW_EVENT") {
        toast.info("New message received");
      } else if (data.type === "REPLY_TOGGLED") {
        setTicket((prev) => {
          if (!prev) return null;
          return { ...prev, allow_customer_reply: data.allow_customer_reply };
        });
      } else if (data.type === "TICKET_STATUS_UPDATED") {
        setTicket((prev) => {
          if (!prev) return null;
          return { ...prev, ...data.ticket };
        });
        toast.success(`Ticket status updated to ${data.ticket?.status || "a new status"}`);
      } else if (data.type === "TICKET_ASSIGNED") {
        toast.info("Ticket assignment has been updated");
      } else if (data.type === "TICKET_RCA_UPDATED") {
        setTicket((prev) => {
          if (!prev) return null;
          return { ...prev, rca: data.rca, rca_images: data.rca_images };
        });
        toast.success("Root Cause Analysis (RCA) report has been updated!");
      } else if (data.type === "TICKET_RATING_UPDATED") {
        setTicket((prev) => {
          if (!prev) return null;
          return { ...prev, rating: data.rating, rating_feedback: data.rating_feedback };
        });
      } else if (data.type === "OUTAGE_DETAILS_UPDATED") {
        setTicket((prev) => {
          if (!prev) return null;
          return { ...prev, ...data.ticket };
        });
      } else if (data.type === "TRANSLATION_READY") {
        setEvents((prev) => prev.map(e =>
          e.id === data.eventId
            ? { ...e, translations: { ...(e as any).translations, [data.targetLang]: data.translatedText } }
            : e
        ));
      }
    };

    const handleMissedEvents = (data: { ticketId: number, events: TicketEvent[] }) => {
      if (Number(data.ticketId) !== Number(id)) return;

      console.log(`[SOCKET] Received ${data.events.length} missed events`);
      setEvents((prev) => {
        const newEvents = data.events.filter(e => !prev.some(p => p.id === e.id));
        if (newEvents.length === 0) return prev;

        const combined = [...prev, ...newEvents].sort((a, b) => a.id - b.id);

        const lastEvent = combined[combined.length - 1];
        if (lastEvent) {
          markEventSeen(Number(id), lastEvent.id);
        }

        return combined;
      });

      toast.info(`Synced ${data.events.length} new updates`);
    };

    socket.on("ticket_update", handleUpdate);
    socket.on("missed_events", handleMissedEvents);

    return () => {
      socket.off("ticket_update", handleUpdate);
      socket.off("missed_events", handleMissedEvents);
    };
  }, [socket, id, markEventSeen]);

  useEffect(() => {
    if (events && events.length > 0 && id) {
      const lastEvent = events[events.length - 1];
      markEventSeen(Number(id), lastEvent.id);
    }
  }, [events?.length, id, markEventSeen]);


  const handleStatusUpdate = async (newStatus: string, message?: string) => {
    try {
      await api.patch(`/tickets/${id}/status`, { status: newStatus, message });
      // Refresh data
      const response = await api.get(`/tickets/${id}`);
      setTicket(response.data.ticket);
      setEvents(response.data.events);
    } catch (err: any) {
      if (err.code === "SESSION_CLEARED_SILENT") return;
      console.error("Failed to update ticket status:", err);
      toast.error(err.message || "Failed to update ticket status");
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files?.length) return;

    const newFiles = Array.from(e.target.files);
    if (selectedFiles.length + newFiles.length > 10) {
      toast.error("Maximum of 10 images allowed.");
      return;
    }

    const validFiles: File[] = [];
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];

    for (const file of newFiles) {
      if (!allowedTypes.includes(file.type)) {
        toast.error(`Invalid file type: ${file.name}. Only JPEG, PNG, WEBP, HEIC, HEIF allowed.`);
        continue;
      }
      if (file.size > 5 * 1024 * 1024) {
        toast.error(`File too large: ${file.name}. Maximum size is 5MB.`);
        continue;
      }
      validFiles.push(file);
    }

    setSelectedFiles(prev => [...prev, ...validFiles]);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const removeFile = (indexToRemove: number) => {
    setSelectedFiles(prev => prev.filter((_, idx) => idx !== indexToRemove));
  };

  const handleSendReply = async () => {
    if (!replyMessage.trim() && selectedFiles.length === 0) return;
    setSending(true);
    try {
      if (selectedFiles.length > 0) {
        const formData = new FormData();
        formData.append("event_type", "USER_REPLY");
        if (replyMessage.trim()) formData.append("message", replyMessage.trim());
        selectedFiles.forEach(f => formData.append("images", f));

        await api.post(`/tickets/${id}/events`, formData);
      } else {
        await api.post(`/tickets/${id}/events`, {
          event_type: "USER_REPLY",
          message: replyMessage.trim()
        });
      }

      setReplyMessage("");
      setSelectedFiles([]);
      toast.success("Reply sent successfully");

      const response = await api.get(`/tickets/${id}`);
      setEvents(response.data.events);
    } catch (err: any) {
      toast.error(err.message || "Failed to send reply");
    } finally {
      setSending(false);
    }
  };

  if (loading) {
    return <TicketDetailSkeleton variant="customer" />;
  }

  if (error || !ticket) {
    return (
      <div className="min-h-full flex flex-col items-center justify-center bg-[#faf9fa] p-6 text-center">
        <h1 className="text-2xl font-bold text-slate-800 mb-4">{error || "Ticket not found"}</h1>
        <Link href="/enterprise/tickets" className="text-primary font-medium hover:underline">
          Back to My Tickets
        </Link>
      </div>
    );
  }

  const severityConfig = getSeverityConfig(ticket.subject);

  return (
    <div className="h-dvh flex flex-col bg-[#faf9fa] text-slate-900 overflow-hidden">
      {/* Header */}
      <header className="flex flex-col gap-2 sm:flex-row sm:items-center px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 sm:pr-16 md:px-6 md:py-4 md:pr-6 bg-white border-b border-gray-100 shadow-sm z-10">
        <div className="flex items-start sm:items-center gap-2 sm:gap-3 min-w-0 flex-1 pr-14 sm:pr-0">
          <Link
            href="/enterprise/tickets"
            aria-label="Back to My Tickets"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full hover:bg-gray-100 active:scale-95 transition-transform"
          >
            <span className="material-symbols-outlined">arrow_back</span>
          </Link>

          <div className="min-w-0 flex-1 pt-0.5 sm:pt-0">
            <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
              <h1 className="text-base sm:text-xl font-semibold break-words leading-snug">{ticket.subject}</h1>
              <span className={`shrink-0 px-2 py-0.5 rounded-md text-[11px] sm:text-[12px] font-black uppercase tracking-widest border ${severityConfig.classes}`}>
                {severityConfig.label}
              </span>
            </div>
            <p className="hidden sm:block text-sm font-medium text-slate-500 mt-0.5 select-text tabular-nums">
              {ticket.contact_phone ? "Opened by Operator · " : ""}#{ticket.ticket_no}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2 sm:gap-4 pl-12 sm:pl-0 shrink-0">
          <p className="sm:hidden text-xs font-semibold text-slate-500 tabular-nums select-text truncate">
            {ticket.contact_phone ? "Operator · " : ""}#{ticket.ticket_no}
          </p>
          <div className="flex items-center gap-2 sm:gap-4 shrink-0">
            <LanguageToggle />
            {ticket.status === "RESOLVED" && ticket.resolved_at && (() => {
              const resolvedAt = new Date(ticket.resolved_at);
              const now = new Date();
              const diffHours = (now.getTime() - resolvedAt.getTime()) / (1000 * 60 * 60);

              if (diffHours <= 24) {
                return (
                  <button
                    onClick={() => setIsReopenModalOpen(true)}
                    className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 bg-[#F5821F]/10 text-primary border border-primary/20 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap active:scale-95 transition-transform hover:bg-[#F5821F]/20"
                  >
                    <span className="material-symbols-outlined text-sm">restart_alt</span>
                    Reopen Ticket
                  </button>
                );
              }
              return null;
            })()}
          </div>
        </div>
      </header>

      {/* Layout */}
      <main className="flex flex-1 overflow-hidden max-w-[1400px] mx-auto w-full">
        <section className="flex-1 flex flex-col relative px-3 sm:px-5 overflow-y-auto overscroll-contain pt-4 sm:pt-6 max-md:[scrollbar-width:none] max-md:[&::-webkit-scrollbar]:hidden">
          {/* Mobile Ticket Summary Strip (mirrors desktop right sidebar) */}
          <div className="mb-3 rounded-xl border border-slate-200/80 bg-white p-3.5 shadow-xs lg:hidden shrink-0">
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Status</p>
                <div className="mt-1 flex items-center gap-1.5">
                  <span className="relative flex h-2 w-2 shrink-0">
                    {ticket.status !== "CLOSED" && (
                      <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${statusConfig.pingClass}`} />
                    )}
                    <span className={`relative inline-flex rounded-full h-2 w-2 ${statusConfig.dotClass}`} />
                  </span>
                  <span className={`truncate font-bold uppercase ${statusConfig.textClass}`}>
                    {ticket.status.replace(/_/g, " ")}
                  </span>
                </div>
              </div>

              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Agent</p>
                <p className="mt-1 truncate font-semibold text-slate-800">
                  {ticket.assigned_employee?.name || "Assigning..."}
                </p>
              </div>

              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Created</p>
                <p className="mt-0.5 truncate font-medium text-slate-700 tabular-nums">
                  {format(new Date(ticket.created_at), "MMM d, h:mm a")}
                </p>
              </div>

              {ticket.circuit_description && (
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Circuit</p>
                  <p className="mt-0.5 font-medium text-slate-700 [overflow-wrap:anywhere] select-text">
                    {ticket.circuit_description}
                  </p>
                </div>
              )}
            </div>
          </div>

          <Timeline 
            events={events} 
            onTranslationUpdate={(eventId, lang, text) => {
              setEvents((prev) => prev.map(e => 
                e.id === eventId 
                  ? { ...e, translations: { ...(e as any).translations, [lang]: text } } 
                  : e
              ));
            }} 
          />

          {ticket.allow_customer_reply && !["RESOLVED", "CLOSED"].includes(ticket.status) && (
            <div className={`mt-4 mb-6 rounded-lg border bg-white p-2 shadow-xl transition-all shrink-0 ${sending ? "border-slate-200 opacity-80" : "border-slate-200 focus-within:border-primary focus-within:ring-4 focus-within:ring-primary/10"}`}>
              <div className="px-3 sm:px-4 pt-3 flex items-center justify-between gap-2 mb-1">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="material-symbols-outlined text-primary text-[18px] shrink-0">chat</span>
                  <h3 className="text-xs sm:text-sm font-black uppercase tracking-widest text-slate-900 truncate">Send a Reply</h3>
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={sending || selectedFiles.length >= 10}
                  className="shrink-0 whitespace-nowrap flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-bold text-slate-500 hover:text-primary hover:bg-[#F5821F]/10 rounded-lg transition-colors disabled:opacity-50"
                  title="Attach images (Max 10)"
                >
                  <span className="material-symbols-outlined text-[18px]">attach_file</span>
                  Attach Image
                </button>
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileChange}
                  multiple
                  accept="image/jpeg, image/png, image/webp, image/heic, image/heif"
                  className="hidden"
                />
              </div>

              {selectedFiles.length > 0 && (
                <div className="px-3 sm:px-4 py-2 flex flex-wrap gap-3">
                  {selectedFiles.map((file, idx) => (
                    <div key={idx} className="relative group">
                      <div className="w-16 h-16 rounded-lg border border-slate-200 overflow-hidden bg-slate-50">
                        <Image
                          src={URL.createObjectURL(file)}
                          alt="preview"
                          width={64} height={64}
                          className={`object-cover ${sending ? "opacity-50" : ""}`}
                          onLoad={(e) => URL.revokeObjectURL((e.target as HTMLImageElement).src)}
                        />
                      </div>
                      {!sending && (
                        <button
                          onClick={() => removeFile(idx)}
                          aria-label="Remove attachment"
                          className="absolute -top-2 -right-2 bg-slate-800 text-white rounded-full w-6 h-6 sm:w-5 sm:h-5 flex items-center justify-center opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity hover:bg-red-500"
                        >
                          <span className="material-symbols-outlined text-[14px]">close</span>
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <textarea
                value={replyMessage}
                onChange={(e) => setReplyMessage(e.target.value)}
                enterKeyHint="send"
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    if ((replyMessage.trim() || selectedFiles.length > 0) && !sending) {
                      handleSendReply();
                    }
                  }
                }}
                disabled={sending}
                placeholder={selectedFiles.length > 0 ? "Add an optional message..." : "Agent requested more information. Type your message here..."}
                className="w-full min-h-[100px] resize-none border-none bg-transparent p-3 sm:p-4 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:ring-0 outline-hidden disabled:bg-transparent"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 pb-2 pt-2 border-t border-slate-50">
                <p className="text-[10px] font-bold text-slate-400">Agent will be notified immediately.</p>
                <button
                  onClick={handleSendReply}
                  disabled={sending || (!replyMessage.trim() && selectedFiles.length === 0)}
                  className="flex w-full sm:w-auto min-h-[42px] items-center justify-center gap-2 rounded-lg bg-brand-gradient px-6 py-2.5 text-sm font-black text-white hover:opacity-90 active:scale-[0.98] transition-all disabled:opacity-50"
                >
                  {sending ? (
                    <>
                      <span className="material-symbols-outlined animate-spin text-[16px]">sync</span>
                      {selectedFiles.length > 0 ? `Uploading secure files...` : "Sending..."}
                    </>
                  ) : (
                    <>
                      Send Reply
                      <span className="material-symbols-outlined text-[16px]">send</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {["RESOLVED", "CLOSED"].includes(ticket.status) && ticket.rca && (
            <div className="mt-0 mb-6 rounded-lg border border-primary/20 bg-[#F5821F]/5 p-4 sm:p-6 shadow-xs backdrop-blur-xs shrink-0">
              <div className="flex items-start gap-2">
                <span className="material-symbols-outlined text-2xl font-bold text-primary shrink-0">verified</span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-black uppercase tracking-wider text-primary">Root Cause Analysis (RCA)</h3>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#F5821F]/10 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-widest text-primary">
                      OFFICIAL REPORT
                    </span>
                  </div>
                  <p className="mt-1 text-[10px] font-bold text-slate-400 leading-snug uppercase tracking-widest">
                    Technical Resolution Summary
                  </p>
                  <div className="mt-3 rounded-lg bg-white/80 border border-primary/10 px-4 py-2 shadow-2xs">
                    <p className="whitespace-pre-line text-sm font-medium text-slate-800 leading-relaxed">
                      {ticket.rca}
                    </p>
                    {ticket.rca_images && ticket.rca_images.length > 0 && (
                      <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 mb-2">
                        {ticket.rca_images.map((img, idx) => (
                          <button
                            key={idx}
                            onClick={() => setLightboxData({ images: ticket.rca_images!, currentIndex: idx })}
                            type="button"
                            className="relative aspect-square rounded-lg border border-slate-200 overflow-hidden shadow-xs hover:opacity-90 hover:scale-[1.02] transition-all bg-slate-100 cursor-zoom-in"
                          >
                            <Image src={img} alt={`RCA Image ${idx + 1}`} fill className="object-cover" />
                          </button>
                        ))}
                      </div>
                    )}
                    {ticket.resolved_at && (
                      <span className="flex justify-end text-[11px] font-bold text-primary/80">
                        Resolved on {format(new Date(ticket.resolved_at), "MMM d, yyyy, h:mm a")}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
          {["RESOLVED", "CLOSED"].includes(ticket.status) && (
            <RatingSection
              ticket={ticket}
              onUpdateRating={(rating, feedback) => {
                setTicket((prev) => {
                  if (!prev) return null;
                  return { ...prev, rating, rating_feedback: feedback };
                });
              }}
            />
          )}
        </section>

        {lightboxData && (
          <Lightbox
            images={lightboxData.images}
            initialIndex={lightboxData.currentIndex}
            onClose={() => setLightboxData(null)}
          />
        )}

        <div className="hidden lg:block w-[300px] xl:w-[340px] shrink-0 p-6 bg-surface border-l border-gray-100 overflow-y-auto">
          {/* Status Stepper */}
          <div className="mb-10">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-text-main">
                {ticket.status.replace(/_/g, " ")}
              </h3>
            </div>

            {/* Progress Line */}
            <div className="relative mb-5">
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full rounded-full bg-primary transition-all duration-700 ease-out"
                  style={{
                    width: ticket.status === "OPEN" ? "15%" : ticket.status === "IN_PROGRESS" || ticket.status === "ESCALATED" ? "50%" : "100%"
                  }}
                />
              </div>

              <div className="absolute inset-0 flex items-center justify-between">
                {/* Received Point */}
                <div className="relative flex flex-col items-center">
                  {ticket.status === "OPEN" ? (
                    <div className="relative flex h-4 w-4 items-center justify-center">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-slate-500 opacity-40" />
                      <span className="relative inline-flex h-4 w-4 rounded-full bg-slate-500 shadow-[0_0_10px_rgba(245,158,11,0.8)]" />
                    </div>
                  ) : (
                    <span className="h-4 w-4 rounded-full border-4 border-white shadow-sm bg-primary" />
                  )}
                </div>

                {/* Investigating Point */}
                <div className="relative flex flex-col items-center">
                  {ticket.status === "IN_PROGRESS" ? (
                    <div className="relative flex h-4 w-4 items-center justify-center">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-500 opacity-40" />
                      <span className="relative inline-flex h-3 w-3 rounded-full bg-amber-500 shadow-[0_0_10px_rgba(245,158,11,0.8)]" />
                    </div>
                  ) : (ticket.status === "ESCALATED" ? (
                    <div className="relative flex h-4 w-4 items-center justify-center">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-40" />
                      <span className="relative inline-flex h-3 w-3 rounded-full bg-red-500 shadow-[0_0_10px_rgba(255,0,0,0.8)]" />
                    </div>) : (
                    <span className={`h-4 w-4 rounded-full border-4 border-white shadow-sm ${["RESOLVED", "CLOSED"].includes(ticket.status) ? "bg-primary" : "bg-slate-300"}`} />
                  ))}
                </div>

                {/* Resolved Point */}
                <div className="relative flex flex-col items-center">
                  {/* {["RESOLVED", "CLOSED"].includes(ticket.status) ? (
                    <div className="relative flex h-4 w-4 items-center justify-center">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-40" />
                      <span className="relative inline-flex h-3 w-3 rounded-full bg-primary shadow-[0_0_10px_rgba(245,130,31,0.8)]" />
                    </div>
                  ) : (
                    <span className="h-4 w-4 rounded-full border-4 border-white shadow-sm bg-slate-300" />
                  )} */}
                  <span className="h-4 w-4 rounded-full border-4 border-white shadow-sm bg-slate-300" />
                </div>
              </div>
            </div>

            <div className="flex justify-between text-xs font-medium">
              <span className={ticket.status === "OPEN" ? "text-amber-500 font-bold" : "text-slate-400"}>
                Received
              </span>
              <span className={ticket.status === "ESCALATED" ? "text-red-500 font-bold" : ticket.status === "IN_PROGRESS" ? "text-amber-500 font-bold" : "text-slate-400"}>
                Investigating
              </span>
              <span className={["RESOLVED", "CLOSED"].includes(ticket.status) ? "text-primary font-bold" : "text-slate-400"}>
                Resolved
              </span>
            </div>
          </div>

          <hr className="border-gray-100 mb-8" />

          {/* Ticket Details */}
          <h4 className="font-headings font-semibold text-text-main text-base mb-6">Ticket Details</h4>
          <div className="space-y-6">
            <div>
              <p className="text-muted text-xs font-bold tracking-wide uppercase mb-1">Status</p>
              <div className="flex items-center gap-2">
                <span className="relative flex h-2.5 w-2.5">
                  {ticket.status !== "CLOSED" && (
                    <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${statusConfig.pingClass}`}></span>
                  )}
                  <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${statusConfig.dotClass}`}></span>
                </span>
                <p className={`text-[15px] font-bold uppercase ${statusConfig.textClass}`}>{ticket.status.replace(/_/g, " ")}</p>
              </div>
            </div>
            <div>
              <p className="text-muted text-xs font-bold tracking-wide uppercase mb-1">Agent Assigned</p>
              <div className="flex items-center gap-3 mt-1.5">
                {ticket.assigned_employee?.profile_image ? (
                  <Image src={ticket.assigned_employee.profile_image} alt="Agent Profile Image" width={30} height={30} className="rounded-full object-cover ring-1 ring-slate-100" />
                ) : (
                  <Image src={AgentImage} alt="Agent Profile Image" width={30} height={30} className="rounded-full" />
                )}
                <p className="text-text-main text-[15px] font-medium">
                  {ticket.assigned_employee?.name || "Assigning..."}
                </p>
              </div>
            </div>

            <div>
              <p className="text-muted text-xs font-bold tracking-wide uppercase mb-1">Created</p>
              <p className="text-text-main text-[15px] font-medium">
                {format(new Date(ticket.created_at), "MMM d, yyyy, h:mm a")}
              </p>
            </div>

            {ticket.circuit_description && (
              <div>
                <p className="text-muted text-xs font-bold tracking-wide uppercase mb-1">Circuit Description</p>
                <p className="text-text-main text-[15px] font-medium">{ticket.circuit_description}</p>
              </div>
            )}
          </div>
        </div>
      </main>

      <ReopenTicketModal
        isOpen={isReopenModalOpen}
        onClose={() => setIsReopenModalOpen(false)}
        onConfirm={(reason) => {
          setIsReopenModalOpen(false);
          handleStatusUpdate("REOPENED", reason);
        }}
      />
    </div>
  );
}

function RatingSection({ ticket, onUpdateRating }: { ticket: Ticket; onUpdateRating: (r: number, f: string | null) => void }) {
  const [rating, setRating] = useState<number>(ticket.rating || 0);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [feedback, setFeedback] = useState<string>(ticket.rating_feedback || "");
  const [isEditing, setIsEditing] = useState<boolean>(!ticket.rating);
  const [loading, setLoading] = useState<boolean>(false);

  useEffect(() => {
    if (!isEditing) {
      setRating(ticket.rating || 0);
      setFeedback(ticket.rating_feedback || "");
    }
  }, [ticket.rating, ticket.rating_feedback, isEditing]);

  const handleSubmit = async () => {
    if (rating === 0) {
      toast.error("Please select a star rating");
      return;
    }
    setLoading(true);
    try {
      await api.post(`/tickets/${ticket.id}/rate`, {
        rating,
        feedback: feedback.trim() || undefined
      });
      toast.success(ticket.rating ? "Ticket feedback rating has been updated!" : "Thank you for your feedback!");
      onUpdateRating(rating, feedback.trim() || null);
      setIsEditing(false);
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || "Failed to submit rating");
    } finally {
      setLoading(false);
    }
  };

  if (!isEditing) {
    return (
      <div className="mt-4 mb-6 rounded-lg border border-slate-200 bg-white p-4 sm:p-6 shadow-xs shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-black uppercase tracking-wider text-slate-900">Your Feedback</h3>
            <p className="mt-0.5 text-[10px] font-bold text-slate-400 uppercase tracking-widest">
              Post-Resolution Satisfaction
            </p>
          </div>
          <button
            onClick={() => setIsEditing(true)}
            className="flex shrink-0 items-center gap-1 text-xs font-bold text-slate-500 hover:text-primary transition-colors"
          >
            <span className="material-symbols-outlined text-[16px]">edit</span>
            Edit Feedback
          </button>
        </div>

        <div className="mt-4 flex items-center gap-1.5">
          {Array.from({ length: 5 }).map((_, i) => {
            const isFilled = i < rating;
            return (
              <span
                key={i}
                className={`material-symbols-outlined text-[24px] ${isFilled ? "text-amber-500" : "text-slate-300"
                  }`}
                style={{ fontVariationSettings: isFilled ? "'FILL' 1" : "'FILL' 0" }}
              >
                star
              </span>
            );
          })}
          <span className="ml-2 text-sm font-black text-slate-700">{rating} / 5 Stars</span>
        </div>

        {ticket.rating_feedback && (
          <div className="mt-3 rounded-lg bg-slate-50 border border-slate-100 px-4 py-3">
            <p className="text-sm font-medium text-slate-700 leading-relaxed italic">
              "{ticket.rating_feedback}"
            </p>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="mt-4 mb-6 rounded-lg border border-slate-200 bg-white p-4 sm:p-6 shadow-xs shrink-0 transition-all">
      <div>
        <h3 className="text-sm font-black uppercase tracking-wider text-slate-900">Rate Your Experience</h3>
        <p className="mt-0.5 text-[10px] font-bold text-slate-400 uppercase tracking-widest">
          Help us improve our support quality
        </p>
      </div>

      <div className="mt-4 flex items-center gap-2">
        {Array.from({ length: 5 }).map((_, i) => {
          const starVal = i + 1;
          const isActive = starVal <= (hoverRating || rating);
          return (
            <button
              key={i}
              type="button"
              onMouseEnter={() => setHoverRating(starVal)}
              onMouseLeave={() => setHoverRating(0)}
              onClick={() => setRating(starVal)}
              className="focus:outline-hidden hover:scale-110 transition-transform"
            >
              <span
                className={`material-symbols-outlined text-[32px] ${isActive ? "text-amber-500" : "text-slate-300"
                  }`}
                style={{ fontVariationSettings: isActive ? "'FILL' 1" : "'FILL' 0" }}
              >
                star
              </span>
            </button>
          );
        })}
        {rating > 0 && (
          <span className="ml-2 text-xs font-black text-slate-500 uppercase tracking-wider">
            {rating === 1 && "Poor"}
            {rating === 2 && "Fair"}
            {rating === 3 && "Good"}
            {rating === 4 && "Very Good"}
            {rating === 5 && "Excellent"}
          </span>
        )}
      </div>

      <div className="mt-4 space-y-2">
        <label className="text-xs font-bold text-slate-500 uppercase tracking-widest">Comments (Optional)</label>
        <textarea
          value={feedback}
          onChange={(e) => setFeedback(e.target.value)}
          placeholder="Share your thoughts on how we handled your issue..."
          rows={3}
          className="w-full mt-2 rounded-lg border border-slate-200 bg-slate-50/50 px-4 py-3 text-sm text-slate-900 focus:border-primary focus:bg-white outline-hidden transition-all placeholder:text-slate-400 font-medium"
        />
      </div>

      <div className="mt-4 flex justify-end gap-3">
        {ticket.rating && (
          <button
            type="button"
            onClick={() => setIsEditing(false)}
            className="px-4 py-2 border border-slate-200 rounded-lg text-sm font-bold text-slate-600 hover:bg-slate-50 transition-colors"
          >
            Cancel
          </button>
        )}
        <button
          type="button"
          onClick={handleSubmit}
          disabled={loading || rating === 0}
          className="px-5 py-2.5 bg-brand-gradient hover:opacity-90 active:scale-[0.97] disabled:opacity-50 text-white rounded-lg text-sm font-bold shadow-sm transition-all"
        >
          {loading ? "Submitting..." : ticket.rating ? "Update Feedback" : "Submit Feedback"}
        </button>
      </div>
    </div>
  );
}