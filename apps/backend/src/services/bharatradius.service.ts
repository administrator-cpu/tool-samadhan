import { env } from '../config/environment.js';
import { logger } from '../lib/logger.js';
import { inMemoryCache } from '../utils/cache.js';
import { AppError } from '../errors/AppError.js';
import { ErrorCodes } from '../errors/error-codes.js';
import { EndUserPaymentItem, EndUserSnapshot } from '../types/dto.js';

export interface VerifiedSubscriberProfile {
  subscriber_id: string;
  tenant_id: string | null;
  customer_number: string | null;
  name: string;
  phone: string;
  alternate_phone: string | null;
  email: string | null;
  address: string | null;
  pop_area: string | null;
  latitude: string | null;
  longitude: string | null;
  plan_name: string | null;
  plan_expiry: Date | null;
  account_status: string | null;
  billing_type: string | null;
  reseller_id: string | null;
  reseller_name: string | null;
  nas_name: string | null;
  pppoe_username: string | null;
  static_ip: string | null;
  mac_binding: string | null;
  kyc_status: string | null;
  masked_aadhaar: string | null;
  masked_pan: string | null;
  subscriber_created_at: Date | null;
}

const INTEGRATIONS_PREFIX = '/api/v1/integrations';
const REQUEST_TIMEOUT_MS = 10_000;
const SNAPSHOT_TTL_SECONDS = 30;
const PAYMENTS_TTL_SECONDS = 60;

/**
 * Normalizes an Indian mobile number to a canonical 10-digit string.
 * Accepts formats like "+91 98765-43210", "919876543210", "09876543210", or "9876543210".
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

function buildAuthHeaders(apiKey: string, hasJsonBody = false): Record<string, string> {
  const headerName = env.bharatRadius.authHeader || 'Authorization';
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (hasJsonBody) {
    headers['Content-Type'] = 'application/json';
  }
  if (headerName.toLowerCase() === 'authorization') {
    headers.Authorization = `Bearer ${apiKey}`;
  } else {
    headers[headerName] = apiKey;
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

function formatAddress(rawAddress: unknown): {
  address: string | null;
  pop_area: string | null;
  latitude: string | null;
  longitude: string | null;
} {
  if (!rawAddress) {
    return { address: null, pop_area: null, latitude: null, longitude: null };
  }
  if (typeof rawAddress === 'string') {
    return { address: asStringOrNull(rawAddress), pop_area: null, latitude: null, longitude: null };
  }
  if (typeof rawAddress === 'object') {
    const addr = rawAddress as Record<string, unknown>;
    const parts = [
      addr.line1,
      addr.line2,
      addr.street,
      addr.area,
      addr.city,
      addr.state,
      addr.pincode ?? addr.postalCode ?? addr.zip,
    ]
      .map(asStringOrNull)
      .filter(Boolean);
    const full =
      asStringOrNull(addr.full ?? addr.formatted ?? addr.text) ??
      (parts.length ? parts.join(', ') : null);
    return {
      address: full,
      pop_area: asStringOrNull(addr.pop ?? addr.popArea ?? addr.pop_area ?? addr.area),
      latitude: asStringOrNull(addr.lat ?? addr.latitude),
      longitude: asStringOrNull(addr.lng ?? addr.lon ?? addr.longitude),
    };
  }
  return { address: null, pop_area: null, latitude: null, longitude: null };
}

/**
 * Maps a BharatRadius customer verify/profile payload into a safe, normalized Samadhan profile.
 * Supports the official verify contract ({ match: <profile> | null, assurance: "low" })
 * as well as direct profile responses (GET /customers/:subscriberId).
 * Sensitive fields (pppoePassword, kycFiles, raw documents, auth rejects) are never extracted.
 */
