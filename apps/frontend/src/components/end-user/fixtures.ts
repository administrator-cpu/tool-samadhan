import { DevDatasetMode, EndUserOverviewResponse, EndUserPaymentItem } from "./types";

const now = Date.now();
const daysFromNow = (days: number) => new Date(now + days * 24 * 60 * 60 * 1000).toISOString();
const hoursAgo = (hours: number) => new Date(now - hours * 60 * 60 * 1000).toISOString();

const DEMO_OVERVIEW: EndUserOverviewResponse = {
  profile: {
    subscriberId: "sub_9f8e7d6c5b4a",
    customerNumber: "BR-2026-04821",
    name: "Aarav Sharma",
    phone: "9876543210",
    alternatePhone: "9811122233",
    email: "aarav.sharma@example.com",
    address: "Flat 402, Green Park Residency, Sector 18, Gurugram, Haryana 122015",
    popArea: "Sector 18 POP",
    planName: "Fiber 200 Mbps Unlimited (Monthly)",
    planExpiry: daysFromNow(14),
    accountStatus: "Active",
    billingType: "Prepaid",
    resellerName: "FabFive Broadband — Gurugram West",
    nasName: "NAS-GGN-SEC18-02",
    pppoeUsername: "aarav.sec18@fabfive",
    staticIp: "103.24.118.42",
    macBinding: "A4:2B:8C:19:4F:0E",
    kycStatus: "Verified",
    maskedAadhaar: "XXXX-XXXX-4821",
    maskedPan: "XXXXX1234K",
    subscriberCreatedAt: "2024-06-15T09:30:00.000Z",
    lastSyncedAt: hoursAgo(1),
  },
  snapshot: {
    online: true,
    lastSession: {
      startedAt: hoursAgo(9),
      endedAt: null,
      durationSeconds: 32400,
      terminateCause: null,
      ipAddress: "103.24.118.42",
    },
    nasStatus: {
      status: "up",
      since: daysFromNow(-12),
      nasName: "NAS-GGN-SEC18-02",
    },
    openIncident: null,
    fetchedAt: new Date().toISOString(),
  },
  snapshotError: null,
};

const DEMO_PAYMENTS: EndUserPaymentItem[] = [
  {
    id: "rch_1001",
    type: "recharge",
    amount: 999,
    currency: "INR",
    status: "Paid",
    method: "UPI",
    gatewayReference: "pay_Q8x9LkM2nP4vR7",
    description: "Fiber 200 Mbps Unlimited — 30 Days",
    date: daysFromNow(-16),
  },
  {
    id: "inv_1001",
    type: "invoice",
    amount: 1178.82,
    currency: "INR",
    status: "Paid",
    method: "UPI",
    gatewayReference: "INV-2026-11-04821",
    description: "Monthly Broadband Invoice (incl. 18% GST)",
    date: daysFromNow(-16),
  },
  {
    id: "rcp_1001",
    type: "receipt",
    amount: 1178.82,
    currency: "INR",
    status: "Settled",
    method: "UPI",
    gatewayReference: "RCPT-2026-11-8890",
    description: "Payment Receipt — November Cycle",
    date: daysFromNow(-16),
  },
  {
    id: "wal_1001",
    type: "wallet",
    amount: 150,
    currency: "INR",
    status: "Credited",
    method: "Referral Bonus",
    gatewayReference: "WAL-CR-99210",
    description: "Subscriber referral credit",
    date: daysFromNow(-28),
  },
];

// Adversarial worst-case dataset grounded in break-ui/CATALOG.md
const WORST_OVERVIEW: EndUserOverviewResponse = {
  profile: {
    subscriberId: "9f8e7d6c-5b4a-4c3d-8e2f-1a0b9c8d7e6f",
    customerNumber: "BR-ENTERPRISE-NORTHWIND-HOLDINGS-2026-000098412",
    name: "Aleksandra Wiśniewska-Kowalczyk",
    phone: "9876543210",
    alternatePhone: null, // omitted optional field test
    email: "bartholomew.fitzgerald@northwind-industries-holdings.example.com",
    address:
      "Plot 42-B, Industrial Phase IV, Behind <script>alert(1)</script> &amp; Sub-Station,\nOpposite Northwind Logistics Park, Gurugram, Haryana 122015",
    popArea: "Benachrichtigungseinstellungen-POP-Cluster-North-09",
    planName: "Ultra Fiber Gigabit Symmetrical Business Unlimited + Dedicated Static IPv4 & Priority SLA Plan",
    planExpiry: daysFromNow(-12),
    accountStatus: "Suspended — Plan expired 12 days ago",
    billingType: "Postpaid / Corporate Consolidated",
    resellerName: "Christopher Alexander Montgomery III Broadband Services Pvt. Ltd.",
    nasName: "NAS-LONG-IDENTIFIER-BORDER-ROUTER-GGN-WEST-CLUSTER-04.example.test",
    pppoeUsername: "bartholomew.fitzgerald+fiber-enterprise-northwind-holdings-01@sub.region.example.co.uk",
    staticIp: null, // omitted optional field
    macBinding: "FF:EE:DD:CC:BB:AA",
    kycStatus: "Pending Re-verification",
    maskedAadhaar: "XXXX-XXXX-9999",
    maskedPan: null, // omitted optional field
    subscriberCreatedAt: "2019-12-31T23:30:00-08:00",
    lastSyncedAt: hoursAgo(0.01),
  },
  snapshot: {
    online: false,
    lastSession: {
      startedAt: hoursAgo(1310),
      endedAt: hoursAgo(26),
      durationSeconds: 1284 * 3600, // 1,284 hours -> should roll up to days
      terminateCause: "Lost-Carrier (PPPoE LCP Echo Timeout after 5 retries — fiber cut suspected)",
      ipAddress: "2401:4900:1c2b:884a:0000:0000:0000:0042",
    },
    nasStatus: {
      status: "likely_down",
      since: hoursAgo(3),
      nasName: "NAS-LONG-IDENTIFIER-BORDER-ROUTER-GGN-WEST-CLUSTER-04.example.test",
    },
    openIncident: {
      id: "INC-2026-994821-FIBER-BACKBONE",
      title: "Backbone fiber cut near Sector 18 POP affecting multiple residential & business links",
      status: "Investigating",
      startedAt: hoursAgo(3),
      eta: daysFromNow(0.25),
      message:
        "Field splicing crew dispatched to Sector 18 ring junction. Customers connected to NAS-GGN-WEST may experience complete loss of connectivity until splicing completes.",
    },
    fetchedAt: new Date().toISOString(),
  },
  snapshotError: null,
};

