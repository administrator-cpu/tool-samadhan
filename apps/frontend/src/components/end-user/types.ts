export interface EndUserProfileData {
  subscriberId: string;
  customerNumber: string | null;
  name: string;
  phone: string | null;
  alternatePhone: string | null;
  email: string | null;
  address: string | null;
  popArea: string | null;
  planName: string | null;
  planExpiry: string | null;
  accountStatus: string | null;
  billingType: string | null;
  resellerName: string | null;
  nasName: string | null;
  pppoeUsername: string | null;
  staticIp: string | null;
  macBinding: string | null;
  kycStatus: string | null;
  maskedAadhaar: string | null;
  maskedPan: string | null;
  subscriberCreatedAt: string | null;
  lastSyncedAt: string | null;
}

export interface EndUserSnapshotData {
  online: boolean | null;
  lastSession: {
    startedAt?: string | null;
    endedAt?: string | null;
    durationSeconds?: number | null;
    terminateCause?: string | null;
    ipAddress?: string | null;
  } | null;
  nasStatus: {
    status: "up" | "likely_down" | "unknown";
    since?: string | null;
    nasName?: string | null;
  } | null;
  openIncident: {
    id: string;
    title?: string | null;
    status?: string | null;
    startedAt?: string | null;
    eta?: string | null;
    message?: string | null;
  } | null;
  fetchedAt: string;
}

export interface EndUserPaymentItem {
  id: string;
  type: "invoice" | "receipt" | "recharge" | "wallet";
  amount: number;
  currency: string;
  status: string | null;
  method: string | null;
  gatewayReference: string | null;
  description: string | null;
  date: string | null;
}

export interface EndUserOverviewResponse {
  profile: EndUserProfileData;
  snapshot: EndUserSnapshotData | null;
  snapshotError: string | null;
}

export type DevDatasetMode = "live" | "demo" | "worst" | "empty" | "one" | "huge";
