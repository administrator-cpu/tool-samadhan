import request from 'supertest';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  normalizeIndianPhone,
  normalizeSubscriberProfile,
  sanitizeEndUserSnapshot,
  normalizeEndUserPayments,
  BharatRadiusService,
} from '../../src/services/bharatradius.service.js';
import { AuthService } from '../../src/services/auth.service.js';
import { UserRepository } from '../../src/repositories/user.repository.js';
import { CustomerRepository } from '../../src/repositories/customer.repository.js';
import { EndUserProfileRepository } from '../../src/repositories/end-user-profile.repository.js';
import { SessionRepository } from '../../src/repositories/session.repository.js';
import { db } from '../../src/config/database.js';
import { generateTokens } from '../../src/services/jwt.service.js';
import { UserRole } from '../../src/types/enums.js';
import { env } from '../../src/config/environment.js';
import { inMemoryCache } from '../../src/utils/cache.js';
import app from '../../src/app.js';

describe('BharatRadius normalization & privacy safeguards', () => {
  it('normalizes valid Indian phone formats and rejects invalid numbers', () => {
    expect(normalizeIndianPhone('9876543210')).toBe('9876543210');
    expect(normalizeIndianPhone('+91 98765-43210')).toBe('9876543210');
    expect(normalizeIndianPhone('919876543210')).toBe('9876543210');
    expect(normalizeIndianPhone('09876543210')).toBe('9876543210');

    expect(normalizeIndianPhone('1234567890')).toBeNull();
    expect(normalizeIndianPhone('98765')).toBeNull();
    expect(normalizeIndianPhone('')).toBeNull();
  });

  it('normalizes subscriber profile while never exposing sensitive fields', () => {
    const raw = {
      subscriberId: 'sub_123',
      tenantId: 'ten_1',
      customerNumber: 'BR-001',
      name: 'Aarav Sharma',
      phone: '+91 9876543210',
      email: 'AARAV@EXAMPLE.COM',
      pppoeUsername: 'aarav@isp',
      pppoePassword: 'SUPER_SECRET_PASSWORD',
      kycFiles: [{ url: 'https://signed.example.com/aadhaar.pdf' }],
      plan: { name: 'Fiber 200 Mbps' },
      expiry: '2026-12-31T00:00:00Z',
      status: 'Active',
      kyc: { status: 'Verified', maskedAadhaar: 'XXXX-XXXX-4821' },
    };

    const profile = normalizeSubscriberProfile(raw, '9876543210');
    expect(profile).not.toBeNull();
    expect(profile?.subscriber_id).toBe('sub_123');
    expect(profile?.email).toBe('aarav@example.com');
    expect(profile?.plan_name).toBe('Fiber 200 Mbps');
    expect(profile?.masked_aadhaar).toBe('XXXX-XXXX-4821');
    expect((profile as any).pppoePassword).toBeUndefined();
    expect((profile as any).kycFiles).toBeUndefined();
  });

  it('strips staff-only auth rejects, passwords, and KYC URLs from snapshot', () => {
    const rawSnapshot = {
      online: true,
      lastSession: {
        startedAt: '2026-11-30T05:00:00Z',
        durationSeconds: 7200,
        terminateCause: 'User-Request',
        ipAddress: '103.24.118.42',
      },
      nasStatus: { status: 'up', since: '2026-11-25T00:00:00Z', name: 'NAS-01' },
      rejects: [{ reason: 'Invalid Password', at: '2026-11-30T04:55:00Z' }],
      authRejects: ['bad-secret'],
      loginFailures: [{ reason: 'MAC mismatch' }],
      pppoePassword: 'LEAKED',
      kycFiles: ['signed-url'],
    };

    const sanitized = sanitizeEndUserSnapshot(rawSnapshot);
    expect(sanitized.online).toBe(true);
    expect(sanitized.nasStatus?.status).toBe('up');
    expect((sanitized as any).rejects).toBeUndefined();
    expect((sanitized as any).authRejects).toBeUndefined();
    expect((sanitized as any).loginFailures).toBeUndefined();
    expect((sanitized as any).pppoePassword).toBeUndefined();
    expect((sanitized as any).kycFiles).toBeUndefined();
  });

  it('normalizes mixed payments and sorts newest first', () => {
    const payments = normalizeEndUserPayments({
      invoices: [{ id: 'inv-1', amount: 1180, date: '2026-10-01T00:00:00Z', status: 'Paid' }],
      recharges: [{ id: 'rch-2', amount: 999, paidAt: '2026-11-15T00:00:00Z', method: 'UPI' }],
      walletTransactions: [{ id: 'wal-1', amount: -50, createdAt: '2026-11-01T00:00:00Z' }],
    });

    expect(payments.map((p) => p.id)).toEqual(['rch-2', 'wal-1', 'inv-1']);
    expect(payments[0].type).toBe('recharge');
    expect(payments[1].type).toBe('wallet');
    expect(payments[2].type).toBe('invoice');
  });

  it('unwraps official BharatRadius { match, assurance } verify contract and handles match:null', () => {
    expect(
      normalizeSubscriberProfile({ match: null, assurance: 'low' }, '9000000001')
    ).toBeNull();

    const matched = normalizeSubscriberProfile(
      {
        match: {
          subscriberId: 'sub_live_1',
          name: 'Aarav',
          phone: '8132872018',
          reseller: { id: 'res_1', name: 'FabFive West' },
          plan: { name: 'Fiber 200' },
          pppoePassword: 'NEVER_EXPOSE',
        },
        assurance: 'low',
      },
      '8132872018'
    );

    expect(matched).not.toBeNull();
    expect(matched?.subscriber_id).toBe('sub_live_1');
    expect(matched?.reseller_id).toBe('res_1');
    expect(matched?.reseller_name).toBe('FabFive West');
    expect(matched?.plan_name).toBe('Fiber 200');
    expect((matched as any).pppoePassword).toBeUndefined();
  });

  it('calls /api/v1/integrations with Bearer auth, forwards ip/deviceId, and uses staffKey for /payments', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    inMemoryCache.delete('br:snapshot:sub_live_1');
    inMemoryCache.delete('br:payments:sub_live_1');

    // 1. Verify uses customerKey + Bearer + forwards phone, ip, deviceId
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          match: { subscriberId: 'sub_live_1', name: 'Aarav', phone: '8132872018' },
          assurance: 'low',
        }),
        { status: 200 }
      )
    );
    const verified = await BharatRadiusService.verifySubscriberByPhone('8132872018', {
      ip: '203.0.113.50',
      deviceId: 'web-device-1',
    });
    expect(verified?.subscriber_id).toBe('sub_live_1');
    const [verifyUrl, verifyInit] = fetchMock.mock.calls[0];
    expect(String(verifyUrl)).toMatch(/\/api\/v1\/integrations\/customers\/verify$/);
    expect((verifyInit?.headers as Record<string, string>).Authorization).toBe(
      `Bearer ${env.bharatRadius.customerKey}`
    );
    expect(JSON.parse(String(verifyInit?.body))).toEqual({
      phone: '8132872018',
      deviceId: 'web-device-1',
      ip: '203.0.113.50',
    });

    // 2. Snapshot uses customerKey + maps nas/incident + strips rejects
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          online: true,
          nas: { id: 'nas_1', name: 'NAS-WEST', status: 'up', since: '2026-11-29T00:00:00Z' },
          incident: { id: 'inc_1', title: 'Maintenance', status: 'open' },
          rejects: [{ reason: 'Should never pass through' }],
        }),
        { status: 200 }
      )
    );
    const snap = await BharatRadiusService.getSubscriberSnapshot('sub_live_1', true);
    const [snapUrl, snapInit] = fetchMock.mock.calls[1];
    expect(String(snapUrl)).toMatch(/\/api\/v1\/integrations\/customers\/sub_live_1\/snapshot$/);
    expect((snapInit?.headers as Record<string, string>).Authorization).toBe(
      `Bearer ${env.bharatRadius.customerKey}`
    );
    expect(snap.nasStatus?.nasName).toBe('NAS-WEST');
    expect(snap.openIncident?.id).toBe('inc_1');
    expect((snap as any).rejects).toBeUndefined();

    // 3. Payments uses staffKey (Folder 2 in Postman collection)
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          recharges: [{ id: 'rch_1', amount: 999, paidAt: '2026-11-20T00:00:00Z', method: 'UPI' }],
        }),
        { status: 200 }
      )
    );
    const payments = await BharatRadiusService.getSubscriberPayments('sub_live_1', true);
    const [payUrl, payInit] = fetchMock.mock.calls[2];
    expect(String(payUrl)).toMatch(/\/api\/v1\/integrations\/customers\/sub_live_1\/payments$/);
    expect((payInit?.headers as Record<string, string>).Authorization).toBe(
      `Bearer ${env.bharatRadius.staffKey || env.bharatRadius.customerKey}`
    );
    expect(payments).toHaveLength(1);
    expect(payments[0].amount).toBe(999);

    fetchMock.mockRestore();
  });

  it('handles BharatRadius verify 404, 401/403 structured error, 429, and match:null safely', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 404 }));
    await expect(BharatRadiusService.verifySubscriberByPhone('9876543210')).resolves.toBeNull();

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ error: { code: 'UNAUTHENTICATED', message: 'Integration key required', requestId: 'req-1' } }),
        { status: 401 }
      )
    );
    await expect(BharatRadiusService.verifySubscriberByPhone('9876543210')).rejects.toMatchObject({
      statusCode: 502,
    });

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { code: 'RATE_LIMITED', message: 'Too many requests' } }), { status: 429 })
    );
    await expect(BharatRadiusService.verifySubscriberByPhone('9876543210')).rejects.toMatchObject({
      statusCode: 429,
    });

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ match: null, assurance: 'low' }), { status: 200 })
    );
    await expect(BharatRadiusService.verifySubscriberByPhone('9000000001')).resolves.toBeNull();

    fetchMock.mockRestore();
  });
});

