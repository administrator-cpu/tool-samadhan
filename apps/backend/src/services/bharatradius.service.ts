import crypto from 'node:crypto';
import { env } from '../config/environment.js';
import { redisConnection } from '../config/redis.js';
import { logger } from '../lib/logger.js';
import { inMemoryCache } from '../utils/cache.js';
import { AppError } from '../errors/AppError.js';
import { ErrorCodes } from '../errors/error-codes.js';
import {
  EndUserBillsResponse,
  EndUserDevice,
  EndUserInvoiceItem,
  EndUserKycResponse,
  EndUserPaymentItem,
  EndUserPaymentLinkResponse,
  EndUserPaymentRecord,
  EndUserPlanItem,
  EndUserRechargeRecord,
  EndUserResellerDetail,
  EndUserSessionItem,
  EndUserSnapshot,
  EndUserUsageDay,
  EndUserUsageResponse,
} from '../types/dto.js';

export interface StructuredSubscriberAddress {
  line1: string | null;
  line2: string | null;
  city: string | null;
  district: string | null;
  state: string | null;
  pincode: string | null;
}

export interface VerifiedSubscriberProfile {
  subscriber_id: string;
  tenant_id: string | null;
  customer_number: string | null;
  name: string;
  phone: string;
  alternate_phone: string | null;
  email: string | null;
  address: string | null;
  address_details?: StructuredSubscriberAddress | null;
  pop_area: string | null;
  latitude: string | null;
  longitude: string | null;
  plan_id?: string | null;
  plan_name: string | null;
  plan_download_kbps?: number | null;
  plan_upload_kbps?: number | null;
  plan_validity_days?: number | null;
  plan_expiry: Date | null;
  account_status: string | null;
  expired?: boolean | null;
  suspend_reason?: string | null;
  connection_type?: string | null;
  billing_type: string | null;
  reseller_id: string | null;
  reseller_code?: string | null;
  reseller_name: string | null;
  nas_name: string | null;
  pppoe_username: string | null;
  static_ip: string | null;
  mac_binding: string | null;
  kyc_status: string | null;
  kyc_caf_no?: string | null;
  masked_aadhaar: string | null;
  masked_pan: string | null;
  subscriber_created_at: Date | null;
}

export interface BharatRadiusActor {
  id: string;
  name: string;
}

const INTEGRATIONS_PREFIX = '/api/v1/integrations';
const REQUEST_TIMEOUT_MS = 10_000;
const PROFILE_TTL_SECONDS = 120;
const SNAPSHOT_TTL_SECONDS = 30;
const DEVICE_TTL_SECONDS = 60;
const USAGE_TTL_SECONDS = 300;
const PLANS_TTL_SECONDS = 600;
const BILLS_TTL_SECONDS = 60;
const RESELLER_TTL_SECONDS = 600;
const ACTION_COOLDOWN_SECONDS = 60;
const BYTES_PER_GB = 1024 ** 3;

// Single-flight coalescer: deduplicates concurrent identical upstream fetches within this process.
const inFlight = new Map<string, Promise<unknown>>();

export function bytesToGb(bytes: number | null | undefined): number {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return 0;
  return Math.round((bytes / BYTES_PER_GB) * 100) / 100;
}

export function paiseToInr(paise: number | null | undefined): number {
  if (paise === null || paise === undefined || !Number.isFinite(paise)) return 0;
  return Math.round(paise) / 100;
}

export function cleanDisplayAddress(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw
    .replace(/^[\s,-]+/, '')
    .replace(/\s*,\s*,+/g, ', ')
    .replace(/,\s*-(\d{6})/g, ', $1')
    .replace(/\s{2,}/g, ' ')
    .replace(/[,\s-]+$/, '')
    .trim();
  return cleaned.length > 0 ? cleaned : null;
}

/**
 * Normalizes an Indian mobile number to a canonical 10-digit string.
 */
export function normalizeIndianPhone(raw: string): string | null {
  const digits = String(raw ?? '').replace(/\D/g, '');
  let normalized = digits;
  if (normalized.length === 12 && normalized.startsWith('91')) {
    normalized = normalized.slice(2);
  } else if (normalized.length === 11 && normalized.startsWith('0')) {
    normalized = normalized.slice(1);
  }
  if (!/^[6-9]\d{9}$/.test(normalized)) {
    return null;
  }
  return normalized;
}

function asStringOrNull(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const s = String(value).trim();
  return s.length > 0 ? s : null;
}

function asDateOrNull(value: unknown): Date | null {
  if (!value) return null;
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? null : d;
}

function asIsoOrNull(value: unknown): string | null {
  const d = asDateOrNull(value);
  return d ? d.toISOString() : null;
}

function asNumberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function buildAuthHeaders(
  apiKey: string,
  opts?: { hasJsonBody?: boolean; actor?: BharatRadiusActor; idempotencyKey?: string; accept?: string }
): Record<string, string> {
  const headerName = env.bharatRadius.authHeader || 'Authorization';
  const headers: Record<string, string> = {
    Accept: opts?.accept ?? 'application/json',
  };
  if (opts?.hasJsonBody) {
    headers['Content-Type'] = 'application/json';
  }
  if (headerName.toLowerCase() === 'authorization') {
    headers.Authorization = `Bearer ${apiKey}`;
  } else {
    headers[headerName] = apiKey;
  }
  if (opts?.actor) {
    const safeActorId = opts.actor.id.replace(/[^\w.@:-]/g, '').slice(0, 64) || 'end-user';
    headers['X-Actor-Id'] = safeActorId;
    headers['X-Actor-Name'] = opts.actor.name.slice(0, 100) || 'Customer';
  }
  if (opts?.idempotencyKey) {
    headers['Idempotency-Key'] = opts.idempotencyKey;
  }
  return headers;
}

function extractBharatRadiusError(body: any): {
  code: string | null;
  message: string | null;
  requestId: string | null;
} {
  if (!body || typeof body !== 'object') {
    return { code: null, message: null, requestId: null };
  }
  const errObj = body.error && typeof body.error === 'object' ? body.error : body;
  return {
    code: asStringOrNull(errObj.code ?? (typeof body.error === 'string' ? body.error : null)),
    message: asStringOrNull(errObj.message ?? body.message),
    requestId: asStringOrNull(errObj.requestId ?? body.requestId),
  };
}

function stripTrailingDuplicateAddressSegments(
  rawLine: string | null,
  known: { city: string | null; district: string | null; state: string | null; pincode: string | null }
): string | null {
  const cleaned = cleanDisplayAddress(rawLine);
  if (!cleaned) return null;
  const redundant = new Set(
    ['india', known.city, known.district, known.state, known.pincode]
      .filter((v): v is string => Boolean(v))
      .map((v) => v.trim().toLowerCase())
  );
  const segments = cleaned
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  while (segments.length > 1 && redundant.has(segments[segments.length - 1].toLowerCase())) {
    segments.pop();
  }
  return segments.join(', ') || cleaned;
}

