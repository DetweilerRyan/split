import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';

/**
 * Calls for two keys, each some milliseconds after the one before, as a monotonic clock gives. So
 * few keys and gaps this short make a key reach its limit, and pass it, often.
 */
const calls = fc.array(fc.record({ key: fc.constantFrom('a', 'b'), after: fc.nat({ max: 10 }) }), {
  maxLength: 60,
});

describe('isRateLimited', () => {
  it('lets through each call that finds fewer than `limit` let through in the window before it', async () => {
    await fc.assert(
      fc.asyncProperty(
        calls,
        fc.integer({ min: 1, max: 3 }),
        fc.integer({ min: 1, max: 20 }),
        async (sequence, limit, windowMs) => {
          // A fresh module, so no other run's keys are in it.
          vi.resetModules();
          const { isRateLimited } = await import('./rateLimit');
          const accepted = new Map<string, readonly number[]>();
          let now = 0;
          for (const { key, after } of sequence) {
            now += after;
            const earlier = accepted.get(key) ?? [];
            const inWindow = earlier.filter((time) => now - time < windowMs).length;

            expect(isRateLimited(key, limit, windowMs, now)).toBe(inWindow >= limit);
            if (inWindow < limit) accepted.set(key, [...earlier, now]);
          }
        },
      ),
    );
  });
});
