import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { useUICacheStore } from "./useUICacheStore";
import { isCustomerRole } from "@/lib/roles";

export interface EndUserSummary {
  subscriber_id: string;
  customer_number?: string | null;
  pppoe_username?: string | null;
  plan_name?: string | null;
}

interface User {
  id: number | string;
  name: string;
  email?: string | null;
  phone?: string | null;
  role: string;
  must_change_password?: boolean;
  specialties?: string[];
  profile_image?: string | null;
  endUserProfile?: EndUserSummary | null;
}

interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  _hasHydrated: boolean;
  isSessionChecked: boolean;
  isLoggingOut: boolean;
  setAuth: (user: User, accessToken: string, refreshToken?: string) => void;
  setUser: (user: User) => void;
  clearAuth: () => void;
  setHasHydrated: (state: boolean) => void;
  setSessionChecked: (state: boolean) => void;
  setLoggingOut: (state: boolean) => void;
  getDashboardPath: () => string;
  getReportPath: () => string;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      isAuthenticated: false,
      _hasHydrated: false,
      isSessionChecked: false,
      isLoggingOut: false,
      setAuth: (user, accessToken) => {
        if (!user || !accessToken || accessToken === "undefined" || accessToken === "null") {
          console.warn("[AUTH] Ignored invalid setAuth payload");
          return;
        }
        if (typeof window !== "undefined") {
          localStorage.setItem("accessToken", accessToken);
        }
        set({
          user,
          isAuthenticated: true,
          isSessionChecked: true,
          isLoggingOut: false,
        });
      },
      setUser: (user) => set({ user }),
      clearAuth: () => {
        if (typeof window !== "undefined") {
          localStorage.removeItem("accessToken");
        }
        set({
          user: null,
          isAuthenticated: false,
          isSessionChecked: true,
        });
        // Also clear UI cache on logout
        useUICacheStore.getState().clearCache();
      },
      setHasHydrated: (state) => set({ _hasHydrated: state }),
      setSessionChecked: (state) => set({ isSessionChecked: state }),
      setLoggingOut: (state) => set({ isLoggingOut: state }),
      getDashboardPath: () => {
        const { user } = get();
        if (!user) return "/";
        if (user.role === "END_USER") return "/customer";
        if (user.role === "USER") return "/enterprise";
        if (user.role === "SUPPORT_AGENT") return "/employee/support-agent";
        if (user.role === "ADMIN") return "/employee/admin";
        if (user.role === "SALES") return "/employee/sales";
        return "/";
      },
      getReportPath: () => {
        const { user, isAuthenticated } = get();
        if (!isAuthenticated || !user) return "/auth/login?redirect=report";
        if (user.role === "END_USER") return "/customer/help/new";
        if (user.role === "USER") return "/enterprise/raise-new-ticket";
        if (user.role === "SUPPORT_AGENT") return "/employee/support-agent/raise-new-ticket";
        if (user.role === "ADMIN") return "/employee/admin/raise-new-ticket";
        if (user.role === "SALES") return "/employee/sales/raise-ticket";
        return "/";
      },
    }),
    {
      name: "auth-storage",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        user: state.user,
        isAuthenticated: state.isAuthenticated,
      }),
      version: 3,
      migrate: (persistedState, version) => {
        const persisted = persistedState as any;

        return {
          user: persisted?.user ?? null,
          isAuthenticated: persisted?.isAuthenticated ?? false,
          isSessionChecked: false,
          _hasHydrated: false,
        } as any;
      },
      onRehydrateStorage: () => (state) => {
        if (state && state.isAuthenticated && !state.user) {
          state.clearAuth();
        }
        state?.setHasHydrated(true);
      },
    }
  )
);