function formatAddress(rawAddress: unknown): {
  address: string | null;
  address_details: StructuredSubscriberAddress | null;
  pop_area: string | null;
  latitude: string | null;
  longitude: string | null;
} {
  if (!rawAddress) {
    return { address: null, address_details: null, pop_area: null, latitude: null, longitude: null };
  }
  if (typeof rawAddress === 'string') {
    return { address: cleanDisplayAddress(rawAddress), address_details: null, pop_area: null, latitude: null, longitude: null };
  }
  if (typeof rawAddress === 'object') {
    const addr = rawAddress as Record<string, unknown>;
    const city = cleanDisplayAddress(asStringOrNull(addr.city));
    const district = cleanDisplayAddress(asStringOrNull(addr.district));
    const state = cleanDisplayAddress(asStringOrNull(addr.state));
    const pincode = cleanDisplayAddress(asStringOrNull(addr.pincode ?? addr.postalCode ?? addr.zip));
    const line1Clean = cleanDisplayAddress(asStringOrNull(addr.line1));
    const line1Display = stripTrailingDuplicateAddressSegments(line1Clean, { city, district, state, pincode });
    const line2Display = cleanDisplayAddress(asStringOrNull(addr.line2));

    // Avoid duplicating city/state/pincode if line1 already contains them (common in migrated ISP data)
    const parts: string[] = [];
    const pushIfNew = (val: unknown) => {
      const s = cleanDisplayAddress(asStringOrNull(val));
      if (!s) return;
      const lower = s.toLowerCase();
      if (!parts.some((p) => p.toLowerCase().includes(lower))) {
        parts.push(s);
      }
    };
    if (line1Clean) parts.push(line1Clean);
    pushIfNew(addr.line2);
    pushIfNew(addr.street);
    pushIfNew(addr.area);
    pushIfNew(city);
    pushIfNew(district);
    pushIfNew(state);
    pushIfNew(pincode);

    const hasStructured = Boolean(line1Display || line2Display || city || district || state || pincode);
    const address_details: StructuredSubscriberAddress | null = hasStructured
      ? {
          line1: line1Display,
          line2: line2Display,
          city,
          district,
          state,
          pincode,
        }
      : null;

    const full =
      cleanDisplayAddress(asStringOrNull(addr.full ?? addr.formatted ?? addr.text)) ??
      (parts.length ? parts.join(', ') : null);
    return {
      address: full,
      address_details,
      pop_area: asStringOrNull(addr.pop ?? addr.popArea ?? addr.pop_area ?? addr.area ?? addr.city),
      latitude: asStringOrNull(addr.lat ?? addr.latitude),
      longitude: asStringOrNull(addr.lng ?? addr.lon ?? addr.longitude),
    };
  }
  return { address: null, address_details: null, pop_area: null, latitude: null, longitude: null };
}

/**
 * Redis-backed cache helper with graceful fallback to inMemoryCache + single-flight coalescing.
 */
async function cachedFetch<T>(
  cacheKey: string,
  ttlSeconds: number,
  forceRefresh: boolean,
  fetcher: () => Promise<T>
): Promise<T> {
  if (!forceRefresh) {
    if (redisConnection.status === 'ready') {
      try {
        const raw = await redisConnection.get(cacheKey);
        if (raw) return JSON.parse(raw) as T;
      } catch (err: any) {
        logger.debug('[BHARATRADIUS] Redis get failed; checking in-memory fallback', { err: err?.message });
      }
    }
    const mem = inMemoryCache.get<T>(cacheKey);
    if (mem !== undefined && mem !== null) return mem;
  }

  const inflightKey = forceRefresh ? `${cacheKey}:force` : cacheKey;
  const existing = inFlight.get(inflightKey) as Promise<T> | undefined;
  if (existing) return existing;

  const promise = (async () => {
    const result = await fetcher();
    inMemoryCache.set(cacheKey, result, ttlSeconds);
    if (redisConnection.status === 'ready') {
      redisConnection.set(cacheKey, JSON.stringify(result), 'EX', ttlSeconds).catch(() => {});
    }
    return result;
  })().finally(() => {
    inFlight.delete(inflightKey);
  });

  inFlight.set(inflightKey, promise);
  return promise;
}

async function invalidateCacheKeys(keys: string[]): Promise<void> {
  for (const key of keys) {
    inMemoryCache.delete(key);
  }
  if (redisConnection.status === 'ready' && keys.length > 0) {
    redisConnection.del(...keys).catch(() => {});
  }
}

async function enforceActionCooldown(key: string, cooldownSeconds: number): Promise<void> {
  if (redisConnection.status === 'ready') {
    try {
      const ok = await redisConnection.set(key, '1', 'EX', cooldownSeconds, 'NX');
      if (!ok) {
        const ttl = await redisConnection.ttl(key).catch(() => cooldownSeconds);
        throw new AppError(
          429,
          `Please wait ${Math.max(1, ttl)} seconds before trying this action again.`,
          ErrorCodes.VALIDATION_ERROR
        );
      }
      return;
    } catch (err) {
      if (err instanceof AppError) throw err;
    }
  }

  if (inMemoryCache.get<boolean>(key)) {
    throw new AppError(
      429,
      `Please wait ${cooldownSeconds} seconds before trying this action again.`,
      ErrorCodes.VALIDATION_ERROR
    );
  }
  inMemoryCache.set(key, true, cooldownSeconds);
}

/**
 * Maps a BharatRadius customer verify/profile payload into a safe, normalized Samadhan profile.
 * Matches live BharatRadius Part A schema (customerNo, popName, macLock, kyc.aadhaar, kyc.cafNo, plan speeds).
 */
