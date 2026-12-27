"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  ChevronLeft,
  Headphones,
  Home,
  LogOut,
  MapPin,
  ReceiptText,
  Router,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useAuthStore } from "@/store/useAuthStore";
import { useCustomerData } from "./CustomerDataContext";
import { Sticker } from "./ui/Sticker";

const CONNECTION_NAV = [
  { label: "Home", href: "/customer", icon: Home, exact: true },
  { label: "My WiFi", href: "/customer/wifi", icon: Router },
  { label: "Bills & Recharge", href: "/customer/bills", icon: ReceiptText },
  { label: "Data Usage", href: "/customer/usage", icon: BarChart3 },
];

const SUPPORT_NAV = [
  { label: "Help & Support", href: "/customer/help", icon: Headphones },
  { label: "Account", href: "/customer/account", icon: UserRound },
];

const MOBILE_NAV = [
  { label: "Home", href: "/customer", icon: Home, exact: true },
  { label: "My WiFi", href: "/customer/wifi", icon: Router, alsoMatches: "/customer/usage" },
  { label: "Bills", href: "/customer/bills", icon: ReceiptText },
  { label: "Help", href: "/customer/help", icon: Headphones },
  { label: "Account", href: "/customer/account", icon: UserRound },
];

const PRELOAD_STICKERS = [
  "/stickers/samadhan-logo.svg",
  "/stickers/kyc-id.svg",
  "/stickers/speed-bolt.svg",
  "/stickers/bill-receipt.svg",
  "/stickers/fiber-signal.svg",
  "/stickers/help-chat.svg",
];

