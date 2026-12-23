import React from "react";
import { CustomerDataProvider } from "@/components/customer/CustomerDataContext";
import { CustomerShell } from "@/components/customer/CustomerShell";

export default function CustomerLayout({ children }: { children: React.ReactNode }) {
  return (
    <CustomerDataProvider>
      <CustomerShell>{children}</CustomerShell>
    </CustomerDataProvider>
  );
}
