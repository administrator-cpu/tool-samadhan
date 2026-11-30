"use client";

import { useState } from "react";
import { DevDatasetMode } from "./types";

const OPTIONS: { value: DevDatasetMode; label: string }[] = [
  { value: "live", label: "Live API" },
  { value: "demo", label: "Demo" },
  { value: "worst", label: "Worst case" },
  { value: "empty", label: "Empty" },
  { value: "one", label: "One" },
  { value: "huge", label: "1,284 rows" },
];

interface DevDataToggleProps {
  mode: DevDatasetMode;
  onChange: (next: DevDatasetMode) => void;
}

/**
 * Dev-only fixture switcher for /break-ui stress testing.
 * Stripped in production builds via NODE_ENV check.
 * Collapses to a compact bottom-right chip on mobile so it never collides with Next.js's bottom-left indicator.
 */
export function DevDataToggle({ mode, onChange }: DevDataToggleProps) {
  const [expanded, setExpanded] = useState(false);

  if (process.env.NODE_ENV !== "development") return null;

  const activeLabel = OPTIONS.find((o) => o.value === mode)?.label ?? "Live API";

  return (
    <div
      role="group"
      aria-label="Dev data fixture toggle"
      className="fixed right-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom,0px))] z-40 flex flex-col items-end gap-1.5 font-sans text-xs sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:items-center"
    >
      {expanded && (
        <div className="flex max-w-[calc(100vw-24px)] flex-wrap justify-end gap-1 rounded-2xl border border-slate-300/90 bg-slate-200/95 p-1.5 shadow-lg backdrop-blur-sm sm:hidden">
          {OPTIONS.map((opt) => {
            const active = mode === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  onChange(opt.value);
                  setExpanded(false);
                }}
                className={`whitespace-nowrap rounded-full px-2.5 py-1 font-medium ${
                  active ? "bg-white text-slate-900 shadow-xs" : "text-slate-700"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Compact toggle button on mobile */}
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="inline-flex items-center gap-1.5 rounded-full border border-slate-300/90 bg-white/95 px-3 py-1.5 font-semibold text-slate-700 shadow-md backdrop-blur-sm active:scale-[0.96] sm:hidden"
      >
        <span className="h-2 w-2 rounded-full bg-indigo-500" />
        <span>Dev: {activeLabel}</span>
      </button>

      {/* Full horizontal pill bar on sm:+ */}
      <div className="hidden sm:flex items-center gap-0.5 rounded-full border border-slate-300/80 bg-slate-200/95 p-1 shadow-lg backdrop-blur-sm">
        {OPTIONS.map((opt) => {
          const active = mode === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => onChange(opt.value)}
              className={`whitespace-nowrap rounded-full px-3 py-1.5 font-medium ${
                active ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
