"use client";

import { formatShortBrandName } from "../data/formatters";

interface PartnerBrandBannerProps {
  /** Raw partner/ISP name from API (e.g. "Xtreme fiber YYL", "SARTH E-PLATFORM PRIVATE LIMITED", "Sai Net") */
  companyName?: string | null;
  className?: string;
}

/**
 * Universal Auto-Branded Partner Banner (Stitch Option 1 — Miniature Router Studio).
 * Uses CSS Container Queries (@container) so the card adapts to its actual available width
 * (handling both open/collapsed desktop sidebar and 320px–1440px viewports) with zero
 * headline wrapping and zero image cropping.
 */
export function PartnerBrandBanner({ companyName, className = "" }: PartnerBrandBannerProps) {
  const brandName = formatShortBrandName(companyName);

  return (
    <div className={`@container w-full ${className}`}>
      <article
        aria-label={`${brandName} — Built for your world`}
        className="card-elevation flex w-full flex-col overflow-hidden rounded-[20px] border border-[#E5E7EB] bg-white sm:rounded-[24px] @[680px]:flex-row @[680px]:items-stretch"
      >
        {/* Left / Top Editorial Content Layer */}
        <div className="flex flex-col p-5 pb-2 sm:p-6 sm:pb-2 @[680px]:w-[46%] @[680px]:shrink-0 @[680px]:px-6 @[680px]:py-5 @[680px]:pr-2 @[880px]:w-[47%] @[880px]:px-8 @[880px]:py-6 @[880px]:pr-2 @[1020px]:px-9 @[1020px]:py-6 @[1020px]:pr-2">
          {/* Grouped brand + headline + subline stay tightly coupled at any card height */}
          <div className="my-auto flex flex-col items-start gap-3 sm:gap-3.5">
            {/* Fixed-size Dynamic Partner Brand Lockup */}
            <span className="font-outfit text-[22px] font-bold leading-tight tracking-[-0.015em] text-zinc-900 sm:text-[24px] @[1020px]:text-[25px]">
              {brandName}
            </span>

            {/* Bold Outfit Display Headline + Concise Non-Repeating Subline */}
            <div className="flex flex-col items-start gap-2.5">
              <h2 className="flex flex-col items-start gap-1.5 font-outfit text-[26px] font-extrabold uppercase leading-[1.04] tracking-[-0.02em] text-zinc-900 @[420px]:text-[30px] @[680px]:text-[30px] @[880px]:text-[36px] @[1020px]:text-[40px]">
                <span className="whitespace-nowrap">BUILT FOR</span>
                <span className="inline-block whitespace-nowrap rounded-[8px] bg-gradient-to-r from-[#FA0077] to-[#F55528] px-3 py-1 text-white @[1020px]:px-3.5 @[1020px]:py-1">
                  YOUR WORLD
                </span>
              </h2>
              <p className="max-w-[44ch] text-[13.5px] font-medium leading-[1.5] text-zinc-600 text-pretty @[880px]:text-[14px] @[1020px]:text-[14.5px]">
                Reliable fiber for Work from Home, Gaming &amp; Entertainment. Fast online support
                with live updates whenever you need help.
              </p>
            </div>
          </div>

          {/* Wide-Card Bottom-Left Legal Footer */}
          <p className="mt-3 hidden text-[12px] font-semibold text-zinc-400 @[680px]:block">
            T&amp;C apply*
          </p>
        </div>

        {/* Dynamic Fluid Pure-White Studio Diorama (tightly trimmed for sleek banner height) */}
        <div className="flex items-center justify-center px-3 py-2 sm:px-5 @[680px]:min-w-0 @[680px]:flex-1 @[680px]:py-3 @[680px]:pl-0 @[680px]:pr-4 @[880px]:pr-6">
          <img
            src="/banners/partner-router-studio.webp?v=3"
            alt="Studio miniature diorama of a white WiFi router with Work from Home, Family Streaming, and Gaming setups"
            width={1003}
            height={735}
            loading="eager"
            decoding="async"
            className="block h-auto max-h-[210px] w-auto max-w-full object-contain select-none @[480px]:max-h-[240px] @[680px]:max-h-[248px] @[880px]:max-h-[276px] @[1020px]:max-h-[296px]"
          />
        </div>

        {/* Stacked-Card Bottom-Left Legal Footer */}
        <div className="px-5 pb-4 pt-1 sm:px-6 sm:pb-5 @[680px]:hidden">
          <p className="text-[12px] font-semibold text-zinc-400">*T&amp;C apply</p>
        </div>
      </article>
    </div>
  );
}