export function normalizeSubscriberProfile(
  payload: any,
  fallbackPhone: string
): VerifiedSubscriberProfile | null {
  if (!payload || typeof payload !== 'object') return null;

  if ('match' in payload && (payload.match === null || payload.match === undefined)) {
    return null;
  }

  const root =
    payload.match ??
    payload.data?.match ??
    payload.data?.subscriber ??
    payload.data?.customer ??
    payload.data ??
    payload.subscriber ??
    payload.customer ??
    payload;
  if (!root || typeof root !== 'object') return null;

  if (payload.found === false || payload.matched === false || root.found === false) {
    return null;
  }

  const subscriberId = asStringOrNull(root.subscriberId ?? root.subscriber_id ?? root.id ?? root._id);
  if (!subscriberId) return null;

  const addrObj = formatAddress(root.address);
  const locationObj = typeof root.location === 'object' && root.location !== null ? root.location : null;
  const planObj = typeof root.plan === 'object' && root.plan !== null ? root.plan : null;
  const resellerObj = typeof root.reseller === 'object' && root.reseller !== null ? root.reseller : null;
  const kycObj = typeof root.kyc === 'object' && root.kyc !== null ? root.kyc : null;
  const nasObj = typeof root.nas === 'object' && root.nas !== null ? root.nas : null;

  const phone = normalizeIndianPhone(String(root.phone ?? root.mobile ?? fallbackPhone)) ?? fallbackPhone;
  const emailRaw = asStringOrNull(root.email);

  return {
    subscriber_id: subscriberId,
    tenant_id: asStringOrNull(root.tenantId ?? root.tenant_id),
    customer_number: asStringOrNull(
      root.customerNo ?? root.customerNumber ?? root.customer_number ?? root.accountNumber ?? root.account_number
    ),
    name: asStringOrNull(root.name ?? root.fullName ?? root.full_name) ?? `Subscriber ${phone.slice(-4)}`,
    phone,
    alternate_phone: asStringOrNull(root.altPhone ?? root.alternatePhone ?? root.alternate_phone),
    email: emailRaw ? emailRaw.toLowerCase() : null,
    address: addrObj.address,
    address_details: addrObj.address_details,
    pop_area: asStringOrNull(root.popName ?? root.popArea ?? root.pop_area ?? root.pop) ?? addrObj.pop_area,
    latitude: asStringOrNull(root.lat ?? root.latitude ?? locationObj?.lat ?? locationObj?.latitude) ?? addrObj.latitude,
    longitude: asStringOrNull(root.lng ?? root.longitude ?? locationObj?.lng ?? locationObj?.lon ?? locationObj?.longitude) ?? addrObj.longitude,
    plan_id: asStringOrNull(planObj?.id ?? root.planId),
    plan_name: asStringOrNull(
      planObj?.name ?? root.planName ?? root.plan_name ?? (typeof root.plan === 'string' ? root.plan : null)
    ),
    plan_download_kbps: asNumberOrNull(planObj?.downloadKbps),
    plan_upload_kbps: asNumberOrNull(planObj?.uploadKbps),
    plan_validity_days: asNumberOrNull(planObj?.validityDays),
    plan_expiry: asDateOrNull(
      root.expiresAt ?? root.expiry ?? root.planExpiry ?? root.plan_expiry ?? planObj?.expiry ?? planObj?.expiresAt
    ),
    account_status: asStringOrNull(root.status ?? root.accountStatus ?? root.account_status),
    expired: typeof root.expired === 'boolean' ? root.expired : null,
    suspend_reason: asStringOrNull(root.suspendReason ?? root.suspend_reason),
    connection_type: asStringOrNull(root.connectionType ?? root.connection_type),
    billing_type: asStringOrNull(root.billingType ?? root.billing_type),
    reseller_id: asStringOrNull(resellerObj?.id ?? root.resellerId ?? root.reseller_id),
    reseller_code: asStringOrNull(resellerObj?.code),
    reseller_name: asStringOrNull(resellerObj?.name ?? root.resellerName ?? root.reseller_name),
    nas_name: asStringOrNull(nasObj?.name ?? root.nasName ?? root.nas_name),
    pppoe_username: asStringOrNull(root.username ?? root.pppoeUsername ?? root.pppoe_username),
    static_ip: asStringOrNull(root.staticIp ?? root.static_ip),
    mac_binding: asStringOrNull(root.macLock ?? root.macBinding ?? root.mac_binding ?? root.macAddress),
    kyc_status: asStringOrNull(kycObj?.status ?? root.kycStatus ?? root.kyc_status),
    kyc_caf_no: asStringOrNull(kycObj?.cafNo ?? root.cafNo),
    masked_aadhaar: asStringOrNull(
      kycObj?.aadhaar ?? kycObj?.maskedAadhaar ?? kycObj?.aadhaarMasked ?? root.maskedAadhaar ?? root.masked_aadhaar
    ),
    masked_pan: asStringOrNull(
      kycObj?.maskedPan ?? kycObj?.panMasked ?? root.maskedPan ?? root.masked_pan
    ),
    subscriber_created_at: asDateOrNull(root.createdAt ?? root.created_at ?? root.createdDate),
  };
}

/**
 * Rehydrates Date fields after Redis JSON.parse(JSON.stringify(...)) deserialization
 * so callers always receive genuine Date | null instances.
 */
export function rehydrateSubscriberProfile(
  profile: VerifiedSubscriberProfile | null
): VerifiedSubscriberProfile | null {
  if (!profile) return null;
  return {
    ...profile,
    plan_expiry: asDateOrNull(profile.plan_expiry),
    subscriber_created_at: asDateOrNull(profile.subscriber_created_at),
  };
}

/**
 * Sanitizes a BharatRadius snapshot response for End-User consumption.
 * Explicitly strips staff-only fields (rejects, nas.ip, lastSession.nasIp, pppoePassword).
 */
