import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PG_POOL_MAX, resolvePgPoolMax } from '../../src/config/environment.js';
import { logger } from '../../src/lib/logger.js';

describe('PostgreSQL Pool Max Configuration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('defaults to 10 when PG_POOL_MAX is unset or empty', () => {
    expect(DEFAULT_PG_POOL_MAX).toBe(10);
    expect(resolvePgPoolMax(undefined)).toBe(10);
    expect(resolvePgPoolMax('')).toBe(10);
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('returns parsed positive integers when PG_POOL_MAX is valid', () => {
    expect(resolvePgPoolMax('10')).toBe(10);
    expect(resolvePgPoolMax('15')).toBe(15);
    expect(resolvePgPoolMax('1')).toBe(1);
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('falls back to 10 and logs an error on invalid, zero, negative, or fractional values', () => {
    for (const bad of ['0', '-5', '1.5', 'abc']) {
      vi.clearAllMocks();
      expect(resolvePgPoolMax(bad)).toBe(10);
      expect(logger.error).toHaveBeenCalledTimes(1);
    }
  });
});