export function normalizeSubscriberProfile(
  payload: any,
  fallbackPhone: string
): VerifiedSubscriberProfile | null {
  if (!payload || typeof payload !== 'object') return null;

  // Explicit not-found contract from POST /api/v1/integrations/customers/verify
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
      root.customerNumber ?? root.customer_number ?? root.accountNumber ?? root.account_number
    ),
    name: asStringOrNull(root.name ?? root.fullName ?? root.full_name) ?? `Subscriber ${phone.slice(-4)}`,
    phone,
    alternate_phone: asStringOrNull(root.alternatePhone ?? root.alternate_phone ?? root.altPhone),
    email: emailRaw ? emailRaw.toLowerCase() : null,
    address: addrObj.address,
    pop_area: asStringOrNull(root.popArea ?? root.pop_area ?? root.pop) ?? addrObj.pop_area,
    latitude: asStringOrNull(root.lat ?? root.latitude ?? locationObj?.lat ?? locationObj?.latitude) ?? addrObj.latitude,
    longitude: asStringOrNull(root.lng ?? root.longitude ?? locationObj?.lng ?? locationObj?.lon ?? locationObj?.longitude) ?? addrObj.longitude,
    plan_name: asStringOrNull(
      planObj?.name ?? root.planName ?? root.plan_name ?? (typeof root.plan === 'string' ? root.plan : null)
    ),
    plan_expiry: asDateOrNull(
      root.expiry ?? root.planExpiry ?? root.plan_expiry ?? planObj?.expiry ?? planObj?.expiresAt ?? root.expiresAt
    ),
    account_status: asStringOrNull(root.status ?? root.accountStatus ?? root.account_status),
    billing_type: asStringOrNull(root.billingType ?? root.billing_type),
    reseller_id: asStringOrNull(resellerObj?.id ?? root.resellerId ?? root.reseller_id),
    reseller_name: asStringOrNull(resellerObj?.name ?? root.resellerName ?? root.reseller_name),
    nas_name: asStringOrNull(nasObj?.name ?? root.nasName ?? root.nas_name),
    pppoe_username: asStringOrNull(root.pppoeUsername ?? root.pppoe_username ?? root.username),
    static_ip: asStringOrNull(root.staticIp ?? root.static_ip),
    mac_binding: asStringOrNull(root.macBinding ?? root.mac_binding ?? root.macAddress),
    kyc_status: asStringOrNull(kycObj?.status ?? root.kycStatus ?? root.kyc_status),
    masked_aadhaar: asStringOrNull(
      kycObj?.maskedAadhaar ?? kycObj?.aadhaarMasked ?? root.maskedAadhaar ?? root.masked_aadhaar
    ),
    masked_pan: asStringOrNull(
      kycObj?.maskedPan ?? kycObj?.panMasked ?? root.maskedPan ?? root.masked_pan
    ),
    subscriber_created_at: asDateOrNull(root.createdAt ?? root.created_at ?? root.createdDate),
  };
}

/**
 * Sanitizes a BharatRadius snapshot response for End-User consumption.
 * Explicitly strips staff-only fields (rejects / authRejects / loginFailures / pppoePassword / kyc).
 */
