"use client";

import { useLanguageStore } from "@/store/useLanguageStore";
import { useEffect, useState } from "react";

export default function LanguageToggle() {
  const { targetLang, setTargetLang } = useLanguageStore();
  
  // Prevent hydration mismatch by only rendering after mount
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;

  return (
    <div className="flex items-center gap-0.5 sm:gap-1 bg-slate-50 p-0.5 sm:p-1 rounded-lg border border-slate-200 shadow-xs">
      <button
        type="button"
        onClick={() => setTargetLang("en")}
        className={`px-2.5 sm:px-4 py-1 sm:py-1.5 rounded-sm text-[11px] sm:text-xs font-black uppercase tracking-wider sm:tracking-widest transition-all active:scale-95 ${
          targetLang === "en"
            ? "bg-brand-gradient text-white shadow-md shadow-[#F5821F]/20"
            : "text-slate-500 hover:bg-slate-200"
        }`}
      >
        EN
      </button>
      <button
        type="button"
        onClick={() => setTargetLang("hi")}
        className={`px-2.5 sm:px-4 py-1 sm:py-1.5 rounded-sm text-[11px] sm:text-xs font-black uppercase tracking-wider sm:tracking-widest transition-all active:scale-95 ${
          targetLang === "hi"
            ? "bg-brand-gradient text-white shadow-md shadow-[#F5821F]/20"
            : "text-slate-500 hover:bg-slate-200"
        }`}
      >
        HI
      </button>
    </div>
  );
}
