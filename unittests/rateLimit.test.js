import { describe, test, expect, beforeEach } from '@jest/globals';
import { RateLimiter } from '../server/src/middleware/rateLimit.js';

// Risk R7: rate limiter must block abuse but not legitimate traffic.
// We test the RateLimiter class directly since the middleware wraps a singleton instance.

describe('RateLimiter', () => {
  let limiter;

  beforeEach(() => {
    limiter = new RateLimiter(3, 60000); // 3 requests per 60-second window
  });

  describe('isAllowed', () => {
    test('allows the first request from an unknown IP', () => {
      expect(limiter.isAllowed('1.2.3.4')).toBe(true);
    });

    test('allows requests up to the limit', () => {
      expect(limiter.isAllowed('1.2.3.4')).toBe(true); // 1
      expect(limiter.isAllowed('1.2.3.4')).toBe(true); // 2
      expect(limiter.isAllowed('1.2.3.4')).toBe(true); // 3 — exactly at limit
    });

    test('blocks the request that exceeds the limit', () => {
      limiter.isAllowed('1.2.3.4'); // 1
      limiter.isAllowed('1.2.3.4'); // 2
      limiter.isAllowed('1.2.3.4'); // 3
      expect(limiter.isAllowed('1.2.3.4')).toBe(false); // 4 — over limit
    });

    test('tracks different IPs independently', () => {
      limiter.isAllowed('10.0.0.1');
      limiter.isAllowed('10.0.0.1');
      limiter.isAllowed('10.0.0.1');
      expect(limiter.isAllowed('10.0.0.1')).toBe(false); // exhausted
      expect(limiter.isAllowed('10.0.0.2')).toBe(true);  // different IP — unaffected
    });

    test('expired requests are not counted after the window resets', () => {
      const shortLimiter = new RateLimiter(1, 80); // 1 req per 80ms
      expect(shortLimiter.isAllowed('1.2.3.4')).toBe(true);
      expect(shortLimiter.isAllowed('1.2.3.4')).toBe(false); // blocked

      return new Promise((resolve) => {
        setTimeout(() => {
          expect(shortLimiter.isAllowed('1.2.3.4')).toBe(true); // window reset
          resolve();
        }, 120);
      });
    });
  });

  describe('getRemainingRequests', () => {
    test('returns maxRequests for an IP with no prior requests', () => {
      expect(limiter.getRemainingRequests('9.9.9.9')).toBe(3);
    });

    test('decrements by one after each allowed request', () => {
      limiter.isAllowed('1.2.3.4');
      expect(limiter.getRemainingRequests('1.2.3.4')).toBe(2);
      limiter.isAllowed('1.2.3.4');
      expect(limiter.getRemainingRequests('1.2.3.4')).toBe(1);
    });

    test('returns 0 when the limit is fully consumed', () => {
      limiter.isAllowed('1.2.3.4');
      limiter.isAllowed('1.2.3.4');
      limiter.isAllowed('1.2.3.4');
      expect(limiter.getRemainingRequests('1.2.3.4')).toBe(0);
    });
  });

  describe('getResetTime', () => {
    test('returns 0 for an IP with no recorded requests', () => {
      expect(limiter.getResetTime('9.9.9.9')).toBe(0);
    });

    test('returns a timestamp in the future after a request', () => {
      const before = Date.now();
      limiter.isAllowed('1.2.3.4');
      const resetTime = limiter.getResetTime('1.2.3.4');
      expect(resetTime).toBeGreaterThan(before);
    });

    test('reset time is approximately windowMs from the first request', () => {
      const before = Date.now();
      limiter.isAllowed('1.2.3.4');
      const resetTime = limiter.getResetTime('1.2.3.4');
      const elapsed = resetTime - before;
      expect(elapsed).toBeGreaterThanOrEqual(59000);
      expect(elapsed).toBeLessThanOrEqual(61000);
    });
  });
});
