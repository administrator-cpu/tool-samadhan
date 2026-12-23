"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import {
  CustomerBillsData,
  CustomerKycData,
  CustomerOverview,
  CustomerPlanItem,
  CustomerTicketListItem,
  CustomerUsageData,
  CustomerWifiData,
  PortalDataMode,
} from "./data/types";
import {
  DEMO_BILLS,
  DEMO_KYC,
  DEMO_OVERVIEW,
  DEMO_PLANS,
  DEMO_TICKETS,
  DEMO_USAGE,
  DEMO_WIFI,
} from "./data/fixtures";

interface FetchedFlags {
  overview: boolean;
  wifi: boolean;
  usage: boolean;
  plans: boolean;
  bills: boolean;
  kyc: boolean;
  tickets: boolean;
}

const INITIAL_FETCHED: FetchedFlags = {
  overview: false,
  wifi: false,
  usage: false,
  plans: false,
  bills: false,
  kyc: false,
  tickets: false,
};

interface CustomerDataContextValue {
  mode: PortalDataMode;
  setMode: (mode: PortalDataMode) => void;
  fetched: FetchedFlags;
  overview: CustomerOverview | null;
  loadingOverview: boolean;
  refreshOverview: (force?: boolean) => Promise<void>;
  wifi: CustomerWifiData | null;
  loadingWifi: boolean;
  loadWifi: (force?: boolean) => Promise<void>;
  usage: CustomerUsageData | null;
  loadingUsage: boolean;
  loadUsage: (days?: 7 | 30, force?: boolean) => Promise<void>;
  plans: CustomerPlanItem[];
  loadingPlans: boolean;
  loadPlans: (force?: boolean) => Promise<void>;
  bills: CustomerBillsData | null;
  loadingBills: boolean;
  loadBills: (force?: boolean) => Promise<void>;
  kyc: CustomerKycData | null;
  loadingKyc: boolean;
  loadKyc: (force?: boolean) => Promise<void>;
  tickets: CustomerTicketListItem[];
  loadingTickets: boolean;
  loadTickets: (force?: boolean) => Promise<void>;
  activeTicketCount: number;
  refreshLine: () => Promise<boolean>;
  resetMac: () => Promise<boolean>;
  createPaymentLink: (payload: { planId?: string; invoiceId?: string }) => Promise<string | null>;
  submitTicketRating: (ticketId: string, rating: number, feedback: string) => Promise<boolean>;
}

const CustomerDataContext = createContext<CustomerDataContextValue | null>(null);

