import argon2 from 'argon2';
import { db } from '../config/database.js';
import { UserRepository } from '../repositories/user.repository.js';
import { CustomerRepository } from '../repositories/customer.repository.js';
import { EndUserProfileRepository } from '../repositories/end-user-profile.repository.js';
import { SessionRepository } from '../repositories/session.repository.js';
import { BharatRadiusService, normalizeIndianPhone } from './bharatradius.service.js';
import { inMemoryCache } from '../utils/cache.js';
import { generateTokens, verifyRefreshToken, hashToken, decodeAccessTokenForLogout } from './jwt.service.js';
import { AppError } from '../errors/AppError.js';
import { ErrorCodes } from '../errors/error-codes.js';
import { LoginDto, AuthResult, UserRole, EndUserSummary } from '../types/dto.js';
import { disconnectUser } from './socket.service.js';
import { invalidateEndUserSubscriberCache } from '../controllers/end-user.controller.js';

const PHONE_LOGIN_MAX_ATTEMPTS = 15;
const PHONE_LOGIN_WINDOW_SECONDS = 15 * 60;

// Known ceiling: per-process in-memory limiter; move to Redis INCR/EXPIRE when horizontally scaling.
function checkPhoneLoginRateLimit(key: string) {
  const count = inMemoryCache.get<number>(key) ?? 0;
  if (count >= PHONE_LOGIN_MAX_ATTEMPTS) {
    throw new AppError(
      429,
      'Too many login attempts. Please wait a few minutes and try again.',
      ErrorCodes.VALIDATION_ERROR
    );
  }
  inMemoryCache.set(key, count + 1, PHONE_LOGIN_WINDOW_SECONDS);
}

function toEndUserSummary(profile: any): EndUserSummary | null {
  if (!profile) return null;
  return {
    subscriber_id: profile.subscriber_id,
    customer_number: profile.customer_number ?? null,
    pppoe_username: profile.pppoe_username ?? null,
    plan_name: profile.plan_name ?? null,
  };
}

