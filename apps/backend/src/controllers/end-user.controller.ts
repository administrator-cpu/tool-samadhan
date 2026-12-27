import { Request, Response, NextFunction } from 'express';
import { db } from '../config/database.js';
import { EndUserProfileRepository, UserRepository } from '../repositories/index.js';
import { BharatRadiusService, cleanDisplayAddress } from '../services/bharatradius.service.js';
import { sendResponse } from '../utils/response.js';
import { AppError } from '../errors/AppError.js';
import { ErrorCodes } from '../errors/error-codes.js';
import { logger } from '../lib/logger.js';
import { inMemoryCache } from '../utils/cache.js';

const SUBSCRIBER_CACHE_TTL_SECONDS = 60;
const subscriberCacheKey = (userId: string) => `eu:sub:${userId}`;

type AuthenticatedSubscriber = {
  user: NonNullable<Awaited<ReturnType<typeof UserRepository.findById>>>;
  profile: NonNullable<Awaited<ReturnType<typeof EndUserProfileRepository.findByUserId>>>;
};

// Known ceiling: per-process inMemoryCache; move to Redis when running multiple backend replicas.
const subscriberInFlight = new Map<string, Promise<AuthenticatedSubscriber>>();

export function invalidateEndUserSubscriberCache(userId: string): void {
  inMemoryCache.delete(subscriberCacheKey(String(userId)));
}

