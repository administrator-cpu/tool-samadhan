"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/store/useAuthStore";
import { api } from "@/lib/api";
import { toast } from "sonner";
import { SamadhanShimmerLoader } from "@/components/SamadhanShimmerLoader";

export default function LogoutPage() {
  const router = useRouter();
  const clearAuth = useAuthStore((state) => state.clearAuth);
  const setLoggingOut = useAuthStore((state) => state.setLoggingOut);

  useEffect(() => {
    const performLogout = async () => {
      setLoggingOut(true);
      try {
        await api.post("/logout");
      } catch (err) {
        // Silently fail logout API if already expired
      } finally {
        clearAuth();
        toast.success("You have been logged out.");
        router.replace("/auth/login");
      }
    };

    performLogout();
  }, [clearAuth, setLoggingOut, router]);

  return <SamadhanShimmerLoader subtitle="Signing out..." />;
}