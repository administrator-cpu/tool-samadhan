"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuthStore } from "@/store/useAuthStore";
import { isCustomerRole } from "@/lib/roles";
import SidebarNavbar from "@/components/SideBarNavbar";
import ForcePasswordChange from "@/components/ForcePasswordChange";
import { SamadhanShimmerLoader } from "@/components/SamadhanShimmerLoader";

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    isAuthenticated,
    user,
    _hasHydrated,
    isSessionChecked,
    isLoggingOut,
    setLoggingOut,
    getDashboardPath,
  } = useAuthStore();
  const [isMounted, setIsMounted] = useState(false);
  const redirectedFromRef = useRef<string | null>(null);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  useEffect(() => {
    redirectedFromRef.current = null;
    if (isLoggingOut && (pathname === "/" || pathname.startsWith("/auth/login"))) {
      setLoggingOut(false);
    }
  }, [pathname, isLoggingOut, setLoggingOut]);

  useEffect(() => {
    if (!_hasHydrated || !isSessionChecked || !isMounted) return;

    const publicRoutes = ["/", "/auth/login", "/auth/signup", "/auth/logout", "/privacy", "/download"];
    const isPublicRoute = publicRoutes.includes(pathname);
    const isDashboardRoute =
      pathname.startsWith("/customer") ||
      pathname.startsWith("/enterprise") ||
      pathname.startsWith("/employee") ||
      pathname.startsWith("/profile");

    const safeReplace = (target: string) => {
      const key = `${pathname}->${target}`;
      if (redirectedFromRef.current === key) return;
      redirectedFromRef.current = key;
      router.replace(target);
    };

    if (isAuthenticated && user) {
      // If logged in and on a public route (except /privacy, /download, /auth/logout), redirect once to dashboard
      if (isPublicRoute && pathname !== "/privacy" && pathname !== "/download" && pathname !== "/auth/logout") {
        safeReplace(getDashboardPath());
        return;
      }

      // RBAC: End-Customer portal (/customer/*) is strictly for END_USER
      if (pathname.startsWith("/customer") && user.role !== "END_USER") {
        safeReplace(getDashboardPath());
        return;
      }

      // RBAC: Enterprise B2B portal (/enterprise/*) is strictly for USER
      if (pathname.startsWith("/enterprise") && user.role !== "USER") {
        safeReplace(getDashboardPath());
        return;
      }

      // RBAC: If customer tries to access employee routes, redirect back
      if (isCustomerRole(user.role) && pathname.startsWith("/employee")) {
        console.warn("[RBAC] Customer attempted to access employee route. Redirecting...");
        safeReplace(getDashboardPath());
        return;
      }
    } else if (!isAuthenticated && !isLoggingOut) {
      // If not logged in and trying to access dashboard routes, redirect to home
      if (isDashboardRoute) {
        safeReplace("/");
      }
    }
  }, [
    isAuthenticated,
    isSessionChecked,
    _hasHydrated,
    isMounted,
    isLoggingOut,
    pathname,
    router,
    getDashboardPath,
    user,
  ]);

  // Prevent flash of unauthenticated content during hydration
  // EXCEPT on the home page, privacy policy, and download where we want immediate visibility
  if ((!_hasHydrated || !isSessionChecked || !isMounted) && pathname !== "/" && pathname !== "/privacy" && pathname !== "/download") {
    return <SamadhanShimmerLoader />;
  }

  // If authenticated, we show the Sidebar Layout for ALL pages (except if we are currently redirecting)
  if (isAuthenticated && isMounted) {
    // Force password change if required
    if (user?.must_change_password) {
      return <ForcePasswordChange />;
    }

    const isAuthRedirectRoute =
      pathname === "/" ||
      pathname === "/auth/login" ||
      pathname === "/auth/signup" ||
      pathname === "/auth/forgot-password";

    // While redirecting from auth/landing to dashboard over Slow 4G, hold the calm SAMADHAN shimmer
    // instead of flashing SidebarNavbar or remounting the login form.
    if (user && isAuthRedirectRoute) {
      return <SamadhanShimmerLoader />;
    }

    // Hide legacy B2B sidebar for standalone routes, auth/guest routes, and End-Customer (has its own CustomerShell)
    if (
      pathname.startsWith("/share/image") ||
      pathname === "/download" ||
      pathname === "/privacy" ||
      pathname.startsWith("/auth/") ||
      pathname.startsWith("/guest/") ||
      user?.role === "GUEST" ||
      user?.role === "END_USER"
    ) {
      return <>{children}</>;
    }

    return (
      <div className="flex h-dvh w-full overflow-hidden">
        <SidebarNavbar />
        <main className="flex-1 overflow-y-auto overscroll-contain bg-[#f6f6f8] text-slate-900 pb-[env(safe-area-inset-bottom,0px)] max-md:[scrollbar-width:none] max-md:[&::-webkit-scrollbar]:hidden">
          {children}
        </main>
      </div>
    );
  }

  // Default layout for unauthenticated users
  const isDashboardRoute =
    pathname.startsWith("/customer") ||
    pathname.startsWith("/enterprise") ||
    pathname.startsWith("/employee") ||
    pathname.startsWith("/profile");

  if (!isAuthenticated && isDashboardRoute && isMounted) {
    return <SamadhanShimmerLoader subtitle={isLoggingOut ? "Signing out..." : undefined} />;
  }

  return <>{children}</>;
}