export function sanitizeEndUserSnapshot(payload: any): EndUserSnapshot {
  const root = payload?.data ?? payload ?? {};

  const lastSessionRaw = root.lastSession ?? root.last_session ?? root.session ?? null;
  const lastSession =
    lastSessionRaw && typeof lastSessionRaw === 'object'
      ? {
          startedAt: asIsoOrNull(
            lastSessionRaw.startedAt ??
              lastSessionRaw.started_at ??
              lastSessionRaw.startTime ??
              lastSessionRaw.acctStartTime
          ),
          endedAt: asIsoOrNull(
            lastSessionRaw.endedAt ??
              lastSessionRaw.ended_at ??
              lastSessionRaw.stopTime ??
              lastSessionRaw.acctStopTime
          ),
          durationSeconds: asNumberOrNull(
            lastSessionRaw.durationSeconds ??
              lastSessionRaw.duration_seconds ??
              lastSessionRaw.sessionTime ??
              lastSessionRaw.acctSessionTime
          ),
          terminateCause: asStringOrNull(
            lastSessionRaw.terminateCause ??
              lastSessionRaw.terminate_cause ??
              lastSessionRaw.acctTerminateCause
          ),
          ipAddress: asStringOrNull(
            lastSessionRaw.ipAddress ?? lastSessionRaw.framedIpAddress ?? lastSessionRaw.ip
          ),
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
    };
  } else if (nasRaw && typeof nasRaw === 'object') {
    const rawState = String(nasRaw.status ?? nasRaw.state ?? 'unknown').toLowerCase();
    nasStatus = {
      status: rawState === 'up' || rawState === 'likely_down' ? rawState : 'unknown',
      since: asIsoOrNull(nasRaw.since ?? nasRaw.updatedAt),
      nasName: asStringOrNull(nasRaw.name ?? nasRaw.nasName ?? root.nasName),
    };
  }

  const incidentRaw = root.incident ?? root.openIncident ?? root.open_incident ?? null;
  const openIncident =
    incidentRaw && typeof incidentRaw === 'object'
      ? {
          id: asStringOrNull(incidentRaw.id ?? incidentRaw.incidentId) ?? 'incident',
          title: asStringOrNull(incidentRaw.title ?? incidentRaw.summary),
          status: asStringOrNull(incidentRaw.status),
          startedAt: asIsoOrNull(
            incidentRaw.startedAt ??
              incidentRaw.started_at ??
              incidentRaw.openedAt ??
              incidentRaw.createdAt
          ),
          eta: asIsoOrNull(incidentRaw.eta ?? incidentRaw.estimatedResolutionAt),
          message: asStringOrNull(incidentRaw.message ?? incidentRaw.description),
        }
      : null;

  const onlineRaw = root.online ?? root.isOnline ?? root.is_online;
  const online = typeof onlineRaw === 'boolean' ? onlineRaw : null;

  return {
    online,
    lastSession,
    nasStatus,
    openIncident,
    fetchedAt: new Date().toISOString(),
  };
}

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

      const amount = asNumberOrNull(row.amount ?? row.total ?? row.netAmount) ?? 0;
      items.push({
        id:
          asStringOrNull(row.id ?? row.invoiceNumber ?? row.receiptNumber ?? row.reference) ??
          `${defaultType}-${idx}`,
        type,
        amount,
        currency: asStringOrNull(row.currency) ?? 'INR',
        status: asStringOrNull(row.status),
        method: asStringOrNull(row.method ?? row.paymentMethod ?? row.payment_method ?? row.mode),
        gatewayReference: asStringOrNull(
          row.gatewayReference ??
            row.gateway_reference ??
            row.transactionId ??
            row.utr ??
            row.referenceId
        ),
        description: asStringOrNull(row.description ?? row.planName ?? row.narration ?? row.title),
        date: asIsoOrNull(row.date ?? row.paidAt ?? row.createdAt ?? row.created_at ?? row.timestamp),
      });
    });
  };

  if (Array.isArray(root)) {
    pushRows(root, 'recharge');
  } else {
    pushRows(root.payments ?? root.transactions ?? root.items, 'recharge');
    pushRows(root.recharges, 'recharge');
    pushRows(root.invoices, 'invoice');
    pushRows(root.receipts, 'receipt');
    pushRows(root.walletTransactions ?? root.wallet_transactions, 'wallet');
  }

  // Sort newest first; items without a valid date go last
  items.sort((a, b) => {
    const ta = a.date ? new Date(a.date).getTime() : 0;
    const tb = b.date ? new Date(b.date).getTime() : 0;
    return tb - ta;
  });

  return items;
}