export function sanitizeEndUserSnapshot(payload: any): EndUserSnapshot {
  const root = payload?.data ?? payload ?? {};

  const lastSessionRaw = root.lastSession ?? root.last_session ?? root.session ?? null;
  const startedIso = asIsoOrNull(
    lastSessionRaw?.startedAt ?? lastSessionRaw?.started_at ?? lastSessionRaw?.startTime ?? lastSessionRaw?.acctStartTime
  );
  const stoppedIso = asIsoOrNull(
    lastSessionRaw?.stoppedAt ?? lastSessionRaw?.endedAt ?? lastSessionRaw?.ended_at ?? lastSessionRaw?.stopTime ?? lastSessionRaw?.acctStopTime
  );
  const explicitDuration = asNumberOrNull(
    lastSessionRaw?.durationSeconds ?? lastSessionRaw?.duration_seconds ?? lastSessionRaw?.sessionSecs ?? lastSessionRaw?.sessionTime
  );
  const computedDuration =
    explicitDuration ??
    (startedIso
      ? Math.max(0, Math.floor(((stoppedIso ? new Date(stoppedIso).getTime() : Date.now()) - new Date(startedIso).getTime()) / 1000))
      : null);

  const ip = asStringOrNull(
    lastSessionRaw?.framedIp ?? lastSessionRaw?.ipAddress ?? lastSessionRaw?.framedIpAddress ?? lastSessionRaw?.ip
  );

  const lastSession =
    lastSessionRaw && typeof lastSessionRaw === 'object'
      ? {
          startedAt: startedIso,
          updatedAt: asIsoOrNull(lastSessionRaw.updatedAt),
          endedAt: stoppedIso,
          stoppedAt: stoppedIso,
          durationSeconds: computedDuration,
          terminateCause: asStringOrNull(
            lastSessionRaw.terminateCause ?? lastSessionRaw.terminate_cause ?? lastSessionRaw.acctTerminateCause
          ),
          ipAddress: ip,
          framedIp: ip,
          mac: asStringOrNull(lastSessionRaw.mac),
        }
      : null;

  const nasRaw = root.nas ?? root.nasStatus ?? root.nas_status ?? null;
  let nasStatus: EndUserSnapshot['nasStatus'] = null;
  if (typeof nasRaw === 'string') {
    const normalized = nasRaw.toLowerCase();
    nasStatus = {
      status: normalized === 'up' || normalized === 'likely_down' ? normalized : 'unknown',
      since: asIsoOrNull(root.nasStatusSince ?? root.nas_since),
      nasName: asStringOrNull(root.nasName ?? root.nas_name),
      popName: null,
      openSessions: null,
    };
  } else if (nasRaw && typeof nasRaw === 'object') {
    const rawState = String(nasRaw.status ?? nasRaw.state ?? 'unknown').toLowerCase();
    nasStatus = {
      id: asStringOrNull(nasRaw.id),
      status: rawState === 'up' || rawState === 'likely_down' ? rawState : 'unknown',
      since: asIsoOrNull(nasRaw.since ?? nasRaw.updatedAt),
      checkedAt: asIsoOrNull(nasRaw.checkedAt),
      nasName: asStringOrNull(nasRaw.name ?? nasRaw.nasName ?? root.nasName),
      popName: asStringOrNull(nasRaw.popName ?? nasRaw.pop_name),
      openSessions: asNumberOrNull(nasRaw.openSessions),
    };
  }

  const incidentRaw = root.incident ?? root.openIncident ?? root.open_incident ?? null;
  const openIncident =
    incidentRaw && typeof incidentRaw === 'object'
      ? {
          id: asStringOrNull(incidentRaw.id ?? incidentRaw.incidentId) ?? 'incident',
          kind: asStringOrNull(incidentRaw.kind),
          title: asStringOrNull(incidentRaw.title ?? incidentRaw.summary),
          status: asStringOrNull(incidentRaw.status),
          startedAt: asIsoOrNull(
            incidentRaw.startedAt ?? incidentRaw.started_at ?? incidentRaw.openedAt ?? incidentRaw.createdAt
          ),
          detectedAt: asIsoOrNull(incidentRaw.detectedAt),
          resolvedAt: asIsoOrNull(incidentRaw.resolvedAt),
          affectedCount: asNumberOrNull(incidentRaw.affectedCount),
          eta: asIsoOrNull(incidentRaw.eta ?? incidentRaw.estimatedResolutionAt),
          message: asStringOrNull(incidentRaw.message ?? incidentRaw.description),
        }
      : null;

  const cpeRaw = root.cpe && typeof root.cpe === 'object' ? root.cpe : null;
  const cpe = cpeRaw
    ? {
        online: typeof cpeRaw.online === 'boolean' ? cpeRaw.online : null,
        lastInformAt: asIsoOrNull(cpeRaw.lastInformAt),
        wifi:
          cpeRaw.wifi && typeof cpeRaw.wifi === 'object'
            ? {
                ssid: asStringOrNull(cpeRaw.wifi.ssid),
                clients: asNumberOrNull(cpeRaw.wifi.clients),
              }
            : null,
        opticalRxDbm: asNumberOrNull(cpeRaw.opticalRxDbm),
      }
    : null;

  const onlineRaw = root.online ?? root.isOnline ?? root.is_online;
  const online = typeof onlineRaw === 'boolean' ? onlineRaw : null;

  return {
    online,
    status: asStringOrNull(root.status),
    expired: typeof root.expired === 'boolean' ? root.expired : null,
    expiresAt: asIsoOrNull(root.expiresAt),
    lastSession,
    nasStatus,
    openIncident,
    cpe,
    fetchedAt: asIsoOrNull(root.at) ?? new Date().toISOString(),
  };
}

/**
 * Legacy flat payment normalizer (kept for mobile app & /end-user/payments compatibility).
 * Fixed to handle BharatRadius integer paise fields (totalPaise, amountPaise, customerPricePaise).
 */
export function normalizeEndUserPayments(payload: any): EndUserPaymentItem[] {
  const root = payload?.data ?? payload ?? {};
  const items: EndUserPaymentItem[] = [];

  const pushRows = (rows: unknown, defaultType: EndUserPaymentItem['type']) => {
    if (!Array.isArray(rows)) return;
    rows.forEach((row: any, idx: number) => {
      if (!row || typeof row !== 'object') return;
      const rawType = String(row.type ?? defaultType).toLowerCase();
      const type: EndUserPaymentItem['type'] =
        rawType.includes('invoice') ? 'invoice'
        : rawType.includes('receipt') ? 'receipt'
        : rawType.includes('wallet') ? 'wallet'
        : 'recharge';

      const paiseVal = asNumberOrNull(row.totalPaise ?? row.amountPaise ?? row.customerPricePaise);
      const amount =
        paiseVal !== null
          ? paiseToInr(paiseVal)
          : (asNumberOrNull(row.amount ?? row.total ?? row.netAmount) ?? 0);

      const planLabel = typeof row.plan === 'object' ? row.plan?.name : row.plan;
      items.push({
        id:
          asStringOrNull(row.id ?? row.number ?? row.invoiceNumber ?? row.receiptNo ?? row.receiptNumber ?? row.reference) ??
          `${defaultType}-${idx}`,
        type,
        amount,
        currency: asStringOrNull(row.currency) ?? 'INR',
        status: asStringOrNull(row.status),
        method: asStringOrNull(row.gatewayMethod ?? row.method ?? row.channel ?? row.paymentMethod ?? row.mode),
        gatewayReference: asStringOrNull(
          row.gatewayPaymentId ?? row.receiptNo ?? row.number ?? row.gatewayReference ?? row.transactionId ?? row.utr
        ),
        description: asStringOrNull(row.description ?? planLabel ?? row.planName ?? row.number ?? row.narration),
        date: asIsoOrNull(
          row.capturedAt ?? row.rechargeDate ?? row.issueDate ?? row.date ?? row.paidAt ?? row.createdAt ?? row.timestamp
        ),
      });
    });
  };

  if (Array.isArray(root)) {
    pushRows(root, 'recharge');
  } else {
    pushRows(root.payments ?? root.transactions ?? root.items, 'receipt');
    pushRows(root.recharges, 'recharge');
    pushRows(root.invoices, 'invoice');
    pushRows(root.receipts, 'receipt');
    pushRows(root.walletTransactions ?? root.wallet_transactions, 'wallet');
  }

  items.sort((a, b) => {
    const ta = a.date ? new Date(a.date).getTime() : 0;
    const tb = b.date ? new Date(b.date).getTime() : 0;
    return tb - ta;
  });

  return items;
}

