"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import Image from "next/image";
import { useAuthStore } from "@/store/useAuthStore";
import { formatRoleLabel } from "@/lib/roles";
import { toast } from "sonner";
import { api } from "@/lib/api";
import FAB5Logo from "@/assets/FAB5-logo.webp";
interface SidebarContentProps {
  collapsed: boolean;
  mobile: boolean;
  navItems: { label: string; icon: string; href: string }[];
  pathname: string;
  isMobileOpen: boolean;
  setIsMobileOpen: (open: boolean) => void;
  user: any;
  handleLogout: () => void;
}

const SidebarContent = ({ collapsed, mobile, navItems, pathname, setIsMobileOpen, user, handleLogout }: SidebarContentProps) => (
  <div
    className={`flex h-full flex-col overflow-y-auto overflow-x-hidden overscroll-contain max-md:[scrollbar-width:none] max-md:[&::-webkit-scrollbar]:hidden ${
      mobile
        ? "px-4 pt-[calc(0.75rem+env(safe-area-inset-top,0px))] pb-[calc(1rem+env(safe-area-inset-bottom,0px))]"
        : "p-4 md:p-6 lg:p-3"
    }`}
  >
    {/* Mobile Top-Right Close Button (above logo) */}
    {mobile && (
      <div className="flex w-full items-center justify-end shrink-0">
        <button
          type="button"
          onClick={() => setIsMobileOpen(false)}
          aria-label="Close navigation menu"
          className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 transition-[transform,background-color,color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-slate-100 hover:text-slate-800 active:scale-[0.95]"
        >
          <span className="material-symbols-outlined">close</span>
        </button>
      </div>
    )}

    {/* Logo */}
    <div className="flex flex-col items-center gap-0 shrink-0">
      <Image
        src={FAB5Logo}
        alt="Samadhan-Logo"
        width={100}
        height={100}
        className={`${
          mobile
            ? "mt-1 mb-5"
            : collapsed
            ? "mt-5 mb-5"
            : "mt-10 mb-10"
        } transition-all duration-300`}
      />
    </div>

    {/* Navigation */}
    <nav className={`flex flex-1 flex-col gap-1.5 shrink-0 ${mobile ? "my-2" : "my-4"}`}>
      {navItems.map((item) => {
        const isActive = pathname === item.href;
        return (
          <Link
            key={item.label}
            href={item.href}
            className={`group flex items-center gap-2.5 rounded-xl px-3 py-3 transition-[transform,background-color,color] duration-150 active:scale-[0.98] ${
              isActive ? "bg-indigo-50" : "hover:bg-slate-50 active:bg-slate-100"
            }`}
          >
            <div
              className={`transition-colors shrink-0 ${isActive ? "text-[#2513ec]" : "text-slate-500 group-hover:text-[#2513ec]"
                } flex items-center`}
            >
              <span className={`material-symbols-outlined block ${isActive ? "icon-active" : ""}`}>
                {item.icon}
              </span>
            </div>
            <p
              className={`${collapsed && !mobile ? "opacity-0 invisible w-0" : "opacity-100 visible w-auto"
                } text-sm leading-normal transition-all duration-300 whitespace-nowrap ${isActive ? "font-semibold text-[#2513ec]" : "font-medium text-slate-500 group-hover:text-slate-900"
                }`}
            >
              {item.label}
            </p>
          </Link>
        );
      })}
    </nav>

    {/* Profile Info & Logout */}
    <div className="mt-auto flex flex-col gap-3 border-t border-slate-100 pt-6 shrink-0 overflow-hidden">
      <Link
        href="/profile"
        className="group flex w-full items-center gap-3 rounded-lg px-1 py-3 transition-colors hover:bg-slate-50"
      >
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-indigo-600 overflow-hidden">
          {user?.profile_image ? (
            <Image src={user.profile_image} alt="Profile" width={50} height={50} className="object-cover" />
          ) : (
            <span className="material-symbols-outlined">person</span>
          )}
        </div>
        <div
          className={`${collapsed && !mobile ? "opacity-0 invisible w-0" : "opacity-100 visible w-auto"
            } flex flex-col min-w-0 transition-all duration-300`}
        >
          <span className="text-sm font-semibold text-slate-900 truncate">{user?.name}</span>
          <span className="text-xs font-medium text-slate-500 truncate uppercase">
            {formatRoleLabel(user?.role)}
          </span>
        </div>
      </Link>

      <button
        onClick={handleLogout}
        className="group flex w-full items-center gap-3 rounded-lg px-3 py-3 text-slate-500 transition-colors hover:bg-red-50 hover:text-red-600"
      >
        <span className="material-symbols-outlined shrink-0">logout</span>
        <span
          className={`${collapsed && !mobile ? "opacity-0 invisible w-0" : "opacity-100 visible w-auto"
            } text-sm font-medium transition-all duration-300`}
        >
          Sign Out
        </span>
      </button>
    </div>
  </div>
);

const SidebarNavbar = () => {
  const pathname = usePathname();
  const router = useRouter();
  const { user, clearAuth } = useAuthStore();
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);

  // Close mobile menu when path changes
  useEffect(() => {
    setIsMobileOpen(false);
  }, [pathname]);

  // Close mobile drawer on Escape
  useEffect(() => {
    if (!isMobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsMobileOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isMobileOpen]);

  const handleLogout = async () => {
    try {
      await api.post("/logout");
    } catch (err) {
      // Ignore
    } finally {
      clearAuth();
      toast.success("Logged out successfully");
      router.push("/");
    }
  };

  type NavItem = {
    label: string;
    icon: string;
    href: string;
  };

  const customerItems: NavItem[] = [
    { label: "Dashboard", icon: "home", href: "/customer" },
    { label: "Raise Ticket", icon: "report", href: "/customer/raise-new-ticket" },
    { label: "My Tickets", icon: "confirmation_number", href: "/customer/tickets" },
    { label: "My connection", icon: "cable", href: "/customer/my-connections" },
    { label: "Drishti", icon: "analytics", href: "/customer/drishti" },
    { label: "Guidelines", icon: "policy", href: "/customer/support-guidelines" },
    { label: "Profile", icon: "person", href: "/profile" },
  ];

  const endUserItems: NavItem[] = [
    { label: "Dashboard", icon: "home", href: "/customer" },
    { label: "Raise Ticket", icon: "report", href: "/customer/raise-new-ticket" },
    { label: "My Tickets", icon: "confirmation_number", href: "/customer/tickets" },
    { label: "My Internet", icon: "wifi", href: "/customer/my-internet" },
    { label: "Drishti", icon: "analytics", href: "/customer/drishti" },
    { label: "Guidelines", icon: "policy", href: "/customer/support-guidelines" },
    { label: "Profile", icon: "person", href: "/profile" },
  ];

  const employeeItems: NavItem[] = [
    { label: "Dashboard", icon: "dashboard", href: "/employee/support-agent" },
    { label: "All Tickets", icon: "list_alt", href: "/employee/support-agent/tickets" },
    { label: "Remote", icon: "bolt", href: "/employee/samadhan-desk" },
    { label: "Profile", icon: "person", href: "/profile" },
  ];

  const employeeAdminItems: NavItem[] = [
    { label: "Dashboard", icon: "dashboard", href: "/employee/admin" },
    { label: "All Tickets", icon: "list_alt", href: "/employee/admin/tickets" },
    { label: "Dristhi", icon: "analytics", href: "/employee/admin/drishti" },
    { label: "Remote", icon: "bolt", href: "/employee/samadhan-desk" },
    { label: "Staff", icon: "badge", href: "/employee/admin/staff" },
    { label: "Customers", icon: "groups", href: "/employee/admin/customers" },
    { label: "Connections", icon: "cable", href: "/employee/admin/connections" },
    { label: "Resolution Log", icon: "history_edu", href: "/employee/admin/reports/resolved" },
    // { label: "Profile", icon: "person", href: "/profile" },
  ];

  const salesItems: NavItem[] = [
    { label: "Dashboard", icon: "dashboard", href: "/employee/sales" },
    { label: "Raise Ticket", icon: "add_circle", href: "/employee/sales/raise-ticket" },
    { label: "All Tickets", icon: "list_alt", href: "/employee/sales/tickets" },
    { label: "Profile", icon: "person", href: "/profile" },
  ];

  const roleNavMap: Record<string, NavItem[]> = {
    USER: customerItems,
    END_USER: endUserItems,
    SUPPORT_AGENT: employeeItems,
    MANAGER: employeeItems,
    ADMIN: employeeAdminItems,
    SALES: salesItems,
  };

  const navItems = user?.role && roleNavMap[user.role] ? roleNavMap[user.role] : customerItems;

  return (
    <>
      {/* Mobile Hamburger Button (top-right, safe-area aware, 44px touch target) */}
      <div className="md:hidden fixed right-3 top-[calc(0.75rem+env(safe-area-inset-top,0px))] z-40">
        <button
          type="button"
          onClick={() => setIsMobileOpen(true)}
          aria-label="Open navigation menu"
          className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/95 backdrop-blur-sm border border-slate-200/90 text-slate-700 shadow-sm transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.95] active:bg-slate-100"
        >
          <span className="material-symbols-outlined">menu</span>
        </button>
      </div>

      {/* Mobile Sidebar (Drawer sliding from the left) */}
      <div
        aria-hidden={!isMobileOpen}
        className={`md:hidden fixed inset-0 z-50 transition-[visibility] duration-250 ${
          isMobileOpen ? "visible" : "invisible pointer-events-none"
        }`}
      >
        {/* Backdrop */}
        <div
          className={`absolute inset-0 bg-slate-900/40 backdrop-blur-sm transition-opacity duration-250 ${
            isMobileOpen ? "opacity-100" : "opacity-0"
          }`}
          onClick={() => setIsMobileOpen(false)}
        />
        {/* Panel */}
        <aside
          className={`absolute top-0 left-0 h-dvh w-[280px] max-w-[85vw] bg-white shadow-2xl transition-transform duration-250 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none ${
            isMobileOpen ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          <SidebarContent
            mobile={true}
            collapsed={false}
            navItems={navItems}
            pathname={pathname}
            isMobileOpen={isMobileOpen}
            setIsMobileOpen={setIsMobileOpen}
            user={user}
            handleLogout={handleLogout}
          />
        </aside>
      </div>

      {/* Desktop Sidebar (Persistent) */}
      <aside
        className={`hidden md:flex ${isCollapsed ? "w-[73px]" : "w-[200px]"
          } shrink-0 flex-col border-r border-slate-200 bg-white h-screen sticky top-0 transition-all duration-300 ease-in-out relative z-40`}
      >
        {/* Toggle Button */}
        <button
          onClick={() => setIsCollapsed(!isCollapsed)}
          className="absolute -right-4 top-25 flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 shadow-sm transition-transform hover:text-[#2513ec] z-10"
        >
          <span
            className={`material-symbols-outlined text-sm transition-transform duration-300 ${isCollapsed ? "rotate-180" : ""
              }`}
          >
            chevron_left
          </span>
        </button>
        <SidebarContent
          mobile={false}
          collapsed={isCollapsed}
          navItems={navItems}
          pathname={pathname}
          isMobileOpen={isMobileOpen}
          setIsMobileOpen={setIsMobileOpen}
          user={user}
          handleLogout={handleLogout}
        />
      </aside>
    </>
  );
};

export default SidebarNavbar;