export class BharatRadiusService {
  private static ensureKey(scope: 'customer' | 'staff'): string {
    if (!env.bharatRadius.baseUrl) {
      throw new AppError(
        503,
        'Subscriber verification service is not configured. Please contact support.',
        ErrorCodes.INTERNAL_ERROR
      );
    }

    const apiKey =
      scope === 'staff'
        ? env.bharatRadius.staffKey || env.bharatRadius.customerKey
        : env.bharatRadius.customerKey;

    if (!apiKey) {
      throw new AppError(
        503,
        'Subscriber verification service is not configured. Please contact support.',
        ErrorCodes.INTERNAL_ERROR
      );
    }

    return apiKey;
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
        headers: buildAuthHeaders(apiKey, true),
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

    if (response.status === 404) {
      const errInfo = extractBharatRadiusError(body);
      logger.info('[BHARATRADIUS] Verify returned 404', { path, ...errInfo });
      return null;
    }

    if (!response.ok) {
      const errInfo = extractBharatRadiusError(body);
      if (response.status === 401 || response.status === 403) {
        logger.error('[BHARATRADIUS] Auth or IP allow-list failed on verify', {
          status: response.status,
          authHeader: env.bharatRadius.authHeader || 'Authorization',
          ...errInfo,
        });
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
      logger.warn('[BHARATRADIUS] Unexpected verify status', {
        status: response.status,
        ...errInfo,
      });
      return null;
    }

    if (body && typeof body === 'object' && 'match' in body && body.match === null) {
      logger.info('[BHARATRADIUS] Verify returned no match', { assurance: body.assurance ?? null });
      return null;
    }

    const normalized = normalizeSubscriberProfile(body, phone);
    if (!normalized) {
      logger.warn('[BHARATRADIUS] Verify returned 200 but profile could not be normalized', {
        topLevelKeys: body && typeof body === 'object' ? Object.keys(body) : [],
        matchKeys: body?.match && typeof body.match === 'object' ? Object.keys(body.match) : [],
      });
    }
    return normalized;
  }

  static async getSubscriberSnapshot(subscriberId: string, forceRefresh = false): Promise<EndUserSnapshot> {
    const apiKey = this.ensureKey('customer');
    const cacheKey = `br:snapshot:${subscriberId}`;

    // Known ceiling: inMemoryCache is single-process; swap to redisConnection.get/setex when horizontally scaling.
    if (!forceRefresh) {
      const cached = inMemoryCache.get<EndUserSnapshot>(cacheKey);
      if (cached) return cached;
    }

    const path = `${INTEGRATIONS_PREFIX}/customers/${encodeURIComponent(subscriberId)}/snapshot`;
    const url = `${env.bharatRadius.baseUrl}${path}`;
    const response = await fetch(url, {
      method: 'GET',
      headers: buildAuthHeaders(apiKey, false),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      logger.warn('[BHARATRADIUS] Snapshot request failed', {
        status: response.status,
        ...extractBharatRadiusError(body),
      });
      throw new AppError(
        502,
        'Unable to load live connection status right now.',
        ErrorCodes.INTERNAL_ERROR
      );
    }

    const sanitized = sanitizeEndUserSnapshot(body);
    inMemoryCache.set(cacheKey, sanitized, SNAPSHOT_TTL_SECONDS);
    return sanitized;
  }

  static async getSubscriberPayments(subscriberId: string, forceRefresh = false): Promise<EndUserPaymentItem[]> {
    // Official BharatRadius Postman collection scopes /payments under staffKey; kept strictly server-side & sanitized.
    const apiKey = this.ensureKey('staff');
    const cacheKey = `br:payments:${subscriberId}`;

    // Known ceiling: inMemoryCache is single-process; swap to redisConnection.get/setex when horizontally scaling.
    if (!forceRefresh) {
      const cached = inMemoryCache.get<EndUserPaymentItem[]>(cacheKey);
      if (cached) return cached;
    }

    const path = `${INTEGRATIONS_PREFIX}/customers/${encodeURIComponent(subscriberId)}/payments`;
    const url = `${env.bharatRadius.baseUrl}${path}`;
    const response = await fetch(url, {
      method: 'GET',
      headers: buildAuthHeaders(apiKey, false),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      logger.warn('[BHARATRADIUS] Payments request failed', {
        status: response.status,
        ...extractBharatRadiusError(body),
      });
      throw new AppError(
        502,
        'Unable to load payment history right now.',
        ErrorCodes.INTERNAL_ERROR
      );
    }

    const normalized = normalizeEndUserPayments(body);
    inMemoryCache.set(cacheKey, normalized, PAYMENTS_TTL_SECONDS);
    return normalized;
  }
}