export function normalizeUsageAndSessions(
  usagePayload: any,
  sessionsPayload: any,
  rangeDays: number
): EndUserUsageResponse {
  const rawDays = Array.isArray(usagePayload?.days) ? usagePayload.days : [];
  const days: EndUserUsageDay[] = rawDays
    .map((d: any) => {
      const uploadBytes = asNumberOrNull(d.uploadBytes) ?? 0;
      const downloadBytes = asNumberOrNull(d.downloadBytes) ?? 0;
      const totalBytes = uploadBytes + downloadBytes;
      return {
        day: String(d.day ?? ''),
        uploadBytes,
        downloadBytes,
        totalBytes,
        uploadGb: bytesToGb(uploadBytes),
        downloadGb: bytesToGb(downloadBytes),
        totalGb: bytesToGb(totalBytes),
        sessionSecs: asNumberOrNull(d.sessionSecs) ?? 0,
      };
    })
    .filter((d: EndUserUsageDay) => d.day.length > 0)
    .sort((a: EndUserUsageDay, b: EndUserUsageDay) => a.day.localeCompare(b.day));

  const slicedDays = days.slice(-rangeDays);
  const totalBytes = slicedDays.reduce((acc, d) => acc + d.totalBytes, 0);
  const weeklyBytes = days.slice(-7).reduce((acc, d) => acc + d.totalBytes, 0);
  const peakDay =
    slicedDays.length > 0
      ? slicedDays.reduce((best, cur) => (cur.totalBytes > best.totalBytes ? cur : best), slicedDays[0])
      : null;

  const rawCycle = usagePayload?.cycle && typeof usagePayload.cycle === 'object' ? usagePayload.cycle : null;
  let cycle: EndUserUsageResponse['cycle'] = null;
  if (rawCycle) {
    const usedBytes = asNumberOrNull(rawCycle.usedBytes) ?? 0;
    const capBytes = asNumberOrNull(rawCycle.capBytes);
    cycle = {
      start: asStringOrNull(rawCycle.start),
      usedBytes,
      capBytes,
      usedGb: bytesToGb(usedBytes),
      capGb: capBytes ? bytesToGb(capBytes) : null,
      percentUsed: capBytes && capBytes > 0 ? Math.min(100, Math.round((usedBytes / capBytes) * 1000) / 10) : null,
      fupActive: Boolean(rawCycle.fupActive),
    };
  }

  const rawSessions = Array.isArray(sessionsPayload?.items) ? sessionsPayload.items : [];
  const sessions: EndUserSessionItem[] = rawSessions.map((s: any, idx: number) => {
    const uploadBytes = asNumberOrNull(s.uploadBytes) ?? 0;
    const downloadBytes = asNumberOrNull(s.downloadBytes) ?? 0;
    return {
      id: asStringOrNull(s.id) ?? `session-${idx}`,
      username: asStringOrNull(s.username),
      framedIp: asStringOrNull(s.framedIp),
      mac: asStringOrNull(s.mac),
      startedAt: asIsoOrNull(s.startedAt),
      updatedAt: asIsoOrNull(s.updatedAt),
      stoppedAt: asIsoOrNull(s.stoppedAt),
      sessionSecs: asNumberOrNull(s.sessionSecs) ?? 0,
      uploadBytes,
      downloadBytes,
      uploadGb: bytesToGb(uploadBytes),
      downloadGb: bytesToGb(downloadBytes),
      totalGb: bytesToGb(uploadBytes + downloadBytes),
      terminateCause: asStringOrNull(s.terminateCause),
      stale: Boolean(s.stale),
    };
  });

  return {
    rangeDays,
    totalUsedGb: bytesToGb(totalBytes),
    weeklyUsedGb: bytesToGb(weeklyBytes),
    peakDay,
    cycle,
    days: slicedDays,
    sessions,
  };
}

export function sortPlansForCustomer(plans: EndUserPlanItem[]): EndUserPlanItem[] {
  const current = plans.find((p) => p.current);
  const currentSpeed = current?.downloadMbps ?? 0;

  return [...plans].sort((a, b) => {
    if (a.current !== b.current) return a.current ? -1 : 1;

    if (current) {
      const aUpgrade = a.downloadMbps > currentSpeed;
      const bUpgrade = b.downloadMbps > currentSpeed;
      if (aUpgrade !== bUpgrade) return aUpgrade ? -1 : 1;

      if (aUpgrade && bUpgrade) {
        if (a.downloadMbps !== b.downloadMbps) return a.downloadMbps - b.downloadMbps;
      } else if (a.downloadMbps !== b.downloadMbps) {
        return b.downloadMbps - a.downloadMbps;
      }
    } else if (a.downloadMbps !== b.downloadMbps) {
      return a.downloadMbps - b.downloadMbps;
    }

    if (a.validityDays !== b.validityDays) return a.validityDays - b.validityDays;
    return a.pricePaise - b.pricePaise;
  });
}

export function normalizePlans(payload: any): EndUserPlanItem[] {
  const rows = Array.isArray(payload?.items) ? payload.items : [];
  const normalized = rows
    .map((p: any) => {
      const downloadKbps = asNumberOrNull(p.downloadKbps) ?? 0;
      const uploadKbps = asNumberOrNull(p.uploadKbps) ?? downloadKbps;
      const pricePaise = asNumberOrNull(p.pricePaise) ?? 0;
      const dataCapBytes = asNumberOrNull(p.dataCapBytes);
      return {
        id: asStringOrNull(p.id) ?? '',
        name: asStringOrNull(p.name) ?? 'Fiber Plan',
        description: asStringOrNull(p.description),
        downloadKbps,
        uploadKbps,
        downloadMbps: Math.round(downloadKbps / 1000),
        uploadMbps: Math.round(uploadKbps / 1000),
        dataCapBytes,
        dataCapGb: dataCapBytes ? bytesToGb(dataCapBytes) : null,
        validityDays: asNumberOrNull(p.validityDays) ?? 30,
        pricePaise,
        priceInr: paiseToInr(pricePaise),
        current: Boolean(p.current),
      };
    })
    .filter((p: EndUserPlanItem) => p.id.length > 0);
  return sortPlansForCustomer(normalized);
}

