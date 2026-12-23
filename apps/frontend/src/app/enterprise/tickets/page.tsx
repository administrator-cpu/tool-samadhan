"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { formatDistanceToNow } from "date-fns";
import StandardPagination from "@/components/StandardPagination";
import TableSkeleton from "@/components/TableSkeleton";
import { useMemo, useRef } from "react";

interface Ticket {
  id: number;
  ticket_no: string;
  subject: string;
  status: string;
  circuit_description?: string;
  created_at: string;
  updated_at: string;
}

const getStatusClassName = (status: string) => {
  switch (status) {
    case "OPEN":
      return "bg-[#F5821F]/10 text-primary";
    case "IN_PROGRESS":
      return "bg-indigo-50 text-[#2a14b4]";
    case "ESCALATED":
      return "bg-red-50 text-red-600";
    case "RESOLVED":
      return "bg-slate-100 text-slate-600";
    case "CLOSED":
      return "bg-slate-100 text-slate-400";
    default:
      return "bg-slate-100 text-slate-700";
  }
};

export default function TicketsPage() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const queryParams = useMemo(() => ({}), []);

  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  const fetchTickets = async (page: number) => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      params.append("page", page.toString());
      params.append("limit", "10");

      const response = await api.get(`/tickets?${params.toString()}`);
      setTickets(response.data.tickets || []);
      
      setTotalPages(response.data.pagination.totalPages || 1);
      setTotalCount(response.data.pagination.totalCount || 0);
    } catch (err: any) {
      console.error("Failed to fetch tickets:", err);
      setError("Failed to load tickets. Please try again later.");
    } finally {
      setLoading(false);
    }
  };

  const prevParamsRef = useRef(JSON.stringify(queryParams));

  useEffect(() => {
    const currentParamsStr = JSON.stringify(queryParams);
    if (prevParamsRef.current !== currentParamsStr) {
      setCurrentPage(1);
      prevParamsRef.current = currentParamsStr;
      if (currentPage === 1) {
        fetchTickets(1);
      }
      return;
    }
    fetchTickets(currentPage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPage, queryParams]);

  const activeTicketsCount = tickets.filter(t => !["RESOLVED", "CLOSED"].includes(t.status)).length;
  const closedTicketsCount = tickets.filter(t => ["RESOLVED", "CLOSED"].includes(t.status)).length;

  return (
    <div className="min-h-full overflow-x-hidden bg-[#F8FAFC] text-slate-900">
      <main className="mx-auto w-full max-w-[1400px] p-3 pt-4 pb-10 sm:p-6 md:p-10">
        {/* Page Header */}
        <div className="mb-5 sm:mb-10 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="pr-14 md:pr-0">
            <h1 className="text-2xl sm:text-[32px] font-bold tracking-tight text-slate-900">
              My Tickets
            </h1>
            <p className="text-sm sm:text-base text-slate-500">
              Track and manage your support requests
            </p>
          </div>

          <Link
            href="/enterprise/raise-new-ticket"
            className="bg-brand-gradient inline-flex w-full sm:w-auto min-h-[44px] items-center justify-center gap-2 rounded-xl sm:rounded-lg px-4 py-3 font-bold text-white shadow-lg transition-all hover:opacity-90 active:scale-[0.98]"
          >
            <span className="material-symbols-outlined">add_circle</span>
            Raise New Ticket
          </Link>
        </div>

        {/* Summary Cards */}
        <section className="mb-5 sm:mb-10 grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-4">
          <div className="flex flex-row gap-3 sm:gap-4 items-center rounded-2xl p-3.5 sm:p-6 bg-white border border-slate-100 shadow-sm shadow-indigo-500/5">
            <span className="material-symbols-outlined shrink-0 text-3xl sm:text-4xl text-[#2a14b4]">
              pending_actions
            </span>
            <div className="min-w-0">
              <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-wide text-slate-500 truncate">
                Active Tickets
              </p>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tabular-nums">
                {activeTicketsCount}
              </h2>
            </div>
          </div>

          <div className="flex flex-row gap-3 sm:gap-4 items-center rounded-2xl p-3.5 sm:p-6 bg-white border border-slate-100 shadow-sm shadow-indigo-500/5">
            <span className="material-symbols-outlined shrink-0 text-3xl sm:text-4xl text-primary">
              task_alt
            </span>
            <div className="min-w-0">
              <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-wide text-slate-500 truncate">
                Closed Tickets
              </p>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tabular-nums">
                {closedTicketsCount}
              </h2>
            </div>
          </div>
        </section>

        {/* Tickets Table / Mobile Cards */}
        <section className="overflow-hidden rounded-xl border border-slate-100 bg-white shadow-xl shadow-slate-200/50">
          {loading ? (
            <div className="overflow-x-auto">
              <TableSkeleton columns={6} rows={5} />
            </div>
          ) : error ? (
            <div className="p-8 sm:p-10 text-center text-red-500">{error}</div>
          ) : tickets.length === 0 ? (
            <div className="p-12 sm:p-20 text-center text-slate-500">
              <span className="material-symbols-outlined text-5xl sm:text-6xl mb-4">confirmation_number</span>
              <p className="text-sm sm:text-base">No tickets found. Raise a new one if you need help!</p>
            </div>
          ) : (
            <>
              {/* Mobile Ticket Cards */}
              <div className="divide-y divide-slate-100 md:hidden">
                {tickets.map((ticket) => (
                  <Link
                    key={ticket.id}
                    href={`/enterprise/tickets/${ticket.id}`}
                    className="flex items-center justify-between gap-3 p-4 transition-colors active:bg-slate-50 active:scale-[0.99]"
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-primary tabular-nums">
                          #{ticket.ticket_no}
                        </span>
                        <span
                          className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-bold ${getStatusClassName(ticket.status)}`}
                        >
                          {ticket.status.replace(/_/g, " ")}
                        </span>
                      </div>
                      <p className="text-sm font-bold text-slate-900 leading-snug line-clamp-2">
                        {ticket.subject}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                        <span className="truncate font-medium">
                          {ticket.circuit_description || "N/A"}
                        </span>
                        <span>•</span>
                        <span className="whitespace-nowrap">
                          {formatDistanceToNow(new Date(ticket.updated_at), { addSuffix: true })}
                        </span>
                      </div>
                    </div>
                    <span className="material-symbols-outlined shrink-0 text-[20px] text-slate-300">
                      chevron_right
                    </span>
                  </Link>
                ))}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50/50">
                      <th className="px-6 py-4 text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Ticket ID
                      </th>
                      <th className="px-6 py-4 text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Circuit / BTS Id
                      </th>
                      <th className="px-6 py-4 text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Issue Category
                      </th>
                      <th className="px-6 py-4 text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Status
                      </th>
                      <th className="px-6 py-4 text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Last Updated
                      </th>
                      <th className="px-6 py-4 text-right text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Action
                      </th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-slate-100">
                    {tickets.map((ticket) => (
                      <tr key={ticket.id} className="transition-colors hover:bg-slate-50/80">
                        <td className="px-6 py-4 text-sm font-bold text-primary">
                          {ticket.ticket_no}
                        </td>
                        <td className="px-6 py-4 text-sm font-medium text-slate-600">
                          {ticket.circuit_description || "N/A"}
                        </td>
                        <td className="px-6 py-4 text-sm font-medium text-slate-600">
                          {ticket.subject}
                        </td>
                        <td className="px-6 py-6">
                          <span
                            className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-bold ${getStatusClassName(ticket.status)}`}
                          >
                            {ticket.status.replace(/_/g, " ")}
                          </span>
                        </td>
                        <td className="px-6 py-6 text-sm text-slate-500">
                          {formatDistanceToNow(new Date(ticket.updated_at), { addSuffix: true })}
                        </td>
                        <td className="px-6 py-6 text-right">
                          <Link
                            href={`/enterprise/tickets/${ticket.id}`}
                            aria-label={`View ticket ${ticket.ticket_no}`}
                            className="
    group inline-flex items-center gap-1.5 rounded-lg
    border border-slate-200 bg-white px-3 py-1.5
    text-sm font-medium text-slate-600
    shadow-sm transition-all duration-200
    hover:-translate-y-0.5 hover:border-primary hover:bg-[#F5821F]/5 hover:text-primary hover:shadow
    focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2
    active:translate-y-0
  "
                          >
                            <span>View</span>

                            <span
                              className="
      material-symbols-outlined text-[18px] leading-none
      transition-transform duration-200
      group-hover:translate-x-0.5
    "
                            >
                              chevron_right
                            </span>
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          <StandardPagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalCount={totalCount}
            pageSize={10}
            itemName="tickets"
            onPageChange={setCurrentPage}
            loading={loading}
          />
        </section>
      </main>
    </div>
  );
}