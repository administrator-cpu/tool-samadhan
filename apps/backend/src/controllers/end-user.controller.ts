import { Request, Response, NextFunction } from 'express';
import { db } from '../config/database.js';
import { EndUserProfileRepository, UserRepository } from '../repositories/index.js';
import { BharatRadiusService } from '../services/bharatradius.service.js';
import { sendResponse } from '../utils/response.js';
import { AppError } from '../errors/AppError.js';
import { ErrorCodes } from '../errors/error-codes.js';
import { logger } from '../lib/logger.js';

export class EndUserController {
  /**
   * Returns the stored subscriber profile from Samadhan DB + live sanitized snapshot
   * from BharatRadius (cached 45s). Degrades gracefully if live snapshot fails.
   */
  static async getOverview(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.user!.userId;
      const forceRefresh = req.query.refresh === 'true' || req.query.refresh === '1';

      const [user, profile] = await Promise.all([
        UserRepository.findById(db, userId),
        EndUserProfileRepository.findByUserId(db, userId),
      ]);

      if (!user || !profile) {
        throw new AppError(404, 'Subscriber profile not found.', ErrorCodes.CUSTOMER_NOT_FOUND);
      }

      let snapshot = null;
      let snapshotError: string | null = null;

      try {
        snapshot = await BharatRadiusService.getSubscriberSnapshot(profile.subscriber_id, forceRefresh);
      } catch (err: any) {
        logger.warn(
          '[END_USER] Live snapshot unavailable; returning stored profile only',
          { subscriberId: profile.subscriber_id, err: err?.message }
        );
        snapshotError = 'Live connection status is temporarily unavailable.';
      }

      return sendResponse({
        res,
        data: {
          profile: {
            subscriberId: profile.subscriber_id,
            customerNumber: profile.customer_number,
            name: user.name,
            phone: user.phone,
            alternatePhone: profile.alternate_phone,
            email: user.email,
            address: profile.address,
            popArea: profile.pop_area,
            planName: profile.plan_name,
            planExpiry: profile.plan_expiry ? new Date(profile.plan_expiry).toISOString() : null,
            accountStatus: profile.account_status,
            billingType: profile.billing_type,
            resellerName: profile.reseller_name,
            nasName: profile.nas_name,
            pppoeUsername: profile.pppoe_username,
            staticIp: profile.static_ip,
            macBinding: profile.mac_binding,
            kycStatus: profile.kyc_status,
            maskedAadhaar: profile.masked_aadhaar,
            maskedPan: profile.masked_pan,
            subscriberCreatedAt: profile.subscriber_created_at
              ? new Date(profile.subscriber_created_at).toISOString()
              : null,
            lastSyncedAt: profile.last_synced_at
              ? new Date(profile.last_synced_at).toISOString()
              : null,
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
   * Returns normalized invoices, receipts, recharges, and wallet transactions
   * from BharatRadius (cached 60s).
   */
  static async getPayments(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.user!.userId;
      const forceRefresh = req.query.refresh === 'true' || req.query.refresh === '1';

      const profile = await EndUserProfileRepository.findByUserId(db, userId);
      if (!profile) {
        throw new AppError(404, 'Subscriber profile not found.', ErrorCodes.CUSTOMER_NOT_FOUND);
      }

      const payments = await BharatRadiusService.getSubscriberPayments(profile.subscriber_id, forceRefresh);

      return sendResponse({
        res,
        data: { payments },
      });
    } catch (error) {
      next(error);
    }
  }
}