describe('AuthService.loginEndUserByPhone (DB-first caching)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(db, 'transaction').mockImplementation(async (cb: any) => cb({}));
  });

  it('logs in directly from Samadhan DB without calling BharatRadius on repeat login', async () => {
    const existingUser = {
      id: '42',
      name: 'Existing Subscriber',
      email: null,
      phone: '9876500001',
      role: UserRole.END_USER,
      is_active: true,
      must_change_password: false,
      profile_image: null,
    };

    vi.spyOn(UserRepository, 'findEndUserByPhone').mockResolvedValue(existingUser as any);
    vi.spyOn(EndUserProfileRepository, 'findByUserId').mockResolvedValue({
      subscriber_id: 'sub_42',
      customer_number: 'BR-42',
      pppoe_username: 'sub42@isp',
      plan_name: 'Fiber 100',
    } as any);
    const verifySpy = vi.spyOn(BharatRadiusService, 'verifySubscriberByPhone');
    const sessionSpy = vi.spyOn(SessionRepository, 'create').mockResolvedValue();

    const res = await AuthService.loginEndUserByPhone('+91 9876500001', {
      userAgent: 'vitest',
      ipAddress: '127.0.0.10',
    });

    expect(verifySpy).not.toHaveBeenCalled();
    expect(res.user.role).toBe(UserRole.END_USER);
    expect(res.user.must_change_password).toBe(false);
    expect(res.user.endUserProfile?.pppoe_username).toBe('sub42@isp');
    expect(sessionSpy).toHaveBeenCalledWith(
      expect.anything(),
      '42',
      expect.any(String),
      expect.any(String),
      'vitest',
      '127.0.0.10',
      expect.any(Date),
      'low'
    );
  });

  it('verifies with BharatRadius on first login and saves user + customer + profile in DB', async () => {
    vi.spyOn(UserRepository, 'findEndUserByPhone').mockResolvedValue(null);
    vi.spyOn(UserRepository, 'findByEmail').mockResolvedValue(null);
    vi.spyOn(BharatRadiusService, 'verifySubscriberByPhone').mockResolvedValue({
      subscriber_id: 'sub_99',
      tenant_id: 't1',
      customer_number: 'BR-99',
      name: 'New Subscriber',
      phone: '9876500002',
      alternate_phone: null,
      email: 'newsub@example.com',
      address: 'Sector 18',
      pop_area: 'POP-1',
      latitude: null,
      longitude: null,
      plan_name: 'Fiber 300',
      plan_expiry: null,
      account_status: 'Active',
      billing_type: 'Prepaid',
      reseller_id: null,
      reseller_name: null,
      nas_name: 'NAS-1',
      pppoe_username: 'newsub@isp',
      static_ip: null,
      mac_binding: null,
      kyc_status: 'Verified',
      masked_aadhaar: 'XXXX-XXXX-1234',
      masked_pan: null,
      subscriber_created_at: null,
    });

    const createUserSpy = vi.spyOn(UserRepository, 'create').mockResolvedValue({
      id: '99',
      name: 'New Subscriber',
      email: 'newsub@example.com',
      phone: '9876500002',
      role: UserRole.END_USER,
      is_active: true,
      must_change_password: false,
      profile_image: null,
    } as any);
    const createCustomerSpy = vi.spyOn(CustomerRepository, 'create').mockResolvedValue({
      id: '501',
      user_id: '99',
      customer_id: 'CUST-10099',
      joined_at: new Date(),
    });
    const upsertProfileSpy = vi.spyOn(EndUserProfileRepository, 'upsertForUser').mockResolvedValue({
      id: '1',
      user_id: '99',
      subscriber_id: 'sub_99',
      customer_number: 'BR-99',
      pppoe_username: 'newsub@isp',
      plan_name: 'Fiber 300',
    } as any);
    vi.spyOn(SessionRepository, 'create').mockResolvedValue();

    const res = await AuthService.loginEndUserByPhone('9876500002', {
      userAgent: 'vitest',
      ipAddress: '127.0.0.11',
    });

    expect(createUserSpy).toHaveBeenCalledTimes(1);
    expect(createCustomerSpy).toHaveBeenCalledWith(expect.anything(), '99');
    expect(upsertProfileSpy).toHaveBeenCalledTimes(1);
    expect(res.user.id).toBe('99');
    expect(res.user.role).toBe(UserRole.END_USER);
  });

  it('rejects unknown phone numbers with 401', async () => {
    vi.spyOn(UserRepository, 'findEndUserByPhone').mockResolvedValue(null);
    vi.spyOn(BharatRadiusService, 'verifySubscriberByPhone').mockResolvedValue(null);

    await expect(
      AuthService.loginEndUserByPhone('9876500003', {
        userAgent: 'vitest',
        ipAddress: '127.0.0.12',
      })
    ).rejects.toMatchObject({ statusCode: 401 });
  });
});

describe('End-User RBAC route enforcement', () => {
  it('blocks END_USER from /api/users/my-connections and /api/users/outstanding-balance', async () => {
    const { accessToken } = generateTokens({
      userId: '42',
      role: UserRole.END_USER,
      email: '',
    });

    const connRes = await request(app)
      .get('/api/users/my-connections')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(connRes.status).toBe(403);

    const balRes = await request(app)
      .get('/api/users/outstanding-balance')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(balRes.status).toBe(403);
  });

  it('blocks legacy USER from /api/end-user/overview', async () => {
    const { accessToken } = generateTokens({
      userId: '10',
      role: UserRole.USER,
      email: 'cust@example.com',
    });

    const res = await request(app)
      .get('/api/end-user/overview')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(res.status).toBe(403);
  });

  it('returns 400 on POST /api/login/phone with invalid short phone', async () => {
    const res = await request(app)
      .post('/api/login/phone')
      .send({ phone: '12345' });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });
});