export function normalizeBills(
  invoicesPayload: any,
  paymentsPayload: any,
  rechargesPayload: any
): EndUserBillsResponse {
  const rawInvoices = Array.isArray(invoicesPayload?.items)
    ? invoicesPayload.items
    : Array.isArray(invoicesPayload?.invoices)
      ? invoicesPayload.invoices
      : [];

  const invoices: EndUserInvoiceItem[] = rawInvoices.map((inv: any, idx: number) => {
    const totalPaise = asNumberOrNull(inv.totalPaise) ?? 0;
    const paidPaise = asNumberOrNull(inv.paidPaise) ?? 0;
    const balancePaise = asNumberOrNull(inv.balancePaise) ?? Math.max(0, totalPaise - paidPaise);
    return {
      id: asStringOrNull(inv.id) ?? `inv-${idx}`,
      number: asStringOrNull(inv.number) ?? `INV-${idx + 1}`,
      type: asStringOrNull(inv.type),
      issueDate: asStringOrNull(inv.issueDate),
      dueDate: asStringOrNull(inv.dueDate),
      periodStart: asStringOrNull(inv.periodStart),
      periodEnd: asStringOrNull(inv.periodEnd),
      totalPaise,
      paidPaise,
      balancePaise,
      totalInr: paiseToInr(totalPaise),
      paidInr: paiseToInr(paidPaise),
      balanceInr: paiseToInr(balancePaise),
      status: asStringOrNull(inv.status),
    };
  });

  const rawPayments = Array.isArray(paymentsPayload?.items)
    ? paymentsPayload.items
    : Array.isArray(paymentsPayload?.payments)
      ? paymentsPayload.payments
      : [];

  const payments: EndUserPaymentRecord[] = rawPayments.map((p: any, idx: number) => {
    const amountPaise = asNumberOrNull(p.amountPaise) ?? 0;
    return {
      id: asStringOrNull(p.id) ?? `pay-${idx}`,
      method: asStringOrNull(p.gatewayMethod ?? p.method),
      amountPaise,
      amountInr: paiseToInr(amountPaise),
      status: asStringOrNull(p.status),
      receiptNo: asStringOrNull(p.receiptNo),
      gatewayPaymentId: asStringOrNull(p.gatewayPaymentId),
      capturedAt: asIsoOrNull(p.capturedAt),
      createdAt: asIsoOrNull(p.createdAt),
    };
  });

  const rawRecharges = Array.isArray(rechargesPayload?.items)
    ? rechargesPayload.items
    : Array.isArray(rechargesPayload?.recharges)
      ? rechargesPayload.recharges
      : [];

  const recharges: EndUserRechargeRecord[] = rawRecharges.map((r: any, idx: number) => {
    const amountPaise = asNumberOrNull(r.customerPricePaise ?? r.amountPaise) ?? 0;
    const planName = typeof r.plan === 'object' ? asStringOrNull(r.plan?.name) : asStringOrNull(r.plan);
    return {
      id: asStringOrNull(r.id) ?? `rch-${idx}`,
      planName,
      channel: asStringOrNull(r.channel),
      status: asStringOrNull(r.status),
      amountPaise,
      amountInr: paiseToInr(amountPaise),
      taxPaise: asNumberOrNull(r.taxPaise) ?? 0,
      rechargeDate: asStringOrNull(r.rechargeDate ?? r.createdAt),
      oldExpiresAt: asIsoOrNull(r.oldExpiresAt),
      newExpiresAt: asIsoOrNull(r.newExpiresAt),
    };
  });

  const amountDuePaise = invoices.reduce((acc, inv) => {
    const status = (inv.status ?? '').toLowerCase();
    if (status === 'paid' || status === 'cancelled') return acc;
    return acc + Math.max(0, inv.balancePaise);
  }, 0);

  return {
    invoices,
    payments,
    recharges,
    amountDuePaise,
    amountDueInr: paiseToInr(amountDuePaise),
  };
}

export class BharatRadiusService {
  private static ensureKey(scope: 'customer' | 'staff' | 'ops'): string {
    if (!env.bharatRadius.baseUrl) {
      throw new AppError(
        503,
        'Subscriber service is not configured. Please contact support.',
        ErrorCodes.INTERNAL_ERROR
      );
    }

    if (scope === 'ops') {
      if (!env.bharatRadius.opsKey) {
        throw new AppError(
          503,
          'Self-service line actions are being enabled for your area. Please contact support if you need a reset.',
          ErrorCodes.INTERNAL_ERROR
        );
      }
      return env.bharatRadius.opsKey;
    }

    const apiKey =
      scope === 'staff'
        ? env.bharatRadius.staffKey || env.bharatRadius.customerKey
        : env.bharatRadius.customerKey;

    if (!apiKey) {
      throw new AppError(
        503,
        'Subscriber service is not configured. Please contact support.',
        ErrorCodes.INTERNAL_ERROR
      );
    }

    return apiKey;
  }

