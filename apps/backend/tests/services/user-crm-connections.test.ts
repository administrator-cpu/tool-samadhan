import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { UserService } from '../../src/services/user.service.js';
import { UserController } from '../../src/controllers/user.controller.js';
import { inMemoryCache } from '../../src/utils/cache.js';
import { env } from '../../src/config/environment.js';
import { UserRole } from '../../src/types/dto.js';

describe('CRM Customer Connections Lookup & Caching', () => {
  const originalFetch = global.fetch;
  const originalCrmNewApiUrl = env.crmNewApiUrl;

  beforeEach(() => {
    vi.clearAllMocks();
    env.crmNewApiUrl = 'https://connect-api.fab5connect.com/api/crm/samadhan/customer-connections';
    inMemoryCache.delete('crm-connections:ENET SOLUTIONS');
    inMemoryCache.delete('crm-connections:UNLINKED CUSTOMER');
    inMemoryCache.delete('crm-connections:FLAKY CUSTOMER');
  });

  afterEach(() => {
    global.fetch = originalFetch;
    env.crmNewApiUrl = originalCrmNewApiUrl;
    vi.restoreAllMocks();
  });

  describe('UserService.getCustomerConnectionsFromCrm', () => {
    it('maps bEndBtsId and serves subsequent calls from in-memory cache', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        statusText: 'OK',
        text: async () =>
          JSON.stringify({
            success: true,
            connections: [
              {
                crmConnectionId: 'conn-1',
                fabCircuitId: 'FAB14072026CMDK',
                opportunityId: 'OPP-101',
                serviceType: 'ILL',
                bandwidth: '100 Mbps',
                technicalDetails: {
                  aEnd: { btsId: 'BTS-A-01' },
                  bEnd: { btsId: 'BTS-B-99' },
                },
              },
            ],
          }),
      } as any);
      global.fetch = fetchMock;

      const first = await UserService.getCustomerConnectionsFromCrm('Enet Solutions');
      const second = await UserService.getCustomerConnectionsFromCrm('  enet solutions  ');

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(first).toEqual({
        crmFound: true,
        connections: [
          {
            id: 'conn-1',
            fabCircuitId: 'FAB14072026CMDK',
            opportunityId: 'OPP-101',
            serviceType: 'ILL',
            bandwidth: '100 Mbps',
            aEndBtsId: 'BTS-A-01',
            bEndBtsId: 'BTS-B-99',
          },
        ],
      });
      expect(second).toEqual(first);
    });

    it('returns crmFound: false on 404 Customer not found and caches the miss', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        statusText: 'Not Found',
        text: async () => JSON.stringify({ success: false, message: 'Customer not found' }),
      } as any);
      global.fetch = fetchMock;

      const first = await UserService.getCustomerConnectionsFromCrm('Unlinked Customer');
      const second = await UserService.getCustomerConnectionsFromCrm('Unlinked Customer');

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(first).toEqual({ crmFound: false, connections: [] });
      expect(second).toEqual(first);
    });

    it('throws on upstream CRM 500 without poisoning the cache', async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce({
          ok: false,
          status: 500,
          statusText: 'Internal Server Error',
          text: async () => JSON.stringify({ success: false, message: 'CRM failure' }),
        } as any)
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          statusText: 'OK',
          text: async () => JSON.stringify({ success: true, connections: [] }),
        } as any);
      global.fetch = fetchMock;

      await expect(UserService.getCustomerConnectionsFromCrm('Flaky Customer')).rejects.toThrow(
        /CRM API error: 500/
      );

      const retry = await UserService.getCustomerConnectionsFromCrm('Flaky Customer');
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(retry).toEqual({ crmFound: true, connections: [] });
    });

    it('guards empty or whitespace customer names without calling fetch', async () => {
      const fetchMock = vi.fn();
      global.fetch = fetchMock;

      const res = await UserService.getCustomerConnectionsFromCrm('   ');
      expect(fetchMock).not.toHaveBeenCalled();
      expect(res).toEqual({ crmFound: false, connections: [] });
    });
  });

  describe('UserController.getCustomerConnectionsById', () => {
    it('short-circuits END_USER subscribers without calling CRM', async () => {
      vi.spyOn(UserService, 'getCustomerUserByRowId').mockResolvedValue({
        id: '10',
        name: 'Subscriber One',
        role: UserRole.END_USER,
      } as any);
      const crmSpy = vi.spyOn(UserService, 'getCustomerConnectionsFromCrm');

      const json = vi.fn();
      const status = vi.fn().mockReturnValue({ json });
      const res = { status } as any;
      const next = vi.fn();

      await UserController.getCustomerConnectionsById({ params: { id: '42' } } as any, res, next);

      expect(crmSpy).not.toHaveBeenCalled();
      expect(status).toHaveBeenCalledWith(200);
      expect(json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          data: { connections: [], crmFound: false },
        })
      );
    });

    it('returns 502 when CRM lookup fails for a B2B customer', async () => {
      vi.spyOn(UserService, 'getCustomerUserByRowId').mockResolvedValue({
        id: '11',
        name: 'Enet Solutions',
        role: UserRole.USER,
      } as any);
      vi.spyOn(UserService, 'getCustomerConnectionsFromCrm').mockRejectedValue(
        new Error('CRM API error: 503')
      );

      const json = vi.fn();
      const status = vi.fn().mockReturnValue({ json });
      const res = { status } as any;
      const next = vi.fn();

      await UserController.getCustomerConnectionsById({ params: { id: '43' } } as any, res, next);

      expect(next).not.toHaveBeenCalled();
      expect(status).toHaveBeenCalledWith(502);
      expect(json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
        })
      );
    });
  });
});
