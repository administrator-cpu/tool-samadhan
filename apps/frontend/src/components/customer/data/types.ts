export interface CustomerAddressDetails {
  line1: string | null;
  line2: string | null;
  city: string | null;
  district: string | null;
  state: string | null;
  pincode: string | null;
}

export interface CustomerProfile {
  subscriberId: string;
  customerNumber: string | null;
  name: string;
  phone: string | null;
  alternatePhone: string | null;
  email: string | null;
  address: string | null;
  addressDetails?: CustomerAddressDetails | null;
  popArea: string | null;
  planId: string | null;
  planName: string | null;
  planDownloadMbps: number | null;
  planUploadMbps: number | null;
  planValidityDays: number | null;
  planExpiry: string | null;
  accountStatus: string | null;
  expired: boolean;
  connectionType: string | null;
  billingType: string | null;
  resellerId: string | null;
  resellerCode: string | null;
  resellerName: string | null;
  resellerPhone: string | null;
  resellerEmail: string | null;
  nasName: string | null;
  pppoeUsername: string | null;
  staticIp: string | null;
  macBinding: string | null;
  kycStatus: string | null;
  kycCafNo: string | null;
  maskedAadhaar: string | null;
  maskedPan: string | null;
  subscriberCreatedAt: string | null;
  lastSyncedAt: string | null;
}

export interface CustomerSnapshot {
  online: boolean | null;
  status?: string | null;
  expired?: boolean | null;
  expiresAt?: string | null;
  lastSession: {
    startedAt?: string | null;
    updatedAt?: string | null;
    endedAt?: string | null;
    stoppedAt?: string | null;
    durationSeconds?: number | null;
    terminateCause?: string | null;
    ipAddress?: string | null;
    framedIp?: string | null;
    mac?: string | null;
  } | null;
  nasStatus: {
    id?: string | null;
    status: "up" | "likely_down" | "unknown";
    since?: string | null;
    checkedAt?: string | null;
    nasName?: string | null;
    popName?: string | null;
    openSessions?: number | null;
  } | null;
  openIncident: {
    id: string;
    kind?: string | null;
    title?: string | null;
    status?: string | null;
    startedAt?: string | null;
    detectedAt?: string | null;
    resolvedAt?: string | null;
    affectedCount?: number | null;
    eta?: string | null;
    message?: string | null;
  } | null;
  cpe?: {
    online: boolean | null;
    lastInformAt: string | null;
    wifi: { ssid: string | null; clients: number | null } | null;
    opticalRxDbm: number | null;
  } | null;
  fetchedAt: string;
}

export interface CustomerOverview {
  profile: CustomerProfile;
  snapshot: CustomerSnapshot | null;
  snapshotError: string | null;
}

export interface CustomerDevice {
  mac: string | null;
  seenAt: string | null;
  online: boolean;
  source: string | null;
  refused: {
    mac: string | null;
    at: string | null;
    reason: string | null;
  } | null;
}

export interface CustomerWifiData {
  snapshot: CustomerSnapshot | null;
  device: CustomerDevice | null;
  opsEnabled: boolean;
}

export interface CustomerUsageDay {
  day: string;
  uploadBytes: number;
  downloadBytes: number;
  totalBytes: number;
  uploadGb: number;
  downloadGb: number;
  totalGb: number;
  sessionSecs: number;
}

export interface CustomerSessionItem {
  id: string;
  username: string | null;
  framedIp: string | null;
  mac: string | null;
  startedAt: string | null;
  updatedAt: string | null;
  stoppedAt: string | null;
  sessionSecs: number;
  uploadBytes: number;
  downloadBytes: number;
  uploadGb: number;
  downloadGb: number;
  totalGb: number;
  terminateCause: string | null;
  stale: boolean;
}

export interface CustomerUsageData {
  rangeDays: number;
  totalUsedGb: number;
  weeklyUsedGb: number;
  peakDay: CustomerUsageDay | null;
  cycle: {
    start: string | null;
    usedBytes: number;
    capBytes: number | null;
    usedGb: number;
    capGb: number | null;
    percentUsed: number | null;
    fupActive: boolean;
  } | null;
  days: CustomerUsageDay[];
  sessions: CustomerSessionItem[];
}

export interface CustomerPlanItem {
  id: string;
  name: string;
  description: string | null;
  downloadKbps: number;
  uploadKbps: number;
  downloadMbps: number;
  uploadMbps: number;
  dataCapBytes: number | null;
  dataCapGb: number | null;
  validityDays: number;
  pricePaise: number;
  priceInr: number;
  current: boolean;
}

export interface CustomerInvoiceItem {
  id: string;
  number: string;
  type: string | null;
  issueDate: string | null;
  dueDate: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  totalPaise: number;
  paidPaise: number;
  balancePaise: number;
  totalInr: number;
  paidInr: number;
  balanceInr: number;
  status: string | null;
}

export interface CustomerPaymentRecord {
  id: string;
  method: string | null;
  amountPaise: number;
  amountInr: number;
  status: string | null;
  receiptNo: string | null;
  gatewayPaymentId: string | null;
  capturedAt: string | null;
  createdAt: string | null;
}

export interface CustomerRechargeRecord {
  id: string;
  planName: string | null;
  channel: string | null;
  status: string | null;
  amountPaise: number;
  amountInr: number;
  taxPaise: number;
  rechargeDate: string | null;
  oldExpiresAt: string | null;
  newExpiresAt: string | null;
}

export interface CustomerBillsData {
  invoices: CustomerInvoiceItem[];
  payments: CustomerPaymentRecord[];
  recharges: CustomerRechargeRecord[];
  amountDuePaise: number;
  amountDueInr: number;
}

export interface CustomerKycDocument {
  id: string;
  kind: string;
  mimeType: string | null;
  sizeBytes: number | null;
  maskedNumber: string | null;
  createdAt: string | null;
}

export interface CustomerKycData {
  status: string | null;
  cafNo: string | null;
  aadhaar: string | null;
  documents: CustomerKycDocument[];
}

export interface CustomerTicketListItem {
  id: string;
  ticket_no: string;
  subject: string | null;
  status: string;
  created_at: string;
  updated_at: string;
  resolved_at?: string | null;
  rca?: string | null;
  rating?: number | null;
  rating_feedback?: string | null;
  circuit_description?: string | null;
  assigned_employee_name?: string | null;
  last_text?: string | null;
}

export type PortalDataMode = "live" | "demo";