function toIsoOrNull(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

async function getAuthenticatedSubscriber(userId: string): Promise<AuthenticatedSubscriber> {
  const key = subscriberCacheKey(userId);
  const cached = inMemoryCache.get<AuthenticatedSubscriber>(key);
  if (cached) return cached;

  const existing = subscriberInFlight.get(key);
  if (existing) return existing;

  const promise = (async () => {
    // Sequential queries use 1 pool slot at a time instead of grabbing 2 simultaneous connections per request.
    const user = await UserRepository.findById(db, userId);
    const profile = user ? await EndUserProfileRepository.findByUserId(db, userId) : null;
    if (!user || !profile) {
      throw new AppError(404, 'Subscriber profile not found.', ErrorCodes.CUSTOMER_NOT_FOUND);
    }
    const result: AuthenticatedSubscriber = { user, profile };
    inMemoryCache.set(key, result, SUBSCRIBER_CACHE_TTL_SECONDS);
    return result;
  })().finally(() => {
    subscriberInFlight.delete(key);
  });

  subscriberInFlight.set(key, promise);
  return promise;
}

export class EndUserController {
  /**
   * Returns stored + live-synced subscriber profile, live snapshot, and reseller contact.
   * Degrades gracefully if live BharatRadius snapshot fails.
   */
  static async getOverview(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.user!.userId;
      const forceRefresh = req.query.refresh === 'true' || req.query.refresh === '1';
      const { user, profile } = await getAuthenticatedSubscriber(userId);

      const [liveProfileRes, snapshotRes] = await Promise.allSettled([
        BharatRadiusService.getSubscriberProfile(profile.subscriber_id, user.phone ?? '', forceRefresh),
        BharatRadiusService.getSubscriberSnapshot(profile.subscriber_id, forceRefresh),
      ]);

      const liveProfile = liveProfileRes.status === 'fulfilled' ? liveProfileRes.value : null;
      const snapshot = snapshotRes.status === 'fulfilled' ? snapshotRes.value : null;
      let snapshotError: string | null = null;

      if (snapshotRes.status === 'rejected') {
        logger.warn('[END_USER] Live snapshot unavailable; returning stored profile only', {
          subscriberId: profile.subscriber_id,
          err: snapshotRes.reason?.message,
        });
        snapshotError = 'Live connection status is temporarily unavailable.';
      }

      const resellerId = liveProfile?.reseller_id ?? profile.reseller_id;
      const resellerDetail = resellerId
        ? await BharatRadiusService.getResellerDetail(resellerId, forceRefresh).catch(() => null)
        : null;

      const resolvedPop =
        liveProfile?.pop_area ??
        snapshot?.nasStatus?.popName ??
        profile.pop_area ??
        null;

      return sendResponse({
        res,
        data: {
          profile: {
            subscriberId: profile.subscriber_id,
            customerNumber: liveProfile?.customer_number ?? profile.customer_number,
            name: liveProfile?.name ?? user.name,
            phone: user.phone,
            alternatePhone: liveProfile?.alternate_phone ?? profile.alternate_phone,
            email: liveProfile?.email ?? user.email,
            address: cleanDisplayAddress(liveProfile?.address ?? profile.address),
            addressDetails: liveProfile?.address_details ?? null,
            popArea: resolvedPop,
            planId: liveProfile?.plan_id ?? null,
            planName: liveProfile?.plan_name ?? profile.plan_name,
            planDownloadMbps: liveProfile?.plan_download_kbps
              ? Math.round(liveProfile.plan_download_kbps / 1000)
              : null,
            planUploadMbps: liveProfile?.plan_upload_kbps
              ? Math.round(liveProfile.plan_upload_kbps / 1000)
              : null,
            planValidityDays: liveProfile?.plan_validity_days ?? 30,
            planExpiry:
              toIsoOrNull(liveProfile?.plan_expiry) ??
              toIsoOrNull(profile.plan_expiry) ??
              snapshot?.expiresAt ??
              null,
            accountStatus: liveProfile?.account_status ?? snapshot?.status ?? profile.account_status,
            expired: liveProfile?.expired ?? snapshot?.expired ?? false,
            connectionType: liveProfile?.connection_type ?? 'pppoe',
            billingType: liveProfile?.billing_type ?? profile.billing_type,
            resellerId,
            resellerCode: liveProfile?.reseller_code ?? resellerDetail?.code ?? null,
            resellerName: liveProfile?.reseller_name ?? resellerDetail?.name ?? profile.reseller_name,
            resellerPhone: resellerDetail?.phone ?? null,
            resellerEmail: resellerDetail?.email ?? null,
            nasName: snapshot?.nasStatus?.nasName ?? liveProfile?.nas_name ?? profile.nas_name,
            pppoeUsername: liveProfile?.pppoe_username ?? profile.pppoe_username,
            staticIp: liveProfile?.static_ip ?? profile.static_ip,
            macBinding: liveProfile?.mac_binding ?? profile.mac_binding,
            kycStatus: liveProfile?.kyc_status ?? profile.kyc_status,
            kycCafNo: liveProfile?.kyc_caf_no ?? null,
            maskedAadhaar: liveProfile?.masked_aadhaar ?? profile.masked_aadhaar,
            maskedPan: liveProfile?.masked_pan ?? profile.masked_pan,
            subscriberCreatedAt:
              toIsoOrNull(liveProfile?.subscriber_created_at) ??
              toIsoOrNull(profile.subscriber_created_at),
            lastSyncedAt: toIsoOrNull(profile.last_synced_at),
          },
          snapshot,
          snapshotError,
        },
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Live WiFi + Router & Device diagnostics (A-04 snapshot + A-07 device).
   */
  static async getWifi(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.user!.userId;
      const forceRefresh = req.query.refresh === 'true' || req.query.refresh === '1';
      const { profile } = await getAuthenticatedSubscriber(userId);

      const [snapshotRes, deviceRes] = await Promise.allSettled([
        BharatRadiusService.getSubscriberSnapshot(profile.subscriber_id, forceRefresh),
        BharatRadiusService.getSubscriberDevice(profile.subscriber_id, forceRefresh),
      ]);

      return sendResponse({
        res,
        data: {
          snapshot: snapshotRes.status === 'fulfilled' ? snapshotRes.value : null,
          device: deviceRes.status === 'fulfilled' ? deviceRes.value : null,
          opsEnabled: Boolean(process.env.BHARATRADIUS_OPS_KEY),
        },
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Daily data usage (7 or 30 days) + FUP cycle + recent PPPoE sessions.
   */
  static async getUsage(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.user!.userId;
      const daysParam = Number(req.query.days) === 7 ? 7 : 30;
      const forceRefresh = req.query.refresh === 'true' || req.query.refresh === '1';
      const { profile } = await getAuthenticatedSubscriber(userId);

      const usage = await BharatRadiusService.getSubscriberUsage(profile.subscriber_id, daysParam, forceRefresh);

      return sendResponse({ res, data: usage });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Customer-eligible plans (GST-inclusive INR prices).
   */
  static async getPlans(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.user!.userId;
      const forceRefresh = req.query.refresh === 'true' || req.query.refresh === '1';
      const { profile } = await getAuthenticatedSubscriber(userId);

      const plans = await BharatRadiusService.getSubscriberPlans(profile.subscriber_id, forceRefresh);

      return sendResponse({ res, data: { plans } });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Structured bills view: invoices, payments, recharges, and amountDueInr.
   */
  static async getBills(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.user!.userId;
      const forceRefresh = req.query.refresh === 'true' || req.query.refresh === '1';
      const { profile } = await getAuthenticatedSubscriber(userId);

      const bills = await BharatRadiusService.getSubscriberBills(profile.subscriber_id, forceRefresh);

      return sendResponse({ res, data: bills });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Legacy flat payment items endpoint (kept for existing mobile app compatibility).
   */
  static async getPayments(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.user!.userId;
      const forceRefresh = req.query.refresh === 'true' || req.query.refresh === '1';
      const { profile } = await getAuthenticatedSubscriber(userId);

      const payments = await BharatRadiusService.getSubscriberPayments(profile.subscriber_id, forceRefresh);

      return sendResponse({ res, data: { payments } });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Streams a GST invoice PDF straight from BharatRadius (private, no-store).
   */
  static async downloadInvoicePdf(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.user!.userId;
      const invoiceId = String(req.params.invoiceId ?? '').trim();
      if (!/^[a-f0-9]{24}$/i.test(invoiceId)) {
        throw new AppError(400, 'Invalid invoice ID.', ErrorCodes.VALIDATION_ERROR);
      }

      const { profile } = await getAuthenticatedSubscriber(userId);
      const { buffer, contentType } = await BharatRadiusService.fetchInvoicePdf(profile.subscriber_id, invoiceId);

      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('Content-Disposition', `inline; filename="invoice-${invoiceId}.pdf"`);
      return res.status(200).send(buffer);
    } catch (error) {
      next(error);
    }
  }

  /**
   * Creates an online payment link for renewing/upgrading a plan or paying an invoice.
   */
  static async createPaymentLink(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.user!.userId;
      const planId = typeof req.body?.planId === 'string' ? req.body.planId.trim() : undefined;
      const invoiceId = typeof req.body?.invoiceId === 'string' ? req.body.invoiceId.trim() : undefined;
      const idempotencyKey =
        typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'] : undefined;

      if (planId && !/^[a-f0-9]{24}$/i.test(planId)) {
        throw new AppError(400, 'Invalid plan ID.', ErrorCodes.VALIDATION_ERROR);
      }
      if (invoiceId && !/^[a-f0-9]{24}$/i.test(invoiceId)) {
        throw new AppError(400, 'Invalid invoice ID.', ErrorCodes.VALIDATION_ERROR);
      }

      const { profile } = await getAuthenticatedSubscriber(userId);
      const result = await BharatRadiusService.createPaymentLink(
        profile.subscriber_id,
        { planId, invoiceId },
        idempotencyKey
      );

      return sendResponse({ res, data: result });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Lazy-loaded KYC status and document metadata (signed links are stripped server-side).
   */
  static async getKyc(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.user!.userId;
      const { user, profile } = await getAuthenticatedSubscriber(userId);

      const { kyc } = await BharatRadiusService.getSubscriberKyc(profile.subscriber_id, {
        id: `eu-${user.id}`,
        name: user.name || 'Customer',
      });

      return sendResponse({ res, data: kyc });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Streams one KYC document directly to the authenticated subscriber without exposing signed URLs.
   */
  static async streamKycDocument(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.user!.userId;
      const docId = String(req.params.docId ?? '').trim();
      if (!docId || docId.length > 64) {
        throw new AppError(400, 'Invalid document ID.', ErrorCodes.VALIDATION_ERROR);
      }

      const { user, profile } = await getAuthenticatedSubscriber(userId);
      const { buffer, contentType } = await BharatRadiusService.fetchKycDocumentBytes(
        profile.subscriber_id,
        docId,
        { id: `eu-${user.id}`, name: user.name || 'Customer' }
      );

      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'private, no-store');
      return res.status(200).send(buffer);
    } catch (error) {
      next(error);
    }
  }

  /**
   * Disconnects the live PPPoE session so the router reconnects cleanly (~10s).
   */
  static async refreshLine(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.user!.userId;
      const { user, profile } = await getAuthenticatedSubscriber(userId);

      const result = await BharatRadiusService.kickSubscriberSession(profile.subscriber_id, {
        id: `eu-${user.id}`,
        name: user.name || 'Customer',
      });

      return sendResponse({
        res,
        message: 'Connection refreshed. Your WiFi will reconnect in ~10 seconds.',
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Clears router MAC lock so the customer can connect a new WiFi router.
   */
  static async macReset(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.user!.userId;
      const { user, profile } = await getAuthenticatedSubscriber(userId);

      const result = await BharatRadiusService.resetSubscriberMac(profile.subscriber_id, {
        id: `eu-${user.id}`,
        name: user.name || 'Customer',
      });

      return sendResponse({
        res,
        message: 'Router MAC lock cleared. Plug in your new router to connect.',
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }
}
