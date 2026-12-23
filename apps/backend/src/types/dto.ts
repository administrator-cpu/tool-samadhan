import { UserRole, TicketStatus, isCustomerRole } from './enums.js';
export { UserRole, TicketStatus, isCustomerRole };

export type {
  LoginInput as LoginDto,
  PhoneLoginInput as PhoneLoginDto,
  RegisterInput as CreateEmployeeDto,
  RegisterInput as CreateCustomerDto,
  UpdateProfileInput as UpdateProfileDto,
  ChangePasswordInput as ChangePasswordDto,
} from '../middleware/validators/user.validator.js';

export interface JwtPayload {
  userId: string;
  role: UserRole;
  email: string;
  jti?: string;
}

export interface EndUserSummary {
  subscriber_id: string;
  customer_number: string | null;
  pppoe_username: string | null;
  plan_name: string | null;
}

export interface AuthResult {
  user: {
    id: string;
    name: string;
    email: string | null;
    phone?: string | null;
    role: UserRole;
    must_change_password?: boolean;
    profile_image?: string | null;
    is_active?: boolean;
    endUserProfile?: EndUserSummary | null;
  };
  accessToken: string;
  refreshToken: string;
}

export interface EndUserSnapshot {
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
    status: 'up' | 'likely_down' | 'unknown';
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
    wifi: {
      ssid: string | null;
      clients: number | null;
    } | null;
    opticalRxDbm: number | null;
  } | null;
  fetchedAt: string;
}

export interface EndUserPaymentItem {
  id: string;
  type: 'invoice' | 'receipt' | 'recharge' | 'wallet';
  amount: number;
  currency: string;
  status: string | null;
  method: string | null;
  gatewayReference: string | null;
  description: string | null;
  date: string | null;
}

export interface EndUserDevice {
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

export interface EndUserUsageDay {
  day: string;
  uploadBytes: number;
  downloadBytes: number;
  totalBytes: number;
  uploadGb: number;
  downloadGb: number;
  totalGb: number;
  sessionSecs: number;
}

export interface EndUserSessionItem {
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

export interface EndUserUsageResponse {
  rangeDays: number;
  totalUsedGb: number;
  weeklyUsedGb: number;
  peakDay: EndUserUsageDay | null;
  cycle: {
    start: string | null;
    usedBytes: number;
    capBytes: number | null;
    usedGb: number;
    capGb: number | null;
    percentUsed: number | null;
    fupActive: boolean;
  } | null;
  days: EndUserUsageDay[];
  sessions: EndUserSessionItem[];
}

export interface EndUserPlanItem {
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

export interface EndUserInvoiceItem {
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

export interface EndUserPaymentRecord {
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

export interface EndUserRechargeRecord {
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

export interface EndUserBillsResponse {
  invoices: EndUserInvoiceItem[];
  payments: EndUserPaymentRecord[];
  recharges: EndUserRechargeRecord[];
  amountDuePaise: number;
  amountDueInr: number;
}

export interface EndUserKycDocument {
  id: string;
  kind: string;
  mimeType: string | null;
  sizeBytes: number | null;
  maskedNumber: string | null;
  createdAt: string | null;
}

export interface EndUserKycResponse {
  status: string | null;
  cafNo: string | null;
  aadhaar: string | null;
  documents: EndUserKycDocument[];
}

export interface EndUserResellerDetail {
  id: string;
  code: string | null;
  name: string | null;
  ownerName: string | null;
  phone: string | null;
  email: string | null;
  status: string | null;
}

export interface EndUserPaymentLinkResponse {
  id: string;
  linkUrl: string;
  amountPaise: number;
  amountInr: number;
  method: string | null;
  status: string | null;
  linkExpiresAt: string | null;
}

export interface PaginatedResponse<T> {
  data?: T[];
  tickets?: T[]; // Sometimes we use tickets key
  customers?: T[]; // Sometimes we use customers key
  employees?: T[];
  total?: number;
  pagination?: {
    total: number;
    pages: number;
    currentPage: number;
    limit: number;
  };
  page?: number;
  limit?: number;
  totalPages?: number;
}
