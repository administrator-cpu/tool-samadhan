import type { Metadata, Viewport } from "next";

import { Toaster } from "sonner";
import AppShell from "@/components/AppShell";
import GlobalAuthHandler from "@/components/GlobalAuthHandler";
import { SocketInitializer } from "@/components/SocketInitializer";

import "./globals.css";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Samadhan",
  description: "Support System Dashboard",
  icons: {
    icon: "/icon.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f6f8" },
    { media: "(prefers-color-scheme: dark)", color: "#0f172a" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={cn("h-full", "antialiased", "font-sans")}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Caveat:wght@400..700&family=Geist:wght@100..900&family=Outfit:wght@500;600;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="h-full">
        <Toaster
          position="bottom-right"
          richColors
          mobileOffset={{
            bottom: "calc(16px + env(safe-area-inset-bottom, 0px))",
            left: "12px",
            right: "12px",
          }}
        />
        <GlobalAuthHandler />
        <SocketInitializer />
        <AppShell>
          {children}
        </AppShell>
      </body>
    </html>
  );
}
