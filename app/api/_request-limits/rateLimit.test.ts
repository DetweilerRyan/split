import { describe, expect, it, vi } from 'vitest';

import { isRateLimited } from './rateLimit';

describe('isRateLimited', () => {
  it('blocks after the limit within the window and recovers after it', () => {
    expect(isRateLimited('k', 2, 1000, 0)).toBe(false);
    expect(isRateLimited('k', 2, 1000, 1)).toBe(false);
    expect(isRateLimited('k', 2, 1000, 2)).toBe(true);
    expect(isRateLimited('k', 2, 1000, 2000)).toBe(false);
  });

  it('lets a hit leave the window once exactly `windowMs` has passed', () => {
    expect(isRateLimited('edge', 1, 1000, 0)).toBe(false);
    expect(isRateLimited('edge', 1, 1000, 999)).toBe(true);
    expect(isRateLimited('edge', 1, 1000, 1000)).toBe(false);
  });

  it("doesn't count a refused call toward the window", () => {
    expect(isRateLimited('refused', 1, 1000, 0)).toBe(false);
    expect(isRateLimited('refused', 1, 1000, 500)).toBe(true);
    expect(isRateLimited('refused', 1, 1000, 1000)).toBe(false);
  });

  it('keeps at most 1000 keys, forgetting idle ones first and then the oldest', async () => {
    // A fresh module, so no other test's keys are in it.
    vi.resetModules();
    const { isRateLimited: limited } = await import('./rateLimit');
    for (let i = 0; i < 998; i++) limited(`ip-${i}`, 1, 1000, 5000);
    limited('idle-a', 1, 1000, 0);
    limited('idle-b', 1, 1000, 0);

    // Full: the two idle keys go, though they're the newest, and the active ones stay.
    limited('new-1', 1, 1000, 5000);
    expect(limited('ip-0', 1, 1000, 5001)).toBe(true);

    // Full of active keys: the oldest, ip-0, goes, so it starts afresh.
    limited('new-2', 1, 1000, 5002);
    limited('new-3', 1, 1000, 5003);
    expect(limited('ip-0', 1, 1000, 5004)).toBe(false);
  });
});
