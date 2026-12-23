"use client";

import Link from "next/link";
import { useState, FormEvent, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useAuthStore } from "@/store/useAuthStore";
import {
  ArrowRight,
  Lock,
  Mail,
  Phone,
  Loader2,
  Eye,
  EyeOff,
  AlertTriangle,
} from "lucide-react";
import icon from "@/assets/Samadhan-Logo.png";
import Image from "next/image";

type LoginMode = "email" | "phone";

interface FormErrors {
  email?: string;
  password?: string;
  phone?: string;
  general?: string;
  isDeactivated?: boolean;
}

export default function LoginPage() {
  const router = useRouter();
  const {
    user,
    setAuth,
    clearAuth,
    isAuthenticated,
    _hasHydrated,
    isSessionChecked,
    getDashboardPath,
  } = useAuthStore();

  useEffect(() => {
    if (_hasHydrated && isSessionChecked && isAuthenticated) {
      if (user?.role === "GUEST") {
        clearAuth();
      } else {
        router.replace(getDashboardPath());
      }
    }
  }, [isAuthenticated, isSessionChecked, _hasHydrated, router, getDashboardPath, user, clearAuth]);

  const [mode, setMode] = useState<LoginMode>("email");

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("mode") === "phone") {
        setMode("phone");
      }
    }
  }, []);
  const emailPanelRef = useRef<HTMLDivElement>(null);
  const phonePanelRef = useRef<HTMLDivElement>(null);
  const [panelHeight, setPanelHeight] = useState<number | undefined>(undefined);
  const [animateHeight, setAnimateHeight] = useState(false);
  const [formData, setFormData] = useState({
    email: "",
    password: "",
    phone: "",
  });
  const [errors, setErrors] = useState<FormErrors>({});
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    const activeEl = mode === "email" ? emailPanelRef.current : phonePanelRef.current;
    if (!activeEl) return;

    const updateHeight = () => {
      setPanelHeight(activeEl.offsetHeight);
    };

    updateHeight();

    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(updateHeight);
    observer.observe(activeEl);
    return () => observer.disconnect();
  }, [mode]);

  useEffect(() => {
    const frameId = requestAnimationFrame(() => {
      setAnimateHeight(true);
    });
    return () => cancelAnimationFrame(frameId);
  }, []);

  const switchMode = (nextMode: LoginMode) => {
    if (nextMode === mode) return;
    const nextEl = nextMode === "email" ? emailPanelRef.current : phonePanelRef.current;
    setAnimateHeight(true);
    if (nextEl) {
      setPanelHeight(nextEl.offsetHeight);
    }
    setMode(nextMode);
    setErrors({});
  };

  const validateEmailLogin = () => {
    const newErrors: FormErrors = {};
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!formData.email) {
      newErrors.email = "Email is required";
    } else if (!emailRegex.test(formData.email)) {
      newErrors.email = "Invalid email address";
    }

    if (!formData.password) {
      newErrors.password = "Password is required";
    } else if (formData.password.length < 8) {
      newErrors.password = "Password must be at least 8 characters";
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const validatePhoneLogin = () => {
    const newErrors: FormErrors = {};
    const digits = formData.phone.replace(/\D/g, "");
    const stripped =
      digits.length === 12 && digits.startsWith("91")
        ? digits.slice(2)
        : digits.length === 11 && digits.startsWith("0")
        ? digits.slice(1)
        : digits;

    if (!formData.phone.trim()) {
      newErrors.phone = "Phone number is required";
    } else if (!/^[6-9]\d{9}$/.test(stripped)) {
      newErrors.phone = "Enter a valid 10-digit Indian mobile number";
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData((prev) => ({
      ...prev,
      [e.target.name]: e.target.value,
    }));
    setErrors((prev) => ({
      ...prev,
      [e.target.name]: undefined,
      general: undefined,
      isDeactivated: undefined,
    }));
  };

  const getOrCreateDeviceId = (): string | undefined => {
    if (typeof window === "undefined") return undefined;
    try {
      const storageKey = "samadhan_device_id";
      let id = localStorage.getItem(storageKey);
      if (!id) {
        id =
          typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
            ? `web-${crypto.randomUUID()}`
            : `web-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
        localStorage.setItem(storageKey, id);
      }
      return id;
    } catch {
      return undefined;
    }
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const isValid = mode === "email" ? validateEmailLogin() : validatePhoneLogin();
    if (!isValid) return;

    setIsLoading(true);

    try {
      const response =
        mode === "email"
          ? await api.post("/login", { email: formData.email, password: formData.password })
          : await api.post("/login/phone", {
              phone: formData.phone.trim(),
              deviceId: getOrCreateDeviceId(),
            });

      const { user: loggedInUser, accessToken } = response?.data ?? {};
      if (!loggedInUser || !accessToken) {
        throw new Error(
          mode === "phone"
            ? "No active subscriber account found for this phone number."
            : "Invalid credentials. Please try again."
        );
      }

      setAuth(loggedInUser, accessToken);
      toast.success(`Welcome back, ${loggedInUser.name || "User"}!`, { duration: 2200 });
      const dashboardPath = useAuthStore.getState().getDashboardPath();
      router.replace(dashboardPath);
    } catch (error: any) {
      console.warn("[AUTH] Login failed:", error?.message || error);
      const message =
        error?.message ||
        (mode === "phone"
          ? "No active subscriber account found for this phone number."
          : "Invalid credentials. Please try again.");

      if (error?.code === "ACCOUNT_INACTIVE" || error?.statusCode === 403) {
        setErrors({
          general: error.message || "Your account has been deactivated. Please contact support.",
          isDeactivated: true,
        });
      } else if (error?.code === "INVALID_CREDENTIALS" || error?.statusCode === 401) {
        toast.error(
          mode === "phone"
            ? message
            : "Invalid email or password. Please try again."
        );
      } else {
        toast.error(message);
      }
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-svh bg-slate-50 antialiased selection:bg-primary selection:text-white">
      {/* Background blobs */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden opacity-40">
        <div className="absolute -left-40 -top-40 h-[800px] w-[800px] rounded-full bg-[#F5821F]/20 blur-[120px] mix-blend-multiply" />
        <div className="absolute bottom-0 right-0 h-[600px] w-[600px] rounded-full bg-[#D9430F]/20 blur-[100px] mix-blend-multiply" />
      </div>

      <main className="relative z-10 flex min-h-svh items-center justify-center px-3 py-6 sm:p-6">
        <div className="w-full max-w-[440px] rounded-3xl border border-slate-200/70 bg-white px-4 py-5 sm:p-10 shadow-[0_10px_40px_-10px_rgba(42,20,180,0.08)]">
          {/* Header */}
          <div className="mb-8 flex flex-col items-center text-center">
            <div className="mb-5 flex items-center justify-center">
              <Image src={icon} alt="Samadhan" width={60} height={60} />
            </div>

            <h1 className="mb-2 text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 font-heading">
              Welcome Back
            </h1>

            <div className="grid w-full">
              <p
                aria-hidden={mode !== "email"}
                className={`col-start-1 row-start-1 text-sm sm:text-base text-slate-500 font-body transition-opacity duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] ${
                  mode === "email" ? "opacity-100" : "opacity-0 pointer-events-none select-none"
                }`}
              >
                Sign in to continue to Samadhan
              </p>
              <p
                aria-hidden={mode !== "phone"}
                className={`col-start-1 row-start-1 text-sm sm:text-base text-slate-500 font-body transition-opacity duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] ${
                  mode === "phone" ? "opacity-100" : "opacity-0 pointer-events-none select-none"
                }`}
              >
                Sign in with your registered broadband mobile number
              </p>
            </div>
          </div>

          {/* Segmented Login Mode Toggle (GPU transform-only sliding thumb) */}
          <div
            role="tablist"
            aria-label="Sign in method"
            className="relative mb-6 grid grid-cols-2 rounded-xl bg-slate-100 p-1"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-1 left-1 w-[calc(50%-4px)] rounded-lg bg-white shadow-xs transition-transform duration-200 ease-[cubic-bezier(0.77,0,0.175,1)] motion-reduce:transition-none"
              style={{
                transform: mode === "phone" ? "translateX(100%)" : "translateX(0%)",
              }}
            />
            <button
              id="tab-email"
              type="button"
              role="tab"
              aria-selected={mode === "email"}
              aria-controls="panel-email"
              onClick={() => switchMode("email")}
              className={`relative z-10 flex min-w-0 items-center justify-center gap-1 sm:gap-1.5 rounded-lg px-1.5 py-2 sm:py-2.5 text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors duration-150 ${
                mode === "email" ? "text-slate-900" : "text-slate-500 hover:text-slate-700"
              }`}
            >
              <Mail className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
              <span className="truncate">Email</span>
            </button>
            <button
              id="tab-phone"
              type="button"
              role="tab"
              aria-selected={mode === "phone"}
              aria-controls="panel-phone"
              onClick={() => switchMode("phone")}
              className={`relative z-10 flex min-w-0 items-center justify-center gap-1 sm:gap-1.5 rounded-lg px-1.5 py-2 sm:py-2.5 text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors duration-150 ${
                mode === "phone" ? "text-slate-900" : "text-slate-500 hover:text-slate-700"
              }`}
            >
              <Phone className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
              <span className="truncate">Phone (Subscriber)</span>
            </button>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
            {/* Account Deactivated Alert Banner */}
            {errors.isDeactivated && errors.general && (
              <div
                role="alert"
                className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/90 p-4 text-sm text-amber-900 transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none"
              >
                <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">Account Deactivated</p>
                  <p className="mt-0.5 text-xs sm:text-sm leading-relaxed opacity-90 [overflow-wrap:anywhere]">
                    {errors.general}
                  </p>
                  <div className="mt-2 text-xs">
                    <a
                      href="mailto:support@samadhan.com"
                      className="font-medium text-amber-900 underline hover:text-amber-950"
                    >
                      Contact Support &rarr;
                    </a>
                  </div>
                </div>
              </div>
            )}

            <div
              className={`-m-1 overflow-hidden ${
                animateHeight
                  ? "transition-[height] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none"
                  : ""
              }`}
              style={panelHeight !== undefined ? { height: `${panelHeight}px` } : undefined}
            >
              <div className="grid items-start">
                {/* Email + Password Login Panel */}
                <div
                  ref={emailPanelRef}
                  id="panel-email"
                  role="tabpanel"
                  aria-labelledby="tab-email"
                  aria-hidden={mode !== "email"}
                  inert={mode !== "email"}
                  className={`col-start-1 row-start-1 flex flex-col gap-5 p-1 transition-[opacity,transform] ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:translate-x-0 ${
                    mode === "email"
                      ? "duration-200 opacity-100 translate-x-0"
                      : "duration-[180ms] opacity-0 -translate-x-3 pointer-events-none"
                  }`}
                >
                  {/* Email */}
                  <div className="flex flex-col gap-2">
                    <label htmlFor="email" className="text-sm font-medium text-slate-900">
                      Email Address
                    </label>

                    <div className="relative">
                      <Mail className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />

                      <input
                        id="email"
                        name="email"
                        type="email"
                        autoComplete="email"
                        value={formData.email}
                        onChange={handleChange}
                        placeholder="name@company.com"
                        className={`w-full rounded-lg border ${
                          errors.email
                            ? "border-red-500 focus:ring-red-200"
                            : "border-slate-300 focus:border-primary focus:ring-primary"
                        } bg-white py-4 pl-12 pr-4 text-slate-900 placeholder:text-slate-400 shadow-sm transition-colors duration-150 focus:outline-none focus:ring-1`}
                      />
                    </div>
                    {errors.email && (
                      <p className="text-xs font-medium text-red-500 ml-1">{errors.email}</p>
                    )}
                  </div>

                  {/* Password */}
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="password" className="text-sm font-medium text-slate-900">
                        Password
                      </label>

                      <Link
                        href="/auth/forgot-password"
                        className="text-sm font-medium text-primary transition-colors hover:underline"
                      >
                        Forgot Password?
                      </Link>
                    </div>

                    <div className="relative">
                      <Lock className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />

                      <input
                        id="password"
                        name="password"
                        type={showPassword ? "text" : "password"}
                        autoComplete="current-password"
                        value={formData.password}
                        onChange={handleChange}
                        placeholder="••••••••"
                        className={`w-full rounded-lg border ${
                          errors.password
                            ? "border-red-500 focus:ring-red-200"
                            : "border-slate-300 focus:border-primary focus:ring-primary"
                        } bg-white py-4 pl-12 pr-12 text-slate-900 placeholder:text-slate-400 shadow-sm transition-colors duration-150 focus:outline-none focus:ring-1`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-400 transition-[color,transform] duration-150 hover:text-slate-600 focus:outline-none active:scale-95"
                        aria-label={showPassword ? "Hide password" : "Show password"}
                      >
                        {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                      </button>
                    </div>
                    {errors.password && (
                      <p className="text-xs font-medium text-red-500 ml-1">{errors.password}</p>
                    )}
                  </div>
                </div>

                {/* Phone-Only End-User Login Panel */}
                <div
                  ref={phonePanelRef}
                  id="panel-phone"
                  role="tabpanel"
                  aria-labelledby="tab-phone"
                  aria-hidden={mode !== "phone"}
                  inert={mode !== "phone"}
                  className={`col-start-1 row-start-1 flex flex-col gap-2 p-1 transition-[opacity,transform] ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:translate-x-0 ${
                    mode === "phone"
                      ? "duration-200 opacity-100 translate-x-0"
                      : "duration-[180ms] opacity-0 translate-x-3 pointer-events-none"
                  }`}
                >
                  <label htmlFor="phone" className="text-sm font-medium text-slate-900">
                    Registered Mobile Number
                  </label>

                  <div className="relative flex items-center">
                    <span className="pointer-events-none absolute left-3.5 flex items-center gap-1.5 border-r border-slate-200 pr-2.5 text-sm font-semibold text-slate-500 tabular-nums">
                      +91
                    </span>

                    <input
                      id="phone"
                      name="phone"
                      type="tel"
                      inputMode="numeric"
                      enterKeyHint="go"
                      autoComplete="tel-national"
                      maxLength={14}
                      value={formData.phone}
                      onChange={handleChange}
                      placeholder="98XXX XXX10"
                      className={`w-full rounded-lg border ${
                        errors.phone
                          ? "border-red-500 focus:ring-red-200"
                          : "border-slate-300 focus:border-primary focus:ring-primary"
                      } bg-white py-4 pl-16 pr-4 text-slate-900 tabular-nums placeholder:text-slate-400 shadow-sm transition-colors duration-150 focus:outline-none focus:ring-1`}
                    />
                  </div>
                  {errors.phone ? (
                    <p className="text-xs font-medium text-red-500 ml-1">{errors.phone}</p>
                  ) : (
                    <p className="text-xs text-slate-500 ml-1">
                      End-user login only — no password required.
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isLoading}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-brand-gradient px-6 py-4 text-xs font-semibold uppercase tracking-widest text-white shadow-lg shadow-ember/20 transition-[transform,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-brand-gradient-hover border-none active:scale-[0.97] disabled:opacity-70 disabled:cursor-not-allowed"
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {mode === "phone" ? "Verifying Number..." : "Signing In..."}
                </>
              ) : (
                <>
                  {mode === "phone" ? "Continue with Phone" : "Sign In to Dashboard"}
                  <ArrowRight className="h-4 w-4 shrink-0" />
                </>
              )}
            </button>
          </form>

          <div className="mt-8 text-center border-t border-slate-100 pt-6">
            <Link
              href="/guest/login"
              className="text-sm font-medium text-slate-600 hover:text-primary transition-colors"
            >
              Want to raise a ticket without an account?
              <br />
              <span className="text-primary underline underline-offset-4 font-semibold">
                Continue as Guest
              </span>
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
