import { describe, expect, it } from 'vitest';
import {
  bytesToGb,
  cleanDisplayAddress,
  normalizeBills,
  normalizeEndUserPayments,
  normalizePlans,
  normalizeSubscriberProfile,
  normalizeUsageAndSessions,
  paiseToInr,
  rehydrateSubscriberProfile,
  sanitizeEndUserSnapshot,
} from '../src/services/bharatradius.service.js';

describe('BharatRadius live payload normalizers', () => {
  it('maps live A-01/A-03 profile fields including customerNo, popName, macLock, kyc, and plan speeds', () => {
    const profile = normalizeSubscriberProfile(
      {
        match: {
          subscriberId: '6b22b4a7940dc95878ff037e',
          tenantId: '6b05e2fa554d67fd09f84e06',
          customerNo: 'C001054',
          name: 'vikashcheda',
          phone: '+917629939073',
          address: {
            line1: '- Near Citizenship school, seppa, , -790102, Seppa,,Arunachal Pradesh,India',
            city: 'East Kameng',
            state: 'Arunachal Pradesh',
            pincode: '790102',
          },
          popName: null,
          username: 'vikashcheda',
          connectionType: 'pppoe',
          billingType: 'prepaid',
          status: 'active',
          expired: false,
          expiresAt: '2027-01-16T18:29:59.000Z',
          plan: { id: '6b097eacc76d4dd4f5e2a83b', name: 'FAB5-35MB', downloadKbps: 35000, uploadKbps: 35000, validityDays: 30 },
          reseller: { id: '6b070e07f2ce6b6c39e44326', code: 'R-0002', name: 'Xtreme fiber YYL' },
          macLock: '50:2B:73:DF:30:40',
          kyc: { status: 'pending', cafNo: 'CAF-100', aadhaar: 'XXXX-XXXX-4821' },
        },
        assurance: 'low',
      },
      '7629939073'
    );

    expect(profile).not.toBeNull();
    expect(profile?.customer_number).toBe('C001054');
    expect(profile?.mac_binding).toBe('50:2B:73:DF:30:40');
    expect(profile?.kyc_caf_no).toBe('CAF-100');
    expect(profile?.masked_aadhaar).toBe('XXXX-XXXX-4821');
    expect(profile?.plan_download_kbps).toBe(35000);
    expect(profile?.reseller_code).toBe('R-0002');
    expect(profile?.address).not.toMatch(/^-|,,/);
  });

  it('sanitizes live A-04 snapshot, preserves framedIp/mac/popName/cpe=null, and strips staff-only fields', () => {
    const snap = sanitizeEndUserSnapshot({
      online: true,
      status: 'active',
      expired: false,
      expiresAt: '2027-01-16T18:29:59.000Z',
      lastSession: {
        startedAt: '2026-12-19T06:00:28.000Z',
        updatedAt: '2026-12-21T15:45:29.000Z',
        stoppedAt: null,
        nasIp: '103.109.222.166',
        framedIp: '10.10.50.212',
        mac: '50:2B:73:DF:30:40',
      },
      rejects: [{ reason: 'Wrong password' }],
      nas: {
        id: '6b0714aff2ce6b6c39e44331',
        name: 'extrem',
        ip: '103.109.222.166',
        popName: 'Seppa',
        status: 'up',
        openSessions: 36,
      },
      incident: null,
      cpe: { online: null, lastInformAt: null, wifi: null, opticalRxDbm: null },
    });

    expect(snap.online).toBe(true);
    expect(snap.lastSession?.framedIp).toBe('10.10.50.212');
    expect(snap.lastSession?.mac).toBe('50:2B:73:DF:30:40');
    expect((snap as any).rejects).toBeUndefined();
    expect((snap.nasStatus as any)?.ip).toBeUndefined();
    expect(snap.nasStatus?.popName).toBe('Seppa');
    expect(snap.cpe?.wifi).toBeNull();
  });

  it('converts integer paise to INR and handles unlimited usage cycle=null', () => {
    expect(paiseToInr(59900)).toBe(599);
    expect(bytesToGb(1073741824)).toBe(1);
    expect(cleanDisplayAddress('- Near school, , -790102,,India')).toBe('Near school, 790102, India');

    const usage = normalizeUsageAndSessions(
      {
        days: [{ day: '2026-12-21', uploadBytes: 1073741824, downloadBytes: 2147483648, sessionSecs: 3600 }],
        cycle: null,
      },
      { items: [] },
      7
    );
    expect(usage.totalUsedGb).toBe(3);
    expect(usage.cycle).toBeNull();

    const plans = normalizePlans({
      items: [{ id: 'p1', name: 'FAB5-100', downloadKbps: 100000, uploadKbps: 100000, validityDays: 30, pricePaise: 59900, current: true }],
    });
    expect(plans[0].priceInr).toBe(599);
    expect(plans[0].downloadMbps).toBe(100);

    const bills = normalizeBills(
      { items: [{ id: 'i1', number: 'INV-1', totalPaise: 59900, paidPaise: 0, balancePaise: 59900, status: 'issued' }] },
      { items: [] },
      { items: [] }
    );
    expect(bills.amountDueInr).toBe(599);

    const flatPayments = normalizeEndUserPayments({
      invoices: [{ id: 'i1', number: 'INV-1', totalPaise: 59900, status: 'paid', issueDate: '2026-12-04' }],
    });
    expect(flatPayments[0].amount).toBe(599);
  });

  it('rehydrates Date fields after a Redis JSON.parse(JSON.stringify(...)) round-trip', () => {
    const fresh = normalizeSubscriberProfile(
      {
        subscriberId: 'sub-1',
        name: 'Rajesh Sharma',
        expiresAt: '2027-01-16T18:29:59.000Z',
        createdAt: '2025-05-01T10:00:00.000Z',
      },
      '7629939073'
    );
    const fromRedis = JSON.parse(JSON.stringify(fresh));
    expect(typeof fromRedis.plan_expiry).toBe('string');

    const rehydrated = rehydrateSubscriberProfile(fromRedis);
    expect(rehydrated?.plan_expiry).toBeInstanceOf(Date);
    expect(rehydrated?.plan_expiry?.toISOString()).toBe('2027-01-16T18:29:59.000Z');
    expect(rehydrated?.subscriber_created_at).toBeInstanceOf(Date);
    expect(rehydrated?.subscriber_created_at?.toISOString()).toBe('2025-05-01T10:00:00.000Z');
    expect(rehydrateSubscriberProfile(null)).toBeNull();
  });

  it('preserves structured address_details and strips redundant trailing state/country from line1', () => {
    const profile = normalizeSubscriberProfile(
      {
        subscriberId: 'sub-addr-1',
        name: 'SHEWANTRAO TAYADE',
        address: {
          line1: 'ADDITIONAL DISTRICT COURT MRHKAR,,Maharashtra,India',
          line2: null,
          city: 'Buldhana',
          district: null,
          state: 'Maharashtra',
          pincode: '443301',
          lat: null,
          lng: null,
        },
      },
      '9049170188'
    );

    expect(profile?.address_details).toEqual({
      line1: 'ADDITIONAL DISTRICT COURT MRHKAR',
      line2: null,
      city: 'Buldhana',
      district: null,
      state: 'Maharashtra',
      pincode: '443301',
    });
  });
});