export function CustomerShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, clearAuth, setLoggingOut } = useAuthStore();
  const { overview, loadingOverview, activeTicketCount, mode, setMode } = useCustomerData();
  const [collapsed, setCollapsed] = useState(false);

  // Warm above-the-fold Trazo SVGs while the initial overview skeleton is loading
  useEffect(() => {
    PRELOAD_STICKERS.forEach((src) => {
      const img = new window.Image();
      img.src = src;
    });
  }, []);

  const profile = overview?.profile;
  const snapshot = overview?.snapshot;
  const isOnline = snapshot?.online === true;
  const locationSubtitle = profile?.popArea || snapshot?.nasStatus?.popName || "Home Fiber";
  const isLocationLoading = loadingOverview && !overview;

  const kycPending = (profile?.kycStatus || "").toLowerCase() === "pending";

  const isFullBleedChat =
    pathname.startsWith("/customer/help/") && pathname !== "/customer/help/new";

  const isNavActive = (item: { href: string; exact?: boolean; alsoMatches?: string }) => {
    if (item.exact) return pathname === item.href;
    if (pathname === item.href || pathname.startsWith(`${item.href}/`)) return true;
    if (item.alsoMatches && (pathname === item.alsoMatches || pathname.startsWith(`${item.alsoMatches}/`))) {
      return true;
    }
    return false;
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await api.post("/logout");
    } catch {
      // Ignore network errors
    } finally {
      clearAuth();
      toast.success("Signed out");
      router.replace("/auth/login?mode=phone");
    }
  };

  const showDevSwitch = process.env.NODE_ENV !== "production" || mode === "demo";

  const renderDesktopNavLink = (item: {
    label: string;
    href: string;
    icon: typeof Home;
    exact?: boolean;
  }) => {
    const active = isNavActive(item);
    const Icon = item.icon;
    const showTicketBadge = item.href === "/customer/help" && activeTicketCount > 0;
    const showKycBadge = item.href === "/customer/account" && kycPending;

    return (
      <Link
        key={item.href}
        href={item.href}
        title={collapsed ? item.label : undefined}
        aria-current={active ? "page" : undefined}
        className={`group flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[14px] transition-colors duration-150 ${
          active
            ? "bg-[#FFF0F6] font-semibold text-[#B80056]"
            : "font-medium text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900"
        }`}
      >
        <span className="relative flex h-6 w-6 shrink-0 items-center justify-center">
          <Icon
            className={`h-[20px] w-[20px] transition-colors ${
              active ? "text-[#D80066]" : "text-zinc-500 group-hover:text-zinc-900"
            }`}
          />
          {showTicketBadge && (
            <span
              aria-hidden={!collapsed}
              className={`absolute -right-0.5 -top-0.5 h-[7px] w-[7px] rounded-full bg-[#FF007A] ring-2 ring-white transition-opacity duration-300 ${
                collapsed ? "opacity-100" : "pointer-events-none opacity-0"
              }`}
            />
          )}
          {showKycBadge && (
            <span
              aria-hidden={!collapsed}
              className={`absolute -right-0.5 -top-0.5 h-[7px] w-[7px] rounded-full bg-[#D97706] ring-2 ring-white transition-opacity duration-300 ${
                collapsed ? "opacity-100" : "pointer-events-none opacity-0"
              }`}
            />
          )}
        </span>

        <span
          aria-hidden={collapsed}
          className={`whitespace-nowrap transition-all duration-300 ${
            collapsed ? "invisible w-0 opacity-0" : "visible flex-1 truncate opacity-100"
          }`}
        >
          {item.label}
        </span>

        {showTicketBadge && (
          <span
            aria-hidden={collapsed}
            className={`shrink-0 rounded-full text-[11px] font-extrabold transition-all duration-300 ${
              collapsed
                ? "invisible w-0 overflow-hidden px-0 py-0 opacity-0"
                : active
                  ? "visible border border-[#E5E7EB] bg-white px-2.5 py-0.5 text-[#B80056] opacity-100"
                  : "visible bg-[#FFF0F6] px-2.5 py-0.5 text-[#B80056] opacity-100"
            }`}
          >
            {activeTicketCount}
          </span>
        )}
        {showKycBadge && (
          <span
            aria-hidden={collapsed}
            className={`inline-flex shrink-0 items-center gap-1 rounded-full bg-[#FEF3C7] text-[11px] font-extrabold text-[#92400E] transition-all duration-300 ${
              collapsed
                ? "invisible w-0 overflow-hidden px-0 py-0 opacity-0"
                : "visible px-2 py-0.5 opacity-100"
            }`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-[#D97706]" aria-hidden="true" />
            <span>1</span>
          </span>
        )}
      </Link>
    );
  };

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[#F7F8FA] text-[#18181B]">
      {/* Desktop Sidebar — uses the exact smooth transition-all duration-300 ease-in-out pattern from Admin SideBarNavbar */}
      <aside
        className={`relative z-40 hidden h-dvh shrink-0 flex-col border-r border-[#E5E7EB] bg-white transition-all duration-300 ease-in-out md:flex ${
          collapsed ? "w-[73px]" : "w-[228px]"
        }`}
      >
        {/* Fixed-height Floating Toggle Button (stays right under your cursor just like Admin sidebar) */}
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          aria-expanded={!collapsed}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="absolute -right-4 top-[100px] z-20 flex h-8 w-8 items-center justify-center rounded-full border border-[#E5E7EB] bg-white text-zinc-500 shadow-sm transition-colors hover:border-[#FF007A] hover:text-[#BE185D] cursor-pointer"
        >
          <ChevronLeft
            className={`h-4 w-4 transition-transform duration-300 ${
              collapsed ? "rotate-180" : ""
            }`}
          />
        </button>

        {/* Inner Clipped Column */}
        <div className="no-scrollbar flex h-full flex-col overflow-y-auto overflow-x-hidden p-3">
          {/* Top Brand Logo */}
          <Link
            href="/customer"
            title="Samadhan Home"
            className={`flex shrink-0 flex-col items-center text-center transition-all duration-300 ${
              collapsed ? "mt-6 mb-10" : "mt-3 mb-4"
            }`}
          >
            <img
              src="/stickers/samadhan-logo.svg"
              alt="Samadhan"
              width={44}
              height={44}
              className={`shrink-0 object-contain select-none transition-all duration-300 ${
                collapsed ? "h-[42px] w-[42px]" : "h-[44px] w-[44px]"
              }`}
            />
            <div
              aria-hidden={collapsed}
              className={`flex flex-col items-center overflow-hidden transition-all duration-300 ${
                collapsed ? "max-h-0 opacity-0" : "mt-1 max-h-16 opacity-100"
              }`}
            >
              <span className="whitespace-nowrap font-outfit text-[18px] font-extrabold leading-tight tracking-tight text-zinc-900">
                Samadhan
              </span>
              {isLocationLoading ? (
                <span className="skeleton-shimmer mt-1.5 inline-block h-[21px] w-24 rounded-full" aria-hidden="true" />
              ) : (
                <span className="mt-1 inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-[#E5E7EB] bg-[#F7F8FA] px-2.5 py-0.5 text-[11px] font-medium text-zinc-500">
                  <MapPin className="h-3 w-3 shrink-0 text-zinc-400" aria-hidden="true" />
                  <span className="max-w-[136px] truncate">{locationSubtitle}</span>
                </span>
              )}
            </div>
          </Link>

          {/* Navigation */}
          <nav aria-label="Primary navigation" className="my-2 flex flex-1 flex-col shrink-0">
            {/* Group 1: My Connection */}
            <p
              aria-hidden={collapsed}
              className={`overflow-hidden whitespace-nowrap px-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-400 transition-all duration-300 ${
                collapsed ? "max-h-0 mb-0 opacity-0" : "max-h-5 mb-2 opacity-100"
              }`}
            >
              My Connection
            </p>
            <div className="flex flex-col gap-1.5">
              {CONNECTION_NAV.map(renderDesktopNavLink)}
            </div>

            {/* Group 2: Support & Account */}
            <div
              className={`border-t border-[#E5E7EB]/80 transition-all duration-300 ${
                collapsed ? "mt-3 pt-3" : "mt-5 pt-4"
              }`}
            >
              <p
                aria-hidden={collapsed}
                className={`overflow-hidden whitespace-nowrap px-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-400 transition-all duration-300 ${
                  collapsed ? "max-h-0 mb-0 opacity-0" : "max-h-5 mb-2 opacity-100"
                }`}
              >
                Support &amp; Account
              </p>
              <div className="flex flex-col gap-1.5">
                {SUPPORT_NAV.map(renderDesktopNavLink)}
              </div>
            </div>
          </nav>

          {/* Footer */}
          <div className="mt-auto flex shrink-0 flex-col gap-2 overflow-hidden border-t border-[#E5E7EB] pt-4">
            {showDevSwitch && (
              <div
                aria-hidden={collapsed}
                className={`overflow-hidden transition-all duration-300 ${
                  collapsed ? "max-h-0 opacity-0" : "max-h-12 opacity-100"
                }`}
              >
                <div className="flex items-center rounded-lg border border-[#E5E7EB] bg-[#F7F8FA] p-0.5 text-[11px] font-semibold">
                  <button
                    type="button"
                    tabIndex={collapsed ? -1 : 0}
                    onClick={() => setMode("live")}
                    className={`flex-1 whitespace-nowrap rounded-md py-1 transition-colors cursor-pointer ${
                      mode === "live" ? "bg-white text-zinc-900 shadow-2xs" : "text-zinc-500 hover:text-zinc-800"
                    }`}
                  >
                    Live API
                  </button>
                  <button
                    type="button"
                    tabIndex={collapsed ? -1 : 0}
                    onClick={() => setMode("demo")}
                    className={`flex-1 whitespace-nowrap rounded-md py-1 transition-colors cursor-pointer ${
                      mode === "demo" ? "bg-white text-[#B80056] shadow-2xs" : "text-zinc-500 hover:text-zinc-800"
                    }`}
                  >
                    Demo Data
                  </button>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={handleLogout}
              aria-label="Sign out"
              title={collapsed ? "Sign out" : undefined}
              className="group flex w-full items-center gap-3 rounded-xl px-3 py-3 text-[14px] font-medium text-zinc-600 transition-colors hover:bg-red-50 hover:text-red-600 cursor-pointer"
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center">
                <LogOut className="h-[19px] w-[19px]" />
              </span>
              <span
                aria-hidden={collapsed}
                className={`whitespace-nowrap transition-all duration-300 ${
                  collapsed ? "invisible w-0 opacity-0" : "visible opacity-100"
                }`}
              >
                Sign Out
              </span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Fluid Workspace */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Mobile Compact Top Header */}
        {!isFullBleedChat && (
          <header className="flex items-center justify-between gap-2 border-b border-[#E5E7EB] bg-white px-3 py-2.5 md:hidden">
            <Link href="/customer" className="flex items-center gap-2 min-w-0">
              <Sticker name="samadhan-logo" size={28} alt="Samadhan" />
              <div className="min-w-0">
                <div className="truncate font-outfit text-[15px] font-extrabold leading-tight text-zinc-900">
                  Samadhan
                </div>
                {isLocationLoading ? (
                  <div className="skeleton-shimmer mt-0.5 h-3 w-20 rounded" aria-hidden="true" />
                ) : (
                  <div className="truncate text-[11px] leading-tight text-zinc-500">{locationSubtitle}</div>
                )}
              </div>
            </Link>
            <div className="shrink-0">
              {isLocationLoading ? (
                <span className="skeleton-shimmer inline-block h-7 w-20 rounded-full" aria-hidden="true" />
              ) : (
                <span
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                    isOnline ? "bg-[#ECFDF5] text-[#065F46]" : "bg-zinc-100 text-zinc-600"
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${isOnline ? "bg-[#16A34A]" : "bg-zinc-400"}`}
                  />
                  <span>{isOnline ? "WiFi Online" : "Offline"}</span>
                </span>
              )}
            </div>
          </header>
        )}

        {isFullBleedChat ? (
          <main className="flex min-h-0 flex-1 flex-col overflow-hidden bg-white">
            {children}
          </main>
        ) : (
          <main className="flex-1 overflow-y-auto overscroll-contain bg-[#F7F8FA] pb-24 md:pb-8">
            <div className="mx-auto w-full max-w-[1400px] px-3 py-4 sm:px-6 sm:py-5 lg:px-8 lg:py-7">
              {children}
            </div>
          </main>
        )}

        {/* Mobile Fixed 5-Tab Bottom Bar */}
        {!isFullBleedChat && (
          <nav
            aria-label="Mobile navigation"
            className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 gap-0.5 border-t border-[#E5E7EB] bg-white px-1 py-1.5 pb-[max(0.4rem,env(safe-area-inset-bottom))] md:hidden"
          >
            {MOBILE_NAV.map((item) => {
              const active = isNavActive(item);
              const Icon = item.icon;
              const showDot =
                (item.href === "/customer/help" && activeTicketCount > 0) ||
                (item.href === "/customer/account" && kycPending);
              const dotColor = item.href === "/customer/account" ? "bg-[#D97706]" : "bg-[#FF007A]";
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 py-1.5 text-[10px] whitespace-nowrap transition-colors sm:text-[11px] ${
                    active
                      ? "bg-[#FFF0F6] font-extrabold text-[#B80056]"
                      : "font-medium text-zinc-500"
                  }`}
                >
                  <span className="relative inline-flex items-center justify-center">
                    <Icon className="h-[18px] w-[18px] sm:h-[19px] sm:w-[19px]" />
                    {showDot && (
                      <span
                        aria-hidden="true"
                        className={`absolute -right-1 -top-0.5 h-[7px] w-[7px] rounded-full ${dotColor} ring-2 ring-white`}
                      />
                    )}
                  </span>
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        )}
      </div>
    </div>
  );
}
