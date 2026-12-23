"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { useAuthStore } from "@/store/useAuthStore";
import { formatDistanceToNow } from "date-fns";
import Marquee from "react-fast-marquee";
import { formatINR } from "@/lib/formatINR";

import MetricHighlightCards from "@/components/MetricHighlightCards";
import { Monitor, DownloadCloud } from "lucide-react";

interface Ticket {
  id: number;
  ticket_no: string;
  subject: string;
  status: string;
  created_at: string;
}

export default function Home() {
  const { user } = useAuthStore();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [outstandingBalance, setOutstandingBalance] = useState<number>(0);
  

  useEffect(() => {
    const fetchActiveTickets = async () => {
      try {
        const response = await api.get("/tickets?limit=20");
        // Show only active ones (not RESOLVED or CLOSED)
        const ticketsArray = response.data.tickets || [];
        const active = ticketsArray.filter((t: any) => !["RESOLVED", "CLOSED"].includes(t.status));
        setTickets(active.slice(0, 3)); // Show top 3
      } catch (err) {
        console.error("Failed to fetch active tickets:", err);
      } finally {
        setLoading(false);
      }
    };

    const fetchOutstandingBalance = async () => {
      if (user?.role === "END_USER") return;
      try {
        const response = await api.get(`/users/outstanding-balance`);
        const outstandingBalance = response.data.outstandingBalance ?? null;
        setOutstandingBalance(outstandingBalance);
      } catch (err) {
        console.error("Failed to fetch outstanding balance:", err);
      }
    };

    fetchOutstandingBalance();
    fetchActiveTickets();
  }, [user?.role]);

  return (
    <div className="mx-auto flex max-w-[1400px] flex-col gap-6 sm:gap-10 px-3 pt-4 pb-10 sm:px-6 md:px-12 md:py-14">
      
      {/* Status Card */}
      <section className="relative overflow-hidden rounded-2xl border border-slate-100/50 bg-white px-4 py-4 pr-14 sm:px-8 sm:py-8 md:pr-8 shadow-[0_20px_40px_-10px_rgba(0,0,0,0.05)] backdrop-blur-sm">
        <div className="absolute -right-10 -top-20 h-64 w-90 rounded-full bg-[#F5821F]/10 blur-3xl transition-colors duration-700" />

        <div className="relative z-10 flex flex-col gap-2">
          <div className="flex items-start sm:items-center gap-3 sm:gap-4">
            <h2
              className="text-xl sm:text-3xl font-bold leading-snug tracking-tight text-slate-900"
              style={{ fontFamily: "'Outfit', sans-serif" }}
            >
              Samadhan - Delivering Reliable Support Service
            </h2>
            <div className="relative mt-1.5 sm:mt-0 flex h-4 w-4 shrink-0 items-center justify-center">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-40" />
              <span className="relative inline-flex h-3 w-3 rounded-full bg-primary shadow-[0_0_10px_rgba(245,130,31,0.8)]" />
            </div>
          </div>
          
        </div>
      </section>

      



      {/* KPI Performance Highlights */}
      <section className="flex flex-col gap-3">
        {/* <div className="flex items-center justify-between">
          <h3
            className="text-xl font-bold tracking-tight text-slate-900 font-outfit"
          >
            Network & Support Quality Highlights
          </h3>
          <span className="text-xs font-semibold text-primary bg-[#F5821F]/10 border border-primary/20 px-3 py-1 rounded-full">
            Live SLA Performance
          </span>
        </div> */}
        <MetricHighlightCards />
      </section>


      { outstandingBalance > 0 && (
        <section className="mt-2 bg-amber-100 text-amber-700 py-3 rounded-md">
          <Marquee
            speed={50}
            gradient={true}
            gradientColor="#FEF3C6"
            pauseOnHover
            pauseOnClick
          >
            <span className="text-lg font-medium">
              An outstanding amount of &nbsp;{formatINR(outstandingBalance)}&nbsp; is pending against your account.
            </span>
          </Marquee>
        </section>
      )}

      {/* Quick Actions */}
      {/*<section className="flex flex-wrap items-center gap-4">
        <Link
          href="/enterprise/raise-new-ticket"
          className="flex h-12 min-w-[140px] items-center justify-center rounded-full  bg-brand-gradient px-8 text-sm font-semibold tracking-wide text-white shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:shadow-sm"
          style={{ fontFamily: "'Outfit', sans-serif" }}
        >
          Report Issue
        </Link>
        <button
          className="flex h-12 min-w-[140px] items-center justify-center rounded-full border border-slate-200 bg-white px-8 text-sm font-semibold tracking-wide text-slate-900 shadow-sm transition-all duration-300 hover:border-slate-300 hover:bg-slate-50"
          style={{ fontFamily: "'Outfit', sans-serif" }}
        >
          Pay Bill
        </button>
      </section>*/}


      

      {/* Active Tickets */}
      <section className="mt-4 flex flex-col gap-5">
        <div className="flex items-center justify-between">
          <h3
            className="text-xl font-bold tracking-tight text-slate-900"
            style={{ fontFamily: "'Outfit', sans-serif" }}
          >
            Active Tickets
          </h3>
          <Link href="/enterprise/tickets" className="text-sm font-semibold text-[#2513ec] transition-colors hover:text-indigo-800">
            View History
          </Link>
        </div>

        <div className="flex flex-col gap-4">
          {loading ? (
            <div className="flex flex-col gap-4 animate-pulse">
              {[1, 2, 3].map((i) => (
                <div key={i} className="flex items-center gap-4 rounded-[1rem] border border-slate-100 bg-white p-5 shadow-sm">
                  <div className="flex h-14 w-14 shrink-0 rounded-xl bg-slate-100"></div>
                  <div className="flex flex-col justify-center gap-2 flex-1">
                    <div className="h-5 w-48 rounded bg-slate-200"></div>
                    <div className="h-3 w-32 rounded bg-slate-100"></div>
                  </div>
                  <div className="h-8 w-24 rounded-full bg-slate-100"></div>
                </div>
              ))}
            </div>
          ) : tickets.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-slate-500 bg-white">
              No active tickets. Everything looks good!
            </div>
          ) : (
            tickets.map((ticket) => (
              <Link
                key={ticket.id}
                href={`/enterprise/tickets/${ticket.id}`}
                className="group flex flex-col sm:flex-row cursor-pointer sm:items-center justify-between gap-3 sm:gap-4 rounded-[1rem] border border-slate-100 bg-white p-4 sm:p-5 shadow-sm transition-all duration-200 active:scale-[0.99] sm:hover:-translate-y-1 sm:hover:shadow-[0_20px_40px_-10px_rgba(0,0,0,0.05)]"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3.5 sm:gap-5">
                  <div className="flex h-11 w-11 sm:h-14 sm:w-14 shrink-0 items-center justify-center rounded-xl border border-slate-100 bg-slate-50 text-slate-500 transition-colors group-hover:bg-[#F5821F]/10 group-hover:text-primary">
                    <span className="material-symbols-outlined text-[20px] sm:text-[24px]">
                      confirmation_number
                    </span>
                  </div>

                  <div className="flex min-w-0 flex-1 flex-col justify-center gap-1">
                    <p
                      className="truncate text-base sm:text-lg font-semibold leading-snug text-slate-900"
                      style={{ fontFamily: "'Outfit', sans-serif" }}
                    >
                      {ticket.subject}
                    </p>
                    <p className="truncate text-xs sm:text-sm font-medium leading-snug text-slate-500">
                      #{ticket.ticket_no} • Opened {formatDistanceToNow(new Date(ticket.created_at), { addSuffix: true })}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center justify-between sm:justify-end gap-3 pl-14 sm:pl-0">
                  <div
                    className="inline-flex h-7 sm:h-8 items-center justify-center whitespace-nowrap rounded-full px-3 sm:px-4 text-[11px] sm:text-xs font-bold uppercase tracking-wider bg-amber-100 text-amber-700"
                  >
                    {ticket.status.replace(/_/g, " ")}
                  </div>
                  <span className="material-symbols-outlined text-slate-300 transition-colors group-hover:text-[#2513ec]">
                    chevron_right
                  </span>
                </div>
              </Link>
            ))
          )}
        </div>
      </section>

      {/* Support Guidelines Link */}
      <section className="mt-2 sm:mt-4 border-t border-slate-100 pt-6 sm:pt-8">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 rounded-2xl bg-gradient-to-r from-slate-50 to-[#F5821F]/5 p-4 sm:p-6 border border-slate-200/70">
          <div className="flex min-w-0 items-start sm:items-center gap-3.5 sm:gap-4">
            <div className="flex h-11 w-11 sm:h-12 sm:w-12 shrink-0 items-center justify-center rounded-full bg-white shadow-sm text-primary">
              <span className="material-symbols-outlined">policy</span>
            </div>
            <div className="min-w-0">
              <h4 className="text-base sm:text-lg font-bold text-slate-900 font-outfit">Support & Escalation Guidelines</h4>
              <p className="text-xs sm:text-sm font-medium text-slate-500">Learn about our SLA commitments and resolution times.</p>
            </div>
          </div>
          <Link 
            href="/enterprise/support-guidelines"
            className="flex w-full sm:w-auto shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-white border border-slate-200 px-5 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition-all active:scale-[0.98] hover:bg-[#F5821F]/5 hover:text-primary hover:border-primary/30"
          >
            View Guidelines
            <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
          </Link>
        </div>
      </section>

      {/* Download Remotix Section */}
      <section className="mt-1 sm:mt-2 border-t border-slate-100 pt-2">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between rounded-2xl bg-gradient-to-r from-slate-50 to-[#F5821F]/5 p-4 sm:p-6 border border-slate-200/70 gap-4">
          <div className="flex min-w-0 items-start sm:items-center gap-3.5 sm:gap-4">
            <div className="flex h-11 w-11 sm:h-12 sm:w-12 shrink-0 items-center justify-center rounded-full bg-white shadow-sm text-primary">
              <Monitor size={22} />
            </div>
            <div className="min-w-0">
              <h4 className="text-base sm:text-lg font-bold text-slate-900 font-outfit">Download Samadhan Desk</h4>
              <p className="text-xs sm:text-sm font-medium text-slate-500">Install our remote access tool so agents can quickly troubleshoot your system.</p>
            </div>
          </div>
          <Link 
            href="/download"
            className="flex w-full sm:w-auto shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-white border border-slate-200 px-5 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition-all active:scale-[0.98] hover:bg-[#F5821F]/5 hover:text-primary hover:border-primary/30"
          >
            <DownloadCloud size={18} />
            Download Now
          </Link>
        </div>
      </section>
    </div>
  );
}
