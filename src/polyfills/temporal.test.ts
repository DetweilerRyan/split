import { describe, expect, it, vi } from 'vitest';

import { loadTemporalPolyfill } from './temporal';

describe('loadTemporalPolyfill', () => {
  it('loads the polyfill where there is no Temporal', async () => {
    const load = vi.fn(() => Promise.resolve('polyfill'));
    await expect(loadTemporalPolyfill({}, load)).resolves.toBeUndefined();
    expect(load).toHaveBeenCalledOnce();
  });

  it('loads nothing where Temporal is built in', async () => {
    const load = vi.fn(() => Promise.resolve('polyfill'));
    await expect(loadTemporalPolyfill({ Temporal: {} }, load)).resolves.toBeUndefined();
    expect(load).not.toHaveBeenCalled();
  });

  it('fails when the polyfill fails to download, so the page reports it', async () => {
    const failure = new Error('Loading chunk failed.');
    await expect(loadTemporalPolyfill({}, () => Promise.reject(failure))).rejects.toBe(failure);
  });
});