export function CustomerDataProvider({ children }: { children: React.ReactNode }) {
  const [mode, setModeState] = useState<PortalDataMode>("live");
  const [overview, setOverview] = useState<CustomerOverview | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);

  const [wifi, setWifi] = useState<CustomerWifiData | null>(null);
  const [loadingWifi, setLoadingWifi] = useState(false);

  const [usage, setUsage] = useState<CustomerUsageData | null>(null);
  const [loadingUsage, setLoadingUsage] = useState(false);

  const [plans, setPlans] = useState<CustomerPlanItem[]>([]);
  const [loadingPlans, setLoadingPlans] = useState(false);

  const [bills, setBills] = useState<CustomerBillsData | null>(null);
  const [loadingBills, setLoadingBills] = useState(false);

  const [kyc, setKyc] = useState<CustomerKycData | null>(null);
  const [loadingKyc, setLoadingKyc] = useState(false);

  const [tickets, setTickets] = useState<CustomerTicketListItem[]>([]);
  const [loadingTickets, setLoadingTickets] = useState(false);
  const [fetched, setFetched] = useState<FetchedFlags>(INITIAL_FETCHED);

  const markFetched = useCallback((key: keyof FetchedFlags) => {
    setFetched((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
  }, []);

  // Ref-based cache guards keep every loader callback stable (depends only on [mode]) — prevents infinite useEffect loops.
  const loadedRef = useRef<{
    wifi: boolean;
    usageDays: number | null;
    plans: boolean;
    bills: boolean;
    kyc: boolean;
    tickets: boolean;
  }>({
    wifi: false,
    usageDays: null,
    plans: false,
    bills: false,
    kyc: false,
    tickets: false,
  });

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("mode") === "demo") {
        setModeState("demo");
      }
    }
  }, []);

  const setMode = useCallback((next: PortalDataMode) => {
    loadedRef.current = {
      wifi: false,
      usageDays: null,
      plans: false,
      bills: false,
      kyc: false,
      tickets: false,
    };
    setWifi(null);
    setUsage(null);
    setPlans([]);
    setBills(null);
    setKyc(null);
    setTickets([]);
    setFetched(INITIAL_FETCHED);
    setModeState(next);
  }, []);

  const refreshOverview = useCallback(
    async (force = false) => {
      if (mode === "demo") {
        setOverview(DEMO_OVERVIEW);
        setLoadingOverview(false);
        markFetched("overview");
        return;
      }
      setLoadingOverview(true);
      try {
        const res = await api.get(`/end-user/overview${force ? "?refresh=true" : ""}`);
        if (res?.data) setOverview(res.data);
      } catch (err: any) {
        toast.error(err?.message || "Could not load your WiFi overview.");
      } finally {
        setLoadingOverview(false);
        markFetched("overview");
      }
    },
    [mode, markFetched]
  );

  const loadTickets = useCallback(
    async (force = false) => {
      if (!force && loadedRef.current.tickets) return;
      if (mode === "demo") {
        loadedRef.current.tickets = true;
        setTickets(DEMO_TICKETS);
        markFetched("tickets");
        return;
      }
      setLoadingTickets(true);
      try {
        const res = await api.get("/tickets?limit=50");
        const list = res?.data?.tickets ?? res?.data?.data ?? [];
        loadedRef.current.tickets = true;
        setTickets(Array.isArray(list) ? list : []);
      } catch {
        // Silent fallback on background badge fetch
      } finally {
        setLoadingTickets(false);
        markFetched("tickets");
      }
    },
    [mode, markFetched]
  );

  useEffect(() => {
    refreshOverview(false);
    loadTickets(true);
  }, [mode, refreshOverview, loadTickets]);

  const loadWifi = useCallback(
    async (force = false) => {
      if (!force && loadedRef.current.wifi) return;
      if (mode === "demo") {
        loadedRef.current.wifi = true;
        setWifi(DEMO_WIFI);
        markFetched("wifi");
        return;
      }
      setLoadingWifi(true);
      try {
        const res = await api.get(`/end-user/wifi${force ? "?refresh=true" : ""}`);
        if (res?.data) {
          loadedRef.current.wifi = true;
          setWifi(res.data);
        }
      } catch (err: any) {
        toast.error(err?.message || "Could not load router status.");
      } finally {
        setLoadingWifi(false);
        markFetched("wifi");
      }
    },
    [mode, markFetched]
  );

  const loadUsage = useCallback(
    async (days: 7 | 30 = 7, force = false) => {
      if (!force && loadedRef.current.usageDays === days) return;
      if (mode === "demo") {
        loadedRef.current.usageDays = days;
        setUsage(days === 7 ? DEMO_USAGE : { ...DEMO_USAGE, rangeDays: 30, totalUsedGb: 142.6 });
        markFetched("usage");
        return;
      }
      setLoadingUsage(true);
      try {
        const res = await api.get(`/end-user/usage?days=${days}${force ? "&refresh=true" : ""}`);
        if (res?.data) {
          loadedRef.current.usageDays = days;
          setUsage(res.data);
        }
      } catch (err: any) {
        toast.error(err?.message || "Could not load data usage.");
      } finally {
        setLoadingUsage(false);
        markFetched("usage");
      }
    },
    [mode, markFetched]
  );

  const loadPlans = useCallback(
    async (force = false) => {
      if (!force && loadedRef.current.plans) return;
      if (mode === "demo") {
        loadedRef.current.plans = true;
        setPlans(DEMO_PLANS);
        markFetched("plans");
        return;
      }
      setLoadingPlans(true);
      try {
        const res = await api.get(`/end-user/plans${force ? "?refresh=true" : ""}`);
        loadedRef.current.plans = true;
        setPlans(Array.isArray(res?.data?.plans) ? res.data.plans : []);
      } catch (err: any) {
        toast.error(err?.message || "Could not load plans.");
      } finally {
        setLoadingPlans(false);
        markFetched("plans");
      }
    },
    [mode, markFetched]
  );

  const loadBills = useCallback(
    async (force = false) => {
      if (!force && loadedRef.current.bills) return;
      if (mode === "demo") {
        loadedRef.current.bills = true;
        setBills(DEMO_BILLS);
        markFetched("bills");
        return;
      }
      setLoadingBills(true);
      try {
        const res = await api.get(`/end-user/bills${force ? "?refresh=true" : ""}`);
        if (res?.data) {
          loadedRef.current.bills = true;
          setBills(res.data);
        }
      } catch (err: any) {
        toast.error(err?.message || "Could not load bills.");
      } finally {
        setLoadingBills(false);
        markFetched("bills");
      }
    },
    [mode, markFetched]
  );

  const loadKyc = useCallback(
    async (force = false) => {
      if (!force && loadedRef.current.kyc) return;
      if (mode === "demo") {
        loadedRef.current.kyc = true;
        setKyc(DEMO_KYC);
        markFetched("kyc");
        return;
      }
      setLoadingKyc(true);
      try {
        const res = await api.get("/end-user/kyc");
        if (res?.data) {
          loadedRef.current.kyc = true;
          setKyc(res.data);
        }
      } catch (err: any) {
        toast.error(err?.message || "Could not load KYC details.");
      } finally {
        setLoadingKyc(false);
        markFetched("kyc");
      }
    },
    [mode, markFetched]
  );

  const refreshLine = useCallback(async () => {
    if (mode === "demo") {
      await new Promise((r) => setTimeout(r, 900));
      toast.success("Connection refreshed! Your WiFi will reconnect in ~10 seconds.");
      return true;
    }
    try {
      const res = await api.post("/end-user/refresh-line", {});
      toast.success(res?.message || "Connection refreshed. Your WiFi will reconnect in ~10 seconds.");
      await refreshOverview(true);
      return true;
    } catch (err: any) {
      toast.error(err?.message || "Could not refresh connection right now.");
      return false;
    }
  }, [mode, refreshOverview]);

  const resetMac = useCallback(async () => {
    if (mode === "demo") {
      await new Promise((r) => setTimeout(r, 900));
      toast.success("Router MAC lock cleared! Plug in your new router to connect.");
      return true;
    }
    try {
      const res = await api.post("/end-user/mac-reset", {});
      toast.success(res?.message || "Router MAC lock cleared. Plug in your new router to connect.");
      await Promise.all([refreshOverview(true), loadWifi(true)]);
      return true;
    } catch (err: any) {
      toast.error(err?.message || "Could not reset router MAC right now.");
      return false;
    }
  }, [mode, refreshOverview, loadWifi]);

  const createPaymentLink = useCallback(
    async (payload: { planId?: string; invoiceId?: string }) => {
      if (mode === "demo") {
        toast.success("Demo Mode: Payment link created (Razorpay / UPI ready).");
        return null;
      }
      try {
        const res = await api.post("/end-user/payment-link", payload);
        const linkUrl = res?.data?.linkUrl;
        if (linkUrl && typeof window !== "undefined") {
          window.open(linkUrl, "_blank", "noopener,noreferrer");
          return linkUrl;
        }
        toast.error("Could not generate payment link.");
        return null;
      } catch (err: any) {
        toast.error(err?.message || "Could not start online payment right now.");
        return null;
      }
    },
    [mode]
  );

  const submitTicketRating = useCallback(
    async (ticketId: string, rating: number, feedback: string) => {
      if (mode === "demo") {
        setTickets((prev) =>
          prev.map((t) => (t.id === ticketId ? { ...t, rating, rating_feedback: feedback } : t))
        );
        toast.success("Thank you for your feedback!");
        return true;
      }
      try {
        await api.post(`/tickets/${ticketId}/rate`, {
          rating,
          feedback: feedback.trim() || undefined,
        });
        setTickets((prev) =>
          prev.map((t) => (t.id === ticketId ? { ...t, rating, rating_feedback: feedback.trim() } : t))
        );
        toast.success("Thank you for your feedback!");
        return true;
      } catch (err: any) {
        toast.error(err?.message || "Could not submit your rating.");
        return false;
      }
    },
    [mode]
  );

  const activeTicketCount = tickets.filter((t) =>
    ["OPEN", "IN_PROGRESS", "ESCALATED", "REOPENED"].includes(t.status)
  ).length;

  return (
    <CustomerDataContext.Provider
      value={{
        mode,
        setMode,
        fetched,
        overview,
        loadingOverview,
        refreshOverview,
        wifi,
        loadingWifi,
        loadWifi,
        usage,
        loadingUsage,
        loadUsage,
        plans,
        loadingPlans,
        loadPlans,
        bills,
        loadingBills,
        loadBills,
        kyc,
        loadingKyc,
        loadKyc,
        tickets,
        loadingTickets,
        loadTickets,
        activeTicketCount,
        refreshLine,
        resetMac,
        createPaymentLink,
        submitTicketRating,
      }}
    >
      {children}
    </CustomerDataContext.Provider>
  );
}

export function useCustomerData() {
  const ctx = useContext(CustomerDataContext);
  if (!ctx) throw new Error("useCustomerData must be used inside CustomerDataProvider");
  return ctx;
}
