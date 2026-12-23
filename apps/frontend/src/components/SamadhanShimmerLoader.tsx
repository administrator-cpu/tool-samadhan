"use client";

export function SamadhanShimmerLoader({ subtitle }: { subtitle?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={subtitle || "Loading Samadhan"}
      className="flex min-h-screen w-full flex-col items-center justify-center gap-3 bg-[#F7F8FA] px-6 select-none"
    >
      <span className="samadhan-shimmer-text font-outfit text-[30px] font-extrabold uppercase tracking-[0.26em] sm:text-[38px]">
        SAMADHAN
      </span>
      {subtitle && (
        <p className="text-[13px] font-medium text-zinc-400">{subtitle}</p>
      )}
    </div>
  );
}