  private static async requestJson(
    scope: 'customer' | 'staff' | 'ops',
    method: 'GET' | 'POST',
    relativePath: string,
    opts?: { body?: Record<string, unknown>; actor?: BharatRadiusActor; idempotencyKey?: string; friendlyError?: string }
  ): Promise<any> {
    const apiKey = this.ensureKey(scope);
    const url = `${env.bharatRadius.baseUrl}${INTEGRATIONS_PREFIX}${relativePath}`;

    let response: Response;
    try {
      response = await fetch(url, {
        method,
        headers: buildAuthHeaders(apiKey, {
          hasJsonBody: Boolean(opts?.body),
          actor: opts?.actor,
          idempotencyKey: opts?.idempotencyKey,
        }),
        body: opts?.body ? JSON.stringify(opts.body) : undefined,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (err: any) {
      logger.error('[BHARATRADIUS] Network error', { err: err?.message, path: relativePath });
      throw new AppError(
        502,
        opts?.friendlyError ?? 'Unable to reach your broadband account right now. Please try again shortly.',
        ErrorCodes.INTERNAL_ERROR
      );
    }

    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      const errInfo = extractBharatRadiusError(body);
      logger.warn('[BHARATRADIUS] Upstream error', {
        status: response.status,
        path: relativePath,
        ...errInfo,
      });
      if (response.status === 429) {
        throw new AppError(
          429,
          'Too many requests right now. Please wait a moment and try again.',
          ErrorCodes.VALIDATION_ERROR
        );
      }
      if (response.status === 409 && errInfo.code === 'GATEWAY_ERROR') {
        throw new AppError(
          409,
          'Online payment is not enabled for your connection yet. Please contact your local service partner.',
          ErrorCodes.VALIDATION_ERROR
        );
      }
      if (response.status === 409) {
        throw new AppError(
          409,
          errInfo.message ?? 'This action is not available for your connection type.',
          ErrorCodes.VALIDATION_ERROR
        );
      }
      throw new AppError(
        502,
        opts?.friendlyError ?? 'Unable to load broadband data right now.',
        ErrorCodes.INTERNAL_ERROR
      );
    }

    return body;
  }

  static async verifySubscriberByPhone(
    phone: string,
    meta?: { ip?: string; deviceId?: string }
  ): Promise<VerifiedSubscriberProfile | null> {
    const apiKey = this.ensureKey('customer');
    const path = `${INTEGRATIONS_PREFIX}/customers/verify`;
    const url = `${env.bharatRadius.baseUrl}${path}`;

    const requestBody: Record<string, string> = { phone };
    if (meta?.deviceId) requestBody.deviceId = meta.deviceId;
    if (meta?.ip) requestBody.ip = meta.ip;

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: buildAuthHeaders(apiKey, { hasJsonBody: true }),
        body: JSON.stringify(requestBody),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (err: any) {
      logger.error('[BHARATRADIUS] Network error during verify', { err: err?.message, path });
      throw new AppError(
        502,
        'Unable to verify your phone number right now. Please try again shortly.',
        ErrorCodes.INTERNAL_ERROR
      );
    }

    const body = await response.json().catch(() => null);

    if (response.status === 404) return null;

    if (!response.ok) {
      const errInfo = extractBharatRadiusError(body);
      if (response.status === 401 || response.status === 403) {
        logger.error('[BHARATRADIUS] Auth failed on verify', { status: response.status, ...errInfo });
        throw new AppError(
          502,
          'Unable to verify your phone number right now. Please contact support.',
          ErrorCodes.INTERNAL_ERROR
        );
      }
      if (response.status === 429) {
        throw new AppError(
          429,
          'Too many verification attempts. Please wait a few minutes and try again.',
          ErrorCodes.VALIDATION_ERROR
        );
      }
      logger.warn('[BHARATRADIUS] Unexpected verify status', { status: response.status, ...errInfo });
      return null;
    }

    if (body && typeof body === 'object' && 'match' in body && body.match === null) {
      return null;
    }

    return normalizeSubscriberProfile(body, phone);
  }

  static async getSubscriberProfile(
    subscriberId: string,
    fallbackPhone = '',
    forceRefresh = false
  ): Promise<VerifiedSubscriberProfile | null> {
    const profile = await cachedFetch(`br:profile:${subscriberId}`, PROFILE_TTL_SECONDS, forceRefresh, async () => {
      const body = await this.requestJson(
        'customer',
        'GET',
        `/customers/${encodeURIComponent(subscriberId)}`,
        { friendlyError: 'Unable to load your subscriber profile right now.' }
      );
      return normalizeSubscriberProfile(body, fallbackPhone);
    });
    return rehydrateSubscriberProfile(profile);
  }

  static async getSubscriberSnapshot(subscriberId: string, forceRefresh = false): Promise<EndUserSnapshot> {
    return cachedFetch(`br:snapshot:${subscriberId}`, SNAPSHOT_TTL_SECONDS, forceRefresh, async () => {
      const body = await this.requestJson(
        'customer',
        'GET',
        `/customers/${encodeURIComponent(subscriberId)}/snapshot`,
        { friendlyError: 'Unable to load live connection status right now.' }
      );
      return sanitizeEndUserSnapshot(body);
    });
  }

  static async getSubscriberDevice(subscriberId: string, forceRefresh = false): Promise<EndUserDevice> {
    return cachedFetch(`br:device:${subscriberId}`, DEVICE_TTL_SECONDS, forceRefresh, async () => {
      const body = await this.requestJson(
        'customer',
        'GET',
        `/customers/${encodeURIComponent(subscriberId)}/device`,
        { friendlyError: 'Unable to load router details right now.' }
      );
      const refusedRaw = body?.refused && typeof body.refused === 'object' ? body.refused : null;
      return {
        mac: asStringOrNull(body?.mac),
        seenAt: asIsoOrNull(body?.seenAt),
        online: Boolean(body?.online),
        source: asStringOrNull(body?.source),
        refused: refusedRaw
          ? {
              mac: asStringOrNull(refusedRaw.mac),
              at: asIsoOrNull(refusedRaw.at),
              reason: asStringOrNull(refusedRaw.reason),
            }
          : null,
      };
    });
  }

  static async getSubscriberUsage(
    subscriberId: string,
    rangeDays = 30,
    forceRefresh = false
  ): Promise<EndUserUsageResponse> {
    const safeDays = rangeDays === 7 ? 7 : 30;
    return cachedFetch(`br:usage:${subscriberId}:${safeDays}`, USAGE_TTL_SECONDS, forceRefresh, async () => {
      const encoded = encodeURIComponent(subscriberId);
      const [usageBody, sessionsBody] = await Promise.all([
        this.requestJson('customer', 'GET', `/customers/${encoded}/usage`, {
          friendlyError: 'Unable to load data usage right now.',
        }),
        this.requestJson('customer', 'GET', `/customers/${encoded}/sessions?limit=20`, {
          friendlyError: 'Unable to load session history right now.',
        }).catch(() => ({ items: [] })),
      ]);
      return normalizeUsageAndSessions(usageBody, sessionsBody, safeDays);
    });
  }

  static async getSubscriberPlans(subscriberId: string, forceRefresh = false): Promise<EndUserPlanItem[]> {
    return cachedFetch(`br:plans:${subscriberId}`, PLANS_TTL_SECONDS, forceRefresh, async () => {
      const body = await this.requestJson(
        'customer',
        'GET',
        `/customers/${encodeURIComponent(subscriberId)}/plans`,
        { friendlyError: 'Unable to load available plans right now.' }
      );
      return normalizePlans(body);
    });
  }

  static async getSubscriberPayments(subscriberId: string, forceRefresh = false): Promise<EndUserPaymentItem[]> {
    return cachedFetch(`br:payments:${subscriberId}`, BILLS_TTL_SECONDS, forceRefresh, async () => {
      const body = await this.requestJson(
        'customer',
        'GET',
        `/customers/${encodeURIComponent(subscriberId)}/payments`,
        { friendlyError: 'Unable to load payment history right now.' }
      );
      return normalizeEndUserPayments(body);
    });
  }

  static async getSubscriberBills(subscriberId: string, forceRefresh = false): Promise<EndUserBillsResponse> {
    return cachedFetch(`br:bills:${subscriberId}`, BILLS_TTL_SECONDS, forceRefresh, async () => {
      const encoded = encodeURIComponent(subscriberId);
      const [invRes, payRes, rchRes] = await Promise.allSettled([
        this.requestJson('customer', 'GET', `/customers/${encoded}/invoices?limit=25`),
        this.requestJson('customer', 'GET', `/customers/${encoded}/payments-list?limit=25`),
        this.requestJson('customer', 'GET', `/customers/${encoded}/recharges?limit=25`),
      ]);

      if (invRes.status === 'fulfilled' || payRes.status === 'fulfilled' || rchRes.status === 'fulfilled') {
        return normalizeBills(
          invRes.status === 'fulfilled' ? invRes.value : { items: [] },
          payRes.status === 'fulfilled' ? payRes.value : { items: [] },
          rchRes.status === 'fulfilled' ? rchRes.value : { items: [] }
        );
      }

      // Fallback to A-12 combined bundle
      const bundle = await this.requestJson('customer', 'GET', `/customers/${encoded}/payments`, {
        friendlyError: 'Unable to load bills right now.',
      });
      return normalizeBills(bundle, bundle, bundle);
    });
  }

  static async fetchInvoicePdf(subscriberId: string, invoiceId: string): Promise<{ buffer: Buffer; contentType: string }> {
    const apiKey = this.ensureKey('customer');
    const url = `${env.bharatRadius.baseUrl}${INTEGRATIONS_PREFIX}/customers/${encodeURIComponent(subscriberId)}/invoices/${encodeURIComponent(invoiceId)}/pdf`;

    const response = await fetch(url, {
      method: 'GET',
      headers: buildAuthHeaders(apiKey, { accept: 'application/pdf' }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      throw new AppError(
        response.status === 404 ? 404 : 502,
        response.status === 404 ? 'Invoice PDF not found.' : 'Unable to download invoice PDF right now.',
        ErrorCodes.INTERNAL_ERROR
      );
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    return {
      buffer,
      contentType: response.headers.get('content-type') || 'application/pdf',
    };
  }

  static async createPaymentLink(
    subscriberId: string,
    payload: { planId?: string; invoiceId?: string },
    idempotencyKey?: string
  ): Promise<EndUserPaymentLinkResponse> {
    const key = idempotencyKey && /^[A-Za-z0-9_.:-]{8,100}$/.test(idempotencyKey)
      ? idempotencyKey
      : `samadhan-${crypto.randomUUID()}`;

    const body: Record<string, unknown> = {};
    if (payload.planId) body.planId = payload.planId;
    if (payload.invoiceId) body.invoiceId = payload.invoiceId;

    const res = await this.requestJson(
      'customer',
      'POST',
      `/customers/${encodeURIComponent(subscriberId)}/payment-link`,
      {
        body,
        idempotencyKey: key,
        friendlyError: 'Unable to start online payment right now. Please try again.',
      }
    );

    const amountPaise = asNumberOrNull(res?.amountPaise) ?? 0;
    const linkUrl = asStringOrNull(res?.linkUrl);
    if (!linkUrl) {
      throw new AppError(502, 'Payment link could not be created.', ErrorCodes.INTERNAL_ERROR);
    }

    return {
      id: asStringOrNull(res?.id) ?? key,
      linkUrl,
      amountPaise,
      amountInr: paiseToInr(amountPaise),
      method: asStringOrNull(res?.method),
      status: asStringOrNull(res?.status),
      linkExpiresAt: asIsoOrNull(res?.linkExpiresAt),
    };
  }

  static async getSubscriberKyc(
    subscriberId: string,
    actor: BharatRadiusActor
  ): Promise<{ kyc: EndUserKycResponse; rawLinks: Map<string, string> }> {
    const body = await this.requestJson(
      'staff',
      'GET',
      `/customers/${encodeURIComponent(subscriberId)}/kyc`,
      {
        actor,
        friendlyError: 'Unable to load KYC details right now.',
      }
    );

    const rawDocs = Array.isArray(body?.documents) ? body.documents : [];
    const rawLinks = new Map<string, string>();
    const documents = rawDocs.map((d: any, idx: number) => {
      const id = asStringOrNull(d.id) ?? `doc-${idx}`;
      const signedUrl = asStringOrNull(d.url);
      if (signedUrl) rawLinks.set(id, signedUrl);
      return {
        id,
        kind: asStringOrNull(d.kind) ?? 'document',
        mimeType: asStringOrNull(d.mimeType),
        sizeBytes: asNumberOrNull(d.sizeBytes),
        maskedNumber: asStringOrNull(d.maskedNumber),
        createdAt: asIsoOrNull(d.createdAt),
      };
    });

    return {
      kyc: {
        status: asStringOrNull(body?.status),
        cafNo: asStringOrNull(body?.cafNo),
        aadhaar: asStringOrNull(body?.aadhaar),
        documents,
      },
      rawLinks,
    };
  }

  static async fetchKycDocumentBytes(
    subscriberId: string,
    docId: string,
    actor: BharatRadiusActor
  ): Promise<{ buffer: Buffer; contentType: string }> {
    const { rawLinks } = await this.getSubscriberKyc(subscriberId, actor);
    const signedUrl = rawLinks.get(docId);
    if (!signedUrl) {
      throw new AppError(404, 'KYC document not found.', ErrorCodes.CUSTOMER_NOT_FOUND);
    }

    const response = await fetch(signedUrl, {
      method: 'GET',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      throw new AppError(
        response.status === 410 ? 410 : 502,
        'Unable to open this KYC document right now. Please try again.',
        ErrorCodes.INTERNAL_ERROR
      );
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    return {
      buffer,
      contentType: response.headers.get('content-type') || 'application/octet-stream',
    };
  }

  static async getResellerDetail(resellerId: string, forceRefresh = false): Promise<EndUserResellerDetail | null> {
    if (!resellerId || !env.bharatRadius.staffKey) return null;
    return cachedFetch(`br:reseller:${resellerId}`, RESELLER_TTL_SECONDS, forceRefresh, async () => {
      try {
        const body = await this.requestJson(
          'staff',
          'GET',
          `/resellers/${encodeURIComponent(resellerId)}`
        );
        return {
          id: asStringOrNull(body?.id) ?? resellerId,
          code: asStringOrNull(body?.code),
          name: asStringOrNull(body?.name),
          ownerName: asStringOrNull(body?.ownerName),
          phone: asStringOrNull(body?.phone),
          email: asStringOrNull(body?.email),
          status: asStringOrNull(body?.status),
        };
      } catch {
        return null;
      }
    });
  }

  static async kickSubscriberSession(
    subscriberId: string,
    actor: BharatRadiusActor
  ): Promise<{ ok: boolean; cooldownSeconds: number }> {
    this.ensureKey('ops');
    await enforceActionCooldown(`br:cooldown:kick:${subscriberId}`, ACTION_COOLDOWN_SECONDS);

    await this.requestJson('ops', 'POST', `/customers/${encodeURIComponent(subscriberId)}/kick`, {
      actor,
      friendlyError: 'Unable to refresh your connection right now. Please try again.',
    });

    await invalidateCacheKeys([`br:snapshot:${subscriberId}`, `br:device:${subscriberId}`]);
    return { ok: true, cooldownSeconds: ACTION_COOLDOWN_SECONDS };
  }

  static async resetSubscriberMac(
    subscriberId: string,
    actor: BharatRadiusActor
  ): Promise<{ ok: boolean; cooldownSeconds: number }> {
    this.ensureKey('ops');
    await enforceActionCooldown(`br:cooldown:mac:${subscriberId}`, ACTION_COOLDOWN_SECONDS);

    await this.requestJson('ops', 'POST', `/customers/${encodeURIComponent(subscriberId)}/mac-reset`, {
      actor,
      friendlyError: 'Unable to reset your router MAC lock right now.',
    });

    await invalidateCacheKeys([
      `br:profile:${subscriberId}`,
      `br:snapshot:${subscriberId}`,
      `br:device:${subscriberId}`,
    ]);
    return { ok: true, cooldownSeconds: ACTION_COOLDOWN_SECONDS };
  }
}
