"use client";

import { toast } from "sonner";

interface CopyValueProps {
  value: string | null | undefined;
  label?: string;
  className?: string;
}

/**
 * Silent click-to-copy technical value styled as Stitch's crisp bordered pill:
 * cursor changes to copy on hover; clicking copies to clipboard with zero copy buttons,
 * zero "Click to copy" helper text, and zero hover tooltips.
 */
export function CopyValue({ value, label, className = "" }: CopyValueProps) {
  if (!value) {
    return (
      <span className={`max-w-full rounded-xl border border-zinc-200 bg-[#F7F8FA] px-3 py-1.5 font-mono text-[13px] font-medium text-zinc-400 shrink-0 sm:px-3.5 ${className}`}>
        —
      </span>
    );
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(label ? `${label} copied` : "Copied");
    } catch {
      toast.error("Could not copy");
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={`copyable-value max-w-full break-all shrink-0 rounded-xl border border-[#E5E7EB] bg-[#F7F8FA] px-3 py-1.5 text-left font-mono text-[13px] font-semibold tabular-nums text-zinc-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FBCFE8] sm:px-3.5 ${className}`}
    >
      {value}
    </button>
  );
}
