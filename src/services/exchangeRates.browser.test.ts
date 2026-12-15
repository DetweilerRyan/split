import { describe, expect, it } from 'vitest';

import { type CachedRate, rateSources } from './exchangeRates';

// The cache only performs IndexedDB's effects, so this test passes it the real window, as
// docs/engineering/testing/unit-testing.md says.
describe("rateSources' cache", () => {
  it('keeps a rate in IndexedDB, and reads it back, as a later visit would', async () => {
    const key = `EUR:USD-${crypto.randomUUID()}`;
    const rate: CachedRate = {
      base: 'EUR',
      quote: 'USD',
      rate: 1.05,
      date: '2026-11-24',
      fetchedAt: 1_764_000_000_000,
    };

    await rateSources(window).cache.write(key, rate);

    await expect(rateSources(window).cache.read(key)).resolves.toStrictEqual(rate);
  });

  it('reads nothing for a rate it never kept', async () => {
    await expect(
      rateSources(window).cache.read(`EUR:JPY-${crypto.randomUUID()}`),
    ).resolves.toBeUndefined();
  });
});
