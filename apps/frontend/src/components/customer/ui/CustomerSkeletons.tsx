"use client";

import { BILLING_CONFIG, RESELLER_ADS_CONFIG } from "../data/config";

function Sk({ className = "" }: { className?: string }) {
  return <div className={`skeleton-shimmer rounded-lg ${className}`} aria-hidden="true" />;
}

export function HomePageSkeleton() {
  return (
    <div className="flex flex-col gap-6" role="status" aria-label="Loading home overview">
      {/* Welcome bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Sk className="h-8 w-64 rounded-xl" />
      </div>

      {/* Hero Current Plan Card (+ bottom support footer row) */}
      <div className="card-elevation flex flex-col gap-5 rounded-[20px] border border-[#E5E7EB] bg-white p-4 sm:gap-6 sm:rounded-[24px] sm:p-6 lg:p-7">
        <div className="flex flex-col gap-5 sm:gap-6 lg:flex-row lg:items-center lg:justify-between lg:gap-8">
          <div className={`flex flex-col gap-5 ${BILLING_CONFIG.enabled ? "lg:w-[60%]" : "w-full"}`}>
            <div className="flex items-center gap-3.5">
              <Sk className="h-11 w-11 shrink-0 rounded-2xl" />
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <Sk className="h-6 w-36 rounded-lg" />
                  <Sk className="h-5 w-16 rounded-full" />
                </div>
                <Sk className="h-4 w-48 rounded-md" />
              </div>
            </div>
            <div className="space-y-2.5">
              <div className="flex items-baseline justify-between gap-3">
                <Sk className="h-11 w-44 rounded-xl" />
                <Sk className="h-4 w-32 rounded-md" />
              </div>
              <Sk className="h-3 w-full rounded-full" />
            </div>
          </div>

          {BILLING_CONFIG.enabled && (
            <div className="flex flex-col gap-5 border-t border-[#E5E7EB] pt-5 lg:w-[40%] lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Sk className="h-3.5 w-20 rounded" />
                  <Sk className="h-6 w-20 rounded-md" />
                  <Sk className="h-3.5 w-24 rounded" />
                </div>
                <div className="space-y-1.5">
                  <Sk className="h-3.5 w-24 rounded" />
                  <Sk className="h-6 w-20 rounded-md" />
                  <Sk className="h-3.5 w-16 rounded" />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Sk className="h-11 w-40 rounded-full" />
                <Sk className="h-11 w-32 rounded-full" />
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E5E7EB] pt-4">
          <Sk className="h-4 w-56 rounded-md" />
          <Sk className="h-9 w-36 rounded-full" />
        </div>
      </div>

      {/* Featured Offer Banner Skeleton (matches 16:9 mobile/tablet and 10:3 desktop ratio) */}
      {RESELLER_ADS_CONFIG.enabled && (
        <div className="overflow-hidden rounded-[20px] border border-[#E5E7EB] bg-white sm:rounded-[24px]">
          <Sk className="aspect-[16/9] w-full rounded-none lg:aspect-[10/3]" />
        </div>
      )}

      {/* Latest Bill Skeleton (only when billing enabled) */}
      {BILLING_CONFIG.enabled && (
        <div className="card-elevation flex flex-col justify-between gap-4 rounded-[20px] border border-[#E5E7EB] bg-white p-4 sm:gap-5 sm:rounded-[24px] sm:p-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Sk className="h-9 w-9 rounded-xl sm:h-10 sm:w-10" />
              <Sk className="h-6 w-28 rounded-lg" />
            </div>
            <Sk className="h-4 w-16 rounded-md" />
          </div>
          <div className="space-y-2">
            <Sk className="h-8 w-36 rounded-lg" />
            <Sk className="h-4 w-48 max-w-full rounded-md" />
          </div>
          <div className="flex items-center gap-3">
            <Sk className="h-10 w-36 rounded-full" />
          </div>
        </div>
      )}
    </div>
  );
}

export function WifiPageSkeleton() {
  return (
    <div className="flex flex-col gap-6" role="status" aria-label="Loading WiFi details">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-2">
          <Sk className="h-8 w-36 rounded-xl" />
          <Sk className="h-4 w-80 max-w-full rounded-md" />
        </div>
        <Sk className="h-9 w-36 rounded-full" />
      </div>

      {/* Row 1: Full-Width Live Connection Health */}
      <div className="card-elevation flex flex-col gap-5 rounded-[20px] border border-[#E5E7EB] bg-white p-4 sm:rounded-[24px] sm:p-6 lg:p-7">
        <div className="flex items-center gap-4">
          <Sk className="h-12 w-12 shrink-0 rounded-2xl" />
          <div className="space-y-2">
            <Sk className="h-6 w-56 rounded-lg" />
            <Sk className="h-5 w-44 rounded-full" />
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 border-t border-[#E5E7EB] pt-4 sm:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="space-y-2">
              <Sk className="h-3.5 w-24 rounded" />
              <Sk className="h-5 w-36 rounded-md" />
            </div>
          ))}
        </div>
      </div>

      {/* Row 2: Technical Setup Details */}
      <div className="card-elevation flex flex-col gap-5 rounded-[20px] border border-[#E5E7EB] bg-white p-4 sm:rounded-[24px] sm:p-6 lg:p-7">
        <Sk className="h-6 w-52 rounded-lg" />
        <div className="grid grid-cols-1 gap-x-10 gap-y-4 lg:grid-cols-2">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="flex items-center justify-between gap-4 border-b border-[#E5E7EB] py-3 last:border-b-0">
              <div className="space-y-1.5">
                <Sk className="h-4 w-36 rounded" />
                <Sk className="h-3 w-44 rounded" />
              </div>
              <Sk className="h-8 w-32 rounded-lg" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function BillsRechargeCardSkeleton() {
  return (
    <div className="flex flex-1 flex-col justify-between gap-5" role="status" aria-label="Loading next recharge">
      <div className="flex flex-col gap-5">
        <div className="flex items-center gap-3.5">
          <Sk className="h-11 w-11 shrink-0 rounded-2xl" />
          <Sk className="h-6 w-36 rounded-lg" />
        </div>
        <div className="space-y-2.5">
          <div className="flex items-center gap-2.5">
            <Sk className="h-11 w-32 rounded-xl" />
            <Sk className="h-5 w-16 rounded-full" />
          </div>
          <Sk className="h-4 w-full rounded-md" />
          <Sk className="h-4 w-3/4 rounded-md" />
        </div>
      </div>
      <div className="space-y-2.5 pt-1">
        <Sk className="h-12 w-full rounded-full" />
        <Sk className="mx-auto h-3.5 w-48 rounded" />
      </div>
    </div>
  );
}

export function BillsPlanListSkeleton() {
  return (
    <div className="flex flex-col gap-3" role="status" aria-label="Loading plans">
      {[1, 2, 3].map((n) => (
        <div
          key={n}
          className="flex items-center justify-between gap-4 rounded-xl border border-[#E5E7EB] bg-white p-4"
        >
          <div className="space-y-2 flex-1">
            <Sk className="h-5 w-52 max-w-full rounded-md" />
            <Sk className="h-4 w-32 rounded" />
          </div>
          <Sk className="h-9 w-24 shrink-0 rounded-full" />
        </div>
      ))}
    </div>
  );
}

export function BillsHistoryTableSkeleton() {
  return (
    <div className="flex flex-col divide-y divide-[#E5E7EB]" role="status" aria-label="Loading billing history">
      {[1, 2, 3].map((n) => (
        <div key={n} className="flex flex-wrap items-center justify-between gap-4 py-4">
          <div className="space-y-1.5">
            <Sk className="h-4 w-48 rounded" />
            <Sk className="h-3.5 w-28 rounded" />
          </div>
          <div className="flex items-center gap-3">
            <Sk className="h-5 w-16 rounded-md" />
            <Sk className="h-6 w-16 rounded-full" />
            <Sk className="h-8 w-28 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function UsageChartBarsSkeleton() {
  const heights = ["h-20", "h-32", "h-24", "h-36", "h-28", "h-16", "h-24"];
  return (
    <div className="grid h-48 grid-cols-7 items-end gap-3 pt-4" role="status" aria-label="Loading usage chart">
      {heights.map((h, i) => (
        <div key={i} className="flex h-full flex-col items-center justify-end gap-2">
          <div className="flex w-full flex-1 items-end justify-center">
            <Sk className={`w-full max-w-10 rounded-t-lg rounded-b-none ${h}`} />
          </div>
          <Sk className="h-3.5 w-8 rounded" />
        </div>
      ))}
    </div>
  );
}

export function UsagePageSkeleton() {
  return (
    <div className="flex flex-col gap-6" role="status" aria-label="Loading data usage">
      <div className="space-y-2">
        <Sk className="h-8 w-64 max-w-full rounded-xl" />
        <Sk className="h-4 w-96 max-w-full rounded-md" />
      </div>

      {/* Row 1: Live Network Traffic Hero Skeleton */}
      <div className="card-elevation rounded-[20px] border border-[#E5E7EB] bg-white p-4 sm:rounded-[24px] sm:p-6 lg:p-7">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3 sm:gap-4">
            <Sk className="h-10 w-10 shrink-0 rounded-2xl sm:h-11 sm:w-11" />
            <div className="space-y-2">
              <Sk className="h-6 w-48 rounded-lg" />
              <Sk className="h-4 w-64 max-w-full rounded" />
            </div>
          </div>
          <Sk className="h-10 w-52 rounded-full" />
        </div>

        <div className="mt-5 grid grid-cols-1 gap-6 border-t border-[#E5E7EB] pt-6 lg:grid-cols-12 lg:gap-0">
          <div className="space-y-4 lg:col-span-8 lg:border-r lg:border-[#E5E7EB] lg:pr-6">
            <div className="flex items-center justify-between gap-2">
              <Sk className="h-4 w-52 rounded" />
              <Sk className="h-4 w-44 rounded" />
            </div>
            <Sk className="h-[185px] w-full rounded-xl sm:h-[220px]" />
          </div>
          <div className="flex flex-col justify-between divide-y divide-[#E5E7EB] lg:col-span-4 lg:pl-6">
            <div className="space-y-3 pb-4">
              <Sk className="h-4 w-28 rounded" />
              <Sk className="h-9 w-36 rounded-xl" />
              <Sk className="h-2 w-full rounded-full" />
              <div className="flex justify-between">
                <Sk className="h-3.5 w-24 rounded" />
                <Sk className="h-3.5 w-24 rounded" />
              </div>
            </div>
            <div className="space-y-3 py-4">
              <Sk className="h-4 w-24 rounded" />
              <Sk className="h-9 w-32 rounded-xl" />
              <Sk className="h-2 w-full rounded-full" />
              <div className="flex justify-between">
                <Sk className="h-3.5 w-24 rounded" />
                <Sk className="h-3.5 w-24 rounded" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4 pt-4">
              <div className="space-y-1.5">
                <Sk className="h-3.5 w-20 rounded" />
                <Sk className="h-5 w-14 rounded" />
              </div>
              <div className="space-y-1.5">
                <Sk className="h-3.5 w-20 rounded" />
                <Sk className="h-5 w-12 rounded" />
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="card-elevation flex flex-col justify-between gap-5 rounded-[24px] border border-[#E5E7EB] bg-white p-6 sm:p-7 lg:col-span-7">
          <div className="flex items-start gap-4">
            <Sk className="h-11 w-11 shrink-0 rounded-2xl" />
            <div className="space-y-2">
              <Sk className="h-6 w-48 rounded-lg" />
              <Sk className="h-9 w-40 rounded-xl" />
            </div>
          </div>
          <UsageChartBarsSkeleton />
        </div>

        <div className="card-elevation flex flex-col justify-between gap-5 rounded-[24px] border border-[#E5E7EB] bg-white p-6 sm:p-7 lg:col-span-5">
          <div className="space-y-2">
            <Sk className="h-6 w-56 rounded-lg" />
            <Sk className="h-9 w-32 rounded-xl" />
            <Sk className="h-4 w-48 rounded" />
          </div>
          <Sk className="h-24 w-full rounded-xl" />
          <div className="grid grid-cols-2 gap-4">
            <div className="rounded-xl border border-[#E5E7EB] bg-[#F7F8FA] p-4 space-y-2">
              <Sk className="h-3.5 w-20 rounded" />
              <Sk className="h-7 w-24 rounded-md" />
            </div>
            <div className="rounded-xl border border-[#E5E7EB] bg-[#F7F8FA] p-4 space-y-2">
              <Sk className="h-3.5 w-20 rounded" />
              <Sk className="h-7 w-24 rounded-md" />
            </div>
          </div>
        </div>
      </div>

      <div className="card-elevation flex flex-col gap-4 rounded-[24px] border border-[#E5E7EB] bg-white p-6 sm:p-7">
        <div className="space-y-2">
          <Sk className="h-6 w-44 rounded-lg" />
          <Sk className="h-4 w-72 max-w-full rounded" />
        </div>
        <div className="divide-y divide-[#E5E7EB]">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="flex items-center justify-between gap-4 py-4">
              <Sk className="h-5 w-40 rounded-md" />
              <div className="flex items-center gap-4">
                <Sk className="h-4 w-16 rounded" />
                <Sk className="h-4 w-14 rounded" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function HelpTicketListSkeleton() {
  return (
    <div className="flex flex-col gap-4" role="status" aria-label="Loading support tickets">
      {[1, 2].map((n) => (
        <div
          key={n}
          className="flex flex-col gap-4 rounded-[20px] border border-[#E5E7EB] bg-white p-5"
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex flex-1 items-start gap-3.5">
              <Sk className="h-11 w-11 shrink-0 rounded-2xl" />
              <div className="flex-1 space-y-2">
                <div className="flex items-center gap-2">
                  <Sk className="h-4 w-20 rounded" />
                  <Sk className="h-5 w-24 rounded-full" />
                </div>
                <Sk className="h-5 w-52 max-w-full rounded-md" />
                <Sk className="h-4 w-72 max-w-full rounded" />
              </div>
            </div>
            <Sk className="h-9 w-28 shrink-0 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function KycDocumentsSkeleton() {
  return (
    <div className="flex flex-col gap-2" role="status" aria-label="Loading KYC documents">
      {[1, 2, 3].map((n) => (
        <div key={n} className="flex items-center justify-between gap-4 py-2">
          <div className="flex items-center gap-3">
            <Sk className="h-9 w-9 shrink-0 rounded-xl" />
            <div className="space-y-1.5">
              <Sk className="h-4 w-36 rounded" />
              <Sk className="h-3 w-28 rounded" />
            </div>
          </div>
          <Sk className="h-8 w-16 shrink-0 rounded-full" />
        </div>
      ))}
    </div>
  );
}

export function AccountPageSkeleton() {
  return (
    <div className="flex flex-col gap-4 sm:gap-5" role="status" aria-label="Loading account and KYC">
      <div className="space-y-2">
        <Sk className="h-8 w-48 rounded-xl" />
        <Sk className="h-4 w-80 max-w-full rounded-md" />
      </div>

      {/* 2-Tab Navigation Shimmer */}
      <div className="flex items-center gap-5 border-b border-[#E5E7EB] pb-3 sm:gap-7">
        <Sk className="h-4 w-32 rounded" />
        <Sk className="h-4 w-32 rounded" />
      </div>

      {/* Single Full-Width Tab Sheet Shimmer */}
      <div className="card-elevation overflow-hidden rounded-[20px] border border-[#E5E7EB] bg-white sm:rounded-[24px]">
        <div className="p-4 sm:p-6 lg:p-7">
          <Sk className="h-5 w-40 rounded-lg" />
          <div className="mt-5 grid grid-cols-1 gap-x-10 gap-y-5 sm:grid-cols-2">
            {[1, 2, 3, 4].map((cell) => (
              <div key={cell} className="space-y-1.5">
                <Sk className="h-3 w-24 rounded" />
                <Sk className="h-4 w-44 max-w-full rounded" />
              </div>
            ))}
          </div>
          <div className="mt-6 space-y-4 border-t border-[#E5E7EB] pt-5">
            <Sk className="h-5 w-40 rounded-lg" />
            <div className="space-y-1.5">
              <Sk className="h-3 w-28 rounded" />
              <Sk className="h-4 w-2/3 max-w-full rounded" />
            </div>
            <div className="grid grid-cols-2 gap-x-8 gap-y-4 sm:grid-cols-3">
              {[1, 2, 3].map((item) => (
                <div key={item} className="space-y-1.5">
                  <Sk className="h-3 w-16 rounded" />
                  <Sk className="h-4 w-28 rounded" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function TicketChatSkeleton() {
  return (
    <div className="flex flex-1 flex-col bg-white" role="status" aria-label="Loading conversation">
      {/* Top sticky header bar */}
      <div className="flex items-center justify-between gap-4 border-b border-[#E5E7EB] px-4 py-3.5 sm:px-6">
        <div className="flex items-center gap-3">
          <Sk className="h-9 w-9 rounded-full" />
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <Sk className="h-4 w-24 rounded" />
              <Sk className="h-5 w-20 rounded-full" />
            </div>
            <Sk className="h-5 w-48 rounded-md" />
          </div>
        </div>
        <Sk className="h-8 w-28 rounded-full" />
      </div>

      {/* Alternating message bubbles */}
      <div className="flex flex-1 flex-col gap-5 overflow-hidden px-4 py-6 sm:px-8">
        <div className="flex justify-end">
          <Sk className="h-16 w-72 max-w-[78%] rounded-2xl" />
        </div>
        <div className="flex items-start gap-2.5">
          <Sk className="h-8 w-8 shrink-0 rounded-full" />
          <Sk className="h-24 w-80 max-w-[78%] rounded-2xl" />
        </div>
        <div className="flex justify-end">
          <Sk className="h-14 w-60 max-w-[72%] rounded-2xl" />
        </div>
      </div>

      {/* Bottom composer bar */}
      <div className="border-t border-[#E5E7EB] px-4 py-3.5 sm:px-6">
        <div className="flex items-center gap-3">
          <Sk className="h-10 w-10 shrink-0 rounded-full" />
          <Sk className="h-11 flex-1 rounded-full" />
          <Sk className="h-10 w-24 shrink-0 rounded-full" />
        </div>
      </div>
    </div>
  );
}