export class AuthService {
  static async loginUser(dto: LoginDto, reqMeta: { userAgent: string; ipAddress: string }): Promise<AuthResult> {
    return db.transaction(async (tx) => {
      const user = await UserRepository.findByEmail(tx, dto.email);
      if (!user) {
        throw new AppError(401, 'Invalid credentials', ErrorCodes.INVALID_CREDENTIALS);
      }

      if (user.role === UserRole.END_USER) {
        throw new AppError(
          401,
          'Please use Phone Number login for subscriber accounts.',
          ErrorCodes.INVALID_CREDENTIALS
        );
      }

      if (!user.password) {
        throw new AppError(401, 'Invalid credentials', ErrorCodes.INVALID_CREDENTIALS);
      }

      const validPassword = await argon2.verify(user.password, dto.password || '');
      if (!validPassword) {
        throw new AppError(401, 'Invalid credentials', ErrorCodes.INVALID_CREDENTIALS);
      }

      if (user.is_active === false) {
        throw new AppError(403, 'Your account has been deactivated. Please contact support.', ErrorCodes.ACCOUNT_INACTIVE);
      }

      const { accessToken, refreshToken, jti } = generateTokens({
        userId: user.id,
        role: user.role,
        email: user.email || '',
      });

      const tokenHash = hashToken(refreshToken);
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

      await SessionRepository.create(
        tx,
        user.id,
        tokenHash,
        jti,
        reqMeta.userAgent,
        reqMeta.ipAddress,
        expiresAt,
        'standard'
      );

      return {
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          phone: user.phone,
          role: user.role,
          must_change_password: user.must_change_password,
          profile_image: user.profile_image,
          is_active: user.is_active,
        },
        accessToken,
        refreshToken,
      };
    });
  }

  static async loginEndUserByPhone(
    rawPhone: string,
    reqMeta: { userAgent: string; ipAddress: string; deviceId?: string }
  ): Promise<AuthResult> {
    const normalizedPhone = normalizeIndianPhone(rawPhone);
    if (!normalizedPhone) {
      throw new AppError(400, 'Please enter a valid 10-digit mobile number.', ErrorCodes.VALIDATION_ERROR);
    }

    if (reqMeta.ipAddress) {
      checkPhoneLoginRateLimit(`rl:phone-login:ip:${reqMeta.ipAddress}`);
    }
    checkPhoneLoginRateLimit(`rl:phone-login:phone:${normalizedPhone}`);

    // 1. Check Samadhan DB first — avoid hitting BharatRadius on repeat logins
    const existing = await UserRepository.findEndUserByPhone(db, normalizedPhone);

    // 2. If not in our DB, verify via BharatRadius outside of any DB transaction
    let verifiedProfile = null;
    if (!existing) {
      verifiedProfile = await BharatRadiusService.verifySubscriberByPhone(normalizedPhone, {
        ip: reqMeta.ipAddress || undefined,
        deviceId: reqMeta.deviceId,
      });
      if (!verifiedProfile) {
        // Uniform error response per integration spec §4
        throw new AppError(
          401,
          'No active subscriber account found for this phone number.',
          ErrorCodes.INVALID_CREDENTIALS
        );
      }
    }

    const authResult = await db.transaction(async (tx) => {
      // Re-check inside tx to handle concurrent first-time logins safely
      let user = await UserRepository.findEndUserByPhone(tx, normalizedPhone);
      let endUserProfile = user ? await EndUserProfileRepository.findByUserId(tx, user.id) : null;

      if (!user && verifiedProfile) {
        // Avoid unique email conflict if another Samadhan account already owns that email
        let emailToStore = verifiedProfile.email;
        if (emailToStore) {
          const emailOwner = await UserRepository.findByEmail(tx, emailToStore);
          if (emailOwner) {
            emailToStore = null;
          }
        }

        user = await UserRepository.create(tx, {
          name: verifiedProfile.name,
          email: emailToStore,
          phone: normalizedPhone,
          password: null,
          role: UserRole.END_USER,
          is_active: true,
          must_change_password: false,
        });

        await CustomerRepository.create(tx, user.id);
        endUserProfile = await EndUserProfileRepository.upsertForUser(tx, user.id, verifiedProfile);
      }

      if (!user) {
        throw new AppError(
          401,
          'No active subscriber account found for this phone number.',
          ErrorCodes.INVALID_CREDENTIALS
        );
      }

      if (user.is_active === false) {
        throw new AppError(
          403,
          'Your account has been deactivated. Please contact support.',
          ErrorCodes.ACCOUNT_INACTIVE
        );
      }

      const { accessToken, refreshToken, jti } = generateTokens({
        userId: user.id,
        role: user.role,
        email: user.email || '',
      });

      const tokenHash = hashToken(refreshToken);
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

      await SessionRepository.create(
        tx,
        user.id,
        tokenHash,
        jti,
        reqMeta.userAgent,
        reqMeta.ipAddress,
        expiresAt,
        'low'
      );

      return {
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          phone: user.phone,
          role: user.role,
          must_change_password: false,
          profile_image: user.profile_image,
          is_active: user.is_active,
          endUserProfile: toEndUserSummary(endUserProfile),
        },
        accessToken,
        refreshToken,
      };
    });

    invalidateEndUserSubscriberCache(authResult.user.id);
    return authResult;
  }

  static async refreshSession(refreshToken: string, reqMeta: { userAgent: string; ipAddress: string }): Promise<AuthResult> {
    return db.transaction(async (tx) => {
      let decoded: any;
      try {
        decoded = verifyRefreshToken(refreshToken);
      } catch (error) {
        throw error; // Will be AppError with INVALID_TOKEN or REFRESH_EXPIRED
      }

      const tokenHash = hashToken(refreshToken);

      const session = await SessionRepository.findActiveByJtiAndHashForUpdate(tx, decoded.jti, tokenHash);

      if (!session) {
        // Session hijacking attempt or already logged out
        throw new AppError(401, 'Session is invalid or expired', ErrorCodes.INVALID_TOKEN);
      }

      if (session.revoked || session.expires_at < new Date()) {
        throw new AppError(401, 'Session revoked or expired', ErrorCodes.REFRESH_REVOKED);
      }

      const user = await UserRepository.findById(tx, decoded.userId);
      if (!user) {
        throw new AppError(401, 'User not found', ErrorCodes.USER_NOT_FOUND);
      }

      if (user.is_active === false) {
        await SessionRepository.markRevoked(tx, session.id);
        disconnectUser(user.id);
        throw new AppError(403, 'Your account has been deactivated. Please contact support.', ErrorCodes.ACCOUNT_INACTIVE);
      }

      // Invalidate old session
      await SessionRepository.markRevoked(tx, session.id);

      // Create new session
      const newTokens = generateTokens({
        userId: user.id,
        role: user.role,
        email: user.email || '',
      });

      const newTokenHash = hashToken(newTokens.refreshToken);
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days
      const assurance = user.role === UserRole.END_USER ? 'low' : 'standard';

      await SessionRepository.create(
        tx,
        user.id,
        newTokenHash,
        newTokens.jti,
        reqMeta.userAgent,
        reqMeta.ipAddress,
        expiresAt,
        assurance
      );

      const endUserProfile =
        user.role === UserRole.END_USER
          ? await EndUserProfileRepository.findByUserId(tx, user.id)
          : null;

      return {
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          phone: user.phone,
          role: user.role,
          must_change_password: user.role === UserRole.END_USER ? false : user.must_change_password,
          profile_image: user.profile_image,
          is_active: user.is_active,
          ...(user.role === UserRole.END_USER ? { endUserProfile: toEndUserSummary(endUserProfile) } : {}),
        },
        accessToken: newTokens.accessToken,
        refreshToken: newTokens.refreshToken,
      };
    });
  }

  static async logoutSession(refreshToken: string): Promise<void> {
    let decoded: any;
    try {
      decoded = verifyRefreshToken(refreshToken);
    } catch {
      return; // Token already invalid, nothing to do
    }

    const tokenHash = hashToken(refreshToken);
    invalidateEndUserSubscriberCache(String(decoded.userId));
    // Single atomic UPDATE — no multi-statement transaction needed (1 remote DB round-trip instead of 3).
    await SessionRepository.markRevokedByJti(db, decoded.jti, tokenHash);

    // Force disconnect sockets
    disconnectUser(decoded.userId);
  }

  /**
   * Logout for clients that only send the access token (the mobile app).
   * Revokes the session the token belongs to, so refresh stops working and
   * the Notification Service stops pushing to that device.
   */
  static async logoutByAccessToken(accessToken: string): Promise<void> {
    const decoded: any = decodeAccessTokenForLogout(accessToken);
    if (!decoded?.jti || decoded.userId === undefined) return;
    invalidateEndUserSubscriberCache(String(decoded.userId));
    await SessionRepository.markRevokedByJtiAndUser(db, decoded.jti, decoded.userId);
    disconnectUser(decoded.userId);
  }
}