const WORST_PAYMENTS: EndUserPaymentItem[] = [
  {
    id: "worst_1",
    type: "invoice",
    amount: 12345678.9,
    currency: "INR",
    status: "Overdue 12 days",
    method: "NEFT / RTGS Corporate Bank Transfer",
    gatewayReference: "9f8e7d6c-5b4a-4c3d-8e2f-1a0b9c8d7e6f-razorpay-order-live-0001",
    description:
      "Annual Dedicated Leased Broadband & Managed Wi-Fi Invoice <script>alert(1)</script> — Consolidated Branch Billing",
    date: daysFromNow(-12),
  },
  {
    id: "worst_2",
    type: "wallet",
    amount: -42.5,
    currency: "INR",
    status: "Adjusted",
    method: "SLA Credit Reversal",
    gatewayReference: "WAL-ADJ-2026-LONG-REFERENCE-WITHOUT-SPACES-0009948213",
    description: "Prorated SLA credit adjustment",
    date: daysFromNow(-2),
  },
  {
    id: "worst_3",
    type: "recharge",
    amount: 0.1 + 0.2, // 0.30000000000000004 raw float test
    currency: "INR",
    status: "Paid",
    method: "UPI",
    gatewayReference: null,
    description: "J", // 1-char description
    date: "1970-01-01T00:00:00.000Z", // zero epoch test
  },
  {
    id: "worst_4",
    type: "receipt",
    amount: 0,
    currency: "INR",
    status: null,
    method: null,
    gatewayReference: "RCPT-ZERO-0001",
    description: null,
    date: null,
  },
];

const EMPTY_OVERVIEW: EndUserOverviewResponse = {
  profile: {
    subscriberId: "sub_empty",
    customerNumber: null,
    name: "Jo",
    phone: "9876543210",
    alternatePhone: null,
    email: null,
    address: null,
    popArea: null,
    planName: null,
    planExpiry: null,
    accountStatus: null,
    billingType: null,
    resellerName: null,
    nasName: null,
    pppoeUsername: null,
    staticIp: null,
    macBinding: null,
    kycStatus: null,
    maskedAadhaar: null,
    maskedPan: null,
    subscriberCreatedAt: null,
    lastSyncedAt: null,
  },
  snapshot: null,
  snapshotError: "Live connection status is temporarily unavailable.",
};

const ONE_PAYMENT: EndUserPaymentItem[] = [DEMO_PAYMENTS[0]];

let cachedHugePayments: EndUserPaymentItem[] | null = null;
function getHugePayments(): EndUserPaymentItem[] {
  if (cachedHugePayments) return cachedHugePayments;
  const types: EndUserPaymentItem["type"][] = ["recharge", "invoice", "receipt", "wallet"];
  const methods = ["UPI", "NetBanking", "Card", "Wallet", "AutoPay"];
  cachedHugePayments = Array.from({ length: 1284 }, (_, idx) => ({
    id: `txn_${1284 - idx}`,
    type: types[idx % types.length],
    amount: 499 + ((idx * 137) % 2500),
    currency: "INR",
    status: idx % 17 === 0 ? "Pending" : "Paid",
    method: methods[idx % methods.length],
    gatewayReference: `PAY-2026-${String(100000 + idx)}`,
    description: `Broadband Cycle #${1284 - idx}`,
    date: new Date(now - idx * 12 * 60 * 60 * 1000).toISOString(),
  }));
  return cachedHugePayments;
}

export function getDevFixture(mode: Exclude<DevDatasetMode, "live">): {
  overview: EndUserOverviewResponse;
  payments: EndUserPaymentItem[];
} {
  switch (mode) {
    case "demo":
      return { overview: DEMO_OVERVIEW, payments: DEMO_PAYMENTS };
    case "worst":
      return { overview: WORST_OVERVIEW, payments: WORST_PAYMENTS };
    case "empty":
      return { overview: EMPTY_OVERVIEW, payments: [] };
    case "one":
      return { overview: DEMO_OVERVIEW, payments: ONE_PAYMENT };
    case "huge":
      return { overview: DEMO_OVERVIEW, payments: getHugePayments() };
  }
}
