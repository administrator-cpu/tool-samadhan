"use client";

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
 */
export function DevDataToggle({ mode, onChange }: DevDataToggleProps) {
  if (process.env.NODE_ENV !== "development") return null;

  return (
    <div
      role="group"
      aria-label="Dev data fixture toggle"
      className="fixed bottom-4 left-1/2 z-50 -translate-x-1/2 max-w-[calc(100vw-24px)] overflow-x-auto rounded-full border border-slate-300/80 bg-slate-200/95 p-1 shadow-lg backdrop-blur-sm"
    >
      <div className="flex items-center gap-0.5 font-sans text-xs">
        {OPTIONS.map((opt) => {
          const active = mode === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => onChange(opt.value)}
              className={`whitespace-nowrap rounded-full px-3 py-1.5 font-medium ${
                active
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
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
