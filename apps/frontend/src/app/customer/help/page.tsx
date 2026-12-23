"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { useCustomerData } from "@/components/customer/CustomerDataContext";
import {
  canReopenWithin24h,
  formatRelativeDate,
} from "@/components/customer/data/formatters";
import { CustomerTicketListItem } from "@/components/customer/data/types";
import { RateTicketModal } from "@/components/customer/help/RateTicketModal";
import { getRatingLabel, StarRating } from "@/components/customer/ui/StarRating";
import { Sticker } from "@/components/customer/ui/Sticker";
import { HelpTicketListSkeleton } from "@/components/customer/ui/CustomerSkeletons";
import { formatTicketPreviewText } from "@/components/customer/help/formatCustomerEvent";

type FilterTab = "all" | "active" | "past";

export default function CustomerHelpPage() {
  const { fetched, overview, loadingOverview, tickets, loadingTickets, loadTickets, refreshLine, submitTicketRating } =
    useCustomerData();
  const [filter, setFilter] = useState<FilterTab>("all");
  const [refreshingLine, setRefreshingLine] = useState(false);
  const [editRatingTarget, setEditRatingTarget] = useState<CustomerTicketListItem | null>(null);

  // Per-ticket inline outside rating state (so unrated resolved tickets can be rated right from the list — 1:1 Stitch!)
  const [draftRatings, setDraftRatings] = useState<Record<string, { stars: number; text: string; saving: boolean }>>({});

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  const snapshot = overview?.snapshot;
  const profile = overview?.profile;
  const isOnline = snapshot?.online === true;
  const helplinePhone = profile?.resellerPhone || "1800-120-5544";

  const activeList = tickets.filter((t) =>
    ["OPEN", "IN_PROGRESS", "ESCALATED", "REOPENED"].includes(t.status)
  );
  const pastList = tickets.filter(
    (t) => !["OPEN", "IN_PROGRESS", "ESCALATED", "REOPENED"].includes(t.status)
  );
  const visibleTickets = filter === "active" ? activeList : filter === "past" ? pastList : tickets;

  const handleQuickRefresh = async () => {
    setRefreshingLine(true);
    await refreshLine();
    setRefreshingLine(false);
  };

  const setDraft = (id: string, patch: Partial<{ stars: number; text: string; saving: boolean }>) => {
    setDraftRatings((prev) => {
      const base = prev[id] ?? { stars: 0, text: "", saving: false };
      return {
        ...prev,
        [id]: { ...base, ...patch },
      };
    });
  };

  const handleInlineReviewSubmit = async (ticketId: string) => {
    const draft = draftRatings[ticketId];
    if (!draft || draft.stars < 1) return;
    setDraft(ticketId, { saving: true });
    await submitTicketRating(ticketId, draft.stars, draft.text);
    setDraft(ticketId, { saving: false });
  };

  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      {/* Top Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
            <h1 className="font-outfit text-[22px] font-extrabold leading-tight text-zinc-900 sm:text-[28px] lg:text-[30px]">
              Help &amp; Support
            </h1>
            {(!fetched.overview || loadingOverview) && !overview ? (
              <span className="skeleton-shimmer hidden h-7 w-36 rounded-full md:inline-block" aria-hidden="true" />
            ) : (
              <span
                className={`hidden md:inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-[12px] font-semibold ${
                  isOnline ? "bg-[#ECFDF5] text-[#065F46]" : "bg-zinc-100 text-zinc-600"
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${isOnline ? "bg-[#16A34A]" : "bg-zinc-400"}`} />
                <span>{isOnline ? "Your WiFi is Working" : "WiFi Offline"}</span>
              </span>
            )}
          </div>
          <p className="mt-0.5 text-[13px] text-zinc-500 sm:text-[15px]">
            Track your live and past requests — click any ticket to open chat and details.
          </p>
        </div>

        <Link
          href="/customer/help/new"
          className="btn-fab5-primary w-full whitespace-nowrap rounded-full px-6 py-3 text-center text-[14px] font-extrabold shadow-sm transition-opacity hover:opacity-95 sm:w-auto"
        >
          + Report a Problem
        </Link>
      </header>

      {/* Quick Utility Strip (stacks cleanly on < sm so 320px/375px never crush text!) */}
      <section className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-2">
        <article className="card-elevation flex flex-col items-start gap-3 rounded-[22px] border border-[#E5E7EB] bg-white p-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:rounded-[24px] sm:p-4">
          <div className="flex items-center gap-3 min-w-0 sm:gap-3.5">
            <Sticker name="router-restart" size={34} alt="Refresh connection" className="sm:h-10 sm:w-10" />
            <div className="min-w-0">
              <p className="font-outfit text-[15px] font-extrabold text-zinc-900 sm:text-[16px]">
                WiFi acting slow?
              </p>
              <p className="text-[12px] text-zinc-500 sm:text-[13px]">
                Try a quick 10-second line refresh before raising a ticket
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={refreshingLine}
            onClick={handleQuickRefresh}
            className="inline-flex w-full shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-[#D4D4D8] bg-white px-4 py-2 text-[13px] font-semibold text-[#3B4254] transition-colors hover:bg-zinc-50 disabled:opacity-60 cursor-pointer sm:w-auto"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshingLine ? "animate-spin" : ""}`} />
            <span>{refreshingLine ? "Refreshing..." : "Refresh Line"}</span>
          </button>
        </article>

        <article className="card-elevation flex flex-col items-start gap-3 rounded-[22px] border border-[#E5E7EB] bg-white p-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:rounded-[24px] sm:p-4">
          <div className="flex items-center gap-3 min-w-0 sm:gap-3.5">
            <Sticker name="help-chat" size={34} alt="Helpline support" className="sm:h-10 sm:w-10" />
            <div className="min-w-0">
              <p className="font-outfit text-[15px] font-extrabold text-zinc-900 sm:text-[16px]">
                Prefer calling support?
              </p>
              <p className="text-[12px] text-zinc-500 sm:text-[13px]">FAB5 Helpline · 8 AM – 10 PM daily</p>
            </div>
          </div>
          {(!fetched.overview || loadingOverview) && !overview ? (
            <span className="skeleton-shimmer inline-block h-9 w-36 shrink-0 rounded-full" aria-hidden="true" />
          ) : (
            <a
              href={`tel:${helplinePhone}`}
              className="w-full shrink-0 whitespace-nowrap rounded-full border border-[#E5E7EB] bg-[#F7F8FA] px-4 py-2 text-center font-mono text-[13px] font-semibold tabular-nums text-zinc-900 hover:bg-zinc-100 sm:w-auto sm:text-[14px]"
            >
              {helplinePhone}
            </a>
          )}
        </article>
      </section>

      {/* Clean 2-Layer Ticket List (No redundant outer card border — individual ticket cards sit directly on #F7F8FA with exact concentric corners!) */}
      <section className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-4">
          <div>
            <h2 className="font-outfit text-[18px] font-extrabold text-zinc-900 sm:text-[20px]">
              Your Support Tickets
            </h2>
            <p className="mt-0.5 text-[13px] text-zinc-500 sm:text-[14px]">
              {activeList.length} live {activeList.length === 1 ? "request" : "requests"} · {pastList.length} resolved{" "}
              {pastList.length === 1 ? "ticket" : "tickets"}
            </p>
          </div>
          <div
            role="tablist"
            aria-label="Filter tickets"
            className="grid w-full grid-cols-3 rounded-full border border-[#E5E7EB] bg-white p-1 sm:inline-flex sm:w-auto"
          >
            {(
              [
                { id: "all", label: `All (${tickets.length})` },
                { id: "active", label: `Active (${activeList.length})` },
                { id: "past", label: `Past (${pastList.length})` },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                role="tab"
                type="button"
                aria-selected={filter === item.id}
                onClick={() => setFilter(item.id)}
                className={`whitespace-nowrap rounded-full px-2.5 py-1.5 text-center text-[12px] font-semibold transition-colors cursor-pointer sm:px-4 sm:text-[13px] ${
                  filter === item.id
                    ? "bg-[#FFF0F6] text-[#B80056]"
                    : "text-zinc-500 hover:text-zinc-900"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {(!fetched.tickets || loadingTickets) && tickets.length === 0 ? (
          <HelpTicketListSkeleton />
        ) : visibleTickets.length === 0 ? (
          <div className="card-elevation flex flex-col items-center justify-center rounded-[24px] border border-[#E5E7EB] bg-white px-6 py-12 text-center">
            <Sticker name="ticket-resolved" size={50} alt="All clear" />
            <h3 className="mt-3 font-outfit text-[17px] font-extrabold text-zinc-900">
              {filter === "active" ? "No live complaints right now" : "No support tickets yet"}
            </h3>
            <p className="mt-1 max-w-sm text-[14px] text-zinc-500">
              Your WiFi looks healthy. If anything ever slows down, report a problem in under 1 minute.
            </p>
            <Link
              href="/customer/help/new"
              className="btn-fab5-primary mt-5 rounded-full px-6 py-2.5 text-[14px] font-extrabold"
            >
              + Report a Problem
            </Link>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {visibleTickets.map((ticket) => {
              const isResolved = ticket.status === "RESOLVED" || ticket.status === "CLOSED";
              const hasRating = typeof ticket.rating === "number" && ticket.rating > 0;
              const canReopen = canReopenWithin24h(ticket.status, ticket.resolved_at);
              const draft = draftRatings[ticket.id] || { stars: 0, text: "", saving: false };
              const preview = formatTicketPreviewText(ticket.last_text, ticket.assigned_employee_name);

              return (
                <article
                  key={ticket.id}
                  className="card-elevation flex flex-col gap-3.5 rounded-[24px] border border-[#E5E7EB] bg-white p-3.5 transition-colors hover:border-[#F9A8D4] sm:rounded-[28px] sm:p-4"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                    <div className="flex min-w-0 flex-1 items-start gap-3 sm:gap-3.5">
                      <Sticker
                        name={isResolved ? "ticket-resolved" : "slow-wifi"}
                        size={36}
                        alt={isResolved ? "Resolved ticket" : "Active ticket"}
                        className="sm:h-[42px] sm:w-[42px]"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`font-mono text-[12px] font-semibold ${
                              isResolved ? "text-zinc-500" : "text-[#B80056]"
                            }`}
                          >
                            #{ticket.ticket_no}
                          </span>
                          <span
                            className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                              isResolved
                                ? "bg-[#ECFDF5] text-[#065F46]"
                                : "bg-[#FEF3C7] text-[#92400E]"
                            }`}
                          >
                            {ticket.status === "RESOLVED"
                              ? `Resolved · ${formatRelativeDate(ticket.resolved_at || ticket.updated_at)}`
                              : ticket.status === "CLOSED"
                                ? `Closed · ${formatRelativeDate(ticket.resolved_at || ticket.updated_at)}`
                                : ticket.status === "IN_PROGRESS"
                                  ? "In Progress"
                                  : ticket.status.replace(/_/g, " ")}
                          </span>
                          {isResolved && !hasRating && (
                            <span className="whitespace-nowrap rounded-full bg-[#FFF0F6] px-2.5 py-0.5 text-[11px] font-semibold text-[#B80056]">
                              Awaiting your rating
                            </span>
                          )}
                          {!isResolved && (
                            <span className="text-[12px] text-zinc-500">
                              Updated {formatRelativeDate(ticket.updated_at || ticket.created_at)}
                            </span>
                          )}
                        </div>

                        <Link
                          href={`/customer/help/${ticket.id}`}
                          className="mt-1 block font-outfit text-[16px] font-extrabold text-zinc-900 hover:text-[#B80056] sm:text-[17px]"
                        >
                          {ticket.subject || "WiFi Support Request"}
                        </Link>

                        {ticket.rca ? (
                          <p className="mt-0.5 text-[13px] text-zinc-500 sm:text-[14px]">
                            <span className="font-semibold text-zinc-900">Resolution:</span> {ticket.rca}
                          </p>
                        ) : preview ? (
                          <p className="mt-0.5 text-[13px] text-zinc-500 sm:text-[14px]">
                            {preview.senderLabel ? (
                              <>
                                <span className="font-semibold text-zinc-900">
                                  {preview.senderLabel}
                                </span>
                                : {preview.quoted ? <>&ldquo;{preview.text}&rdquo;</> : preview.text}
                              </>
                            ) : (
                              preview.text
                            )}
                          </p>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex flex-wrap shrink-0 items-center gap-2">
                      {isResolved && canReopen && (
                        <Link
                          href={`/customer/help/${ticket.id}`}
                          className="whitespace-nowrap rounded-full border border-[#D4D4D8] bg-white px-3.5 py-2 text-[12px] font-semibold text-[#3B4254] hover:bg-zinc-50"
                        >
                          Reopen (24h)
                        </Link>
                      )}
                      <Link
                        href={`/customer/help/${ticket.id}`}
                        className={`w-full whitespace-nowrap rounded-full px-4 py-2 text-center text-[13px] font-semibold sm:w-auto ${
                          isResolved
                            ? "border border-[#D4D4D8] bg-white text-[#3B4254] hover:bg-zinc-50"
                            : "btn-fab5-slate"
                        }`}
                      >
                        {isResolved ? "View Chat →" : "Open Chat →"}
                      </Link>
                    </div>
                  </div>

                  {/* Inline Outside Rate & Write Review Strip (Exact Concentric Corners: outer 24px - 14px pad = 10px inner on mobile; 28px - 16px = 12px on desktop!) */}
                  {isResolved && !hasRating && (
                    <div className="flex flex-col gap-3 rounded-[10px] border border-[#E5E7EB] bg-[#F7F8FA] p-2.5 sm:rounded-[12px] sm:p-3 lg:flex-row lg:items-center lg:justify-between">
                      <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
                        <span className="text-[13px] font-semibold text-zinc-900">
                          How was our support?
                        </span>
                        <StarRating
                          value={draft.stars}
                          onChange={(stars) => setDraft(ticket.id, { stars })}
                          size={24}
                        />
                        {draft.stars > 0 && (
                          <span className="text-[12px] font-semibold text-zinc-500">
                            {getRatingLabel(draft.stars)}
                          </span>
                        )}
                      </div>
                      <div className="flex w-full min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center lg:max-w-md">
                        <input
                          type="text"
                          value={draft.text}
                          onChange={(e) => setDraft(ticket.id, { text: e.target.value })}
                          placeholder="Write a short review (optional)..."
                          className="w-full min-w-0 flex-1 rounded-[8px] border border-[#E5E7EB] bg-white px-3.5 py-2 text-[13px] text-zinc-900 placeholder:text-zinc-400 focus:border-[#E1006A] focus:outline-none sm:px-4"
                        />
                        <button
                          type="button"
                          disabled={draft.stars < 1 || draft.saving}
                          onClick={() => handleInlineReviewSubmit(ticket.id)}
                          className="btn-fab5-primary w-full shrink-0 whitespace-nowrap rounded-[8px] px-4 py-2 text-[13px] font-extrabold disabled:opacity-50 cursor-pointer sm:w-auto sm:rounded-full"
                        >
                          {draft.saving ? "Saving..." : "Submit Review"}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Already Rated Footer Row (Golden Stars + Quote + Edit Review) */}
                  {isResolved && hasRating && (
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E5E7EB] pt-2.5">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <StarRating value={ticket.rating!} readOnly size={19} />
                        <span className="text-[12px] font-extrabold text-zinc-900">{ticket.rating} / 5</span>
                        {ticket.rating_feedback && (
                          <span className="text-[13px] italic text-zinc-500">
                            &ldquo;{ticket.rating_feedback}&rdquo;
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setEditRatingTarget(ticket)}
                        className="whitespace-nowrap text-[12px] font-semibold text-[#B80056] hover:underline cursor-pointer"
                      >
                        Edit Review
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {editRatingTarget && (
        <RateTicketModal
          isOpen={Boolean(editRatingTarget)}
          ticketNo={editRatingTarget.ticket_no}
          subject={editRatingTarget.subject || "WiFi Support"}
          initialRating={editRatingTarget.rating || 0}
          initialFeedback={editRatingTarget.rating_feedback || ""}
          onClose={() => setEditRatingTarget(null)}
          onSubmit={(rating, feedback) => submitTicketRating(editRatingTarget.id, rating, feedback)}
        />
      )}
    </div>
  );
}
