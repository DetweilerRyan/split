import { describe, expect, it } from 'vitest';
import { createRetainedCache } from './retainedCache';
import { controlledLoads, settled } from './retainedCache.testing';
import { fakeScheduler } from './scheduler.testing';

const config = { restAfterMs: 5000, evictAfterMs: 120_000 };

/** A cache over loads the test settles by hand, timed by a scheduler it advances by hand. */
function cacheUnderTest(delays = config) {
  const loads = controlledLoads<'lupa' | 'joes'>();
  const scheduler = fakeScheduler();
  const cache = createRetainedCache(loads.load, delays, scheduler);
  return { cache, scheduler, calls: loads.calls };
}

describe('createRetainedCache', () => {
  it('loads a key once, and gives every read and retain of it the same promise', async () => {
    const { cache, calls } = cacheUnderTest();

    const read = cache.read('lupa');
    const retained = cache.retain('lupa');
    calls[0]?.resolve();

    expect(retained.value).toBe(read);
    expect(cache.read('lupa')).toBe(read);
    await expect(read).resolves.toBe('lupa#1');
    expect(calls.map(({ key }) => key)).toEqual(['lupa']);
  });

  it('loads each key apart', async () => {
    const { cache, calls } = cacheUnderTest();

    const lupa = cache.read('lupa');
    const joes = cache.read('joes');
    calls[1]?.resolve();
    calls[0]?.resolve();

    await expect(lupa).resolves.toBe('lupa#1');
    await expect(joes).resolves.toBe('joes#2');
  });

  it('keeps a retained value however long passes, and rests it, then disposes of it, after its last release', async () => {
    const { cache, scheduler, calls } = cacheUnderTest();
    const first = cache.retain('lupa');
    const second = cache.retain('lupa');
    calls[0]?.resolve();
    await settled();

    scheduler.advance(10 * config.evictAfterMs);
    first.release();
    scheduler.advance(10 * config.evictAfterMs);
    expect(calls[0]?.events).toEqual([]);

    second.release();
    scheduler.advance(config.restAfterMs - 1);
    expect(calls[0]?.events).toEqual([]);
    scheduler.advance(1);
    expect(calls[0]?.events).toEqual(['rest']);
    scheduler.advance(config.evictAfterMs - config.restAfterMs - 1);
    expect(calls[0]?.events).toEqual(['rest']);
    scheduler.advance(1);
    expect(calls[0]?.events).toEqual(['rest', 'dispose']);
    expect(scheduler.pending()).toBe(0);
  });

  it('reuses a value retained again before it is disposed of, waking it if it rested', async () => {
    const { cache, scheduler, calls } = cacheUnderTest();
    cache.retain('lupa').release();
    calls[0]?.resolve();
    await settled();

    scheduler.advance(config.restAfterMs - 1);
    const early = cache.retain('lupa');
    expect(calls[0]?.events).toEqual([]);
    early.release();
    scheduler.advance(config.evictAfterMs - 1);
    const late = cache.retain('lupa');

    expect(calls[0]?.events).toEqual(['rest', 'wake']);
    expect(scheduler.pending()).toBe(0);
    await expect(late.value).resolves.toBe('lupa#1');
    expect(calls).toHaveLength(1);
  });

  it('loads a key again once its value is disposed of', async () => {
    const { cache, scheduler, calls } = cacheUnderTest();
    cache.retain('lupa').release();
    calls[0]?.resolve();
    await settled();
    scheduler.advance(config.evictAfterMs);

    const again = cache.read('lupa');
    calls[1]?.resolve();

    await expect(again).resolves.toBe('lupa#2');
    expect(calls[0]?.events).toEqual(['rest', 'dispose']);
  });

  it('starts an entry a render reads unretained, so one nothing ever retains is disposed of', async () => {
    const { cache, scheduler, calls } = cacheUnderTest();

    void cache.read('lupa');
    calls[0]?.resolve();
    await settled();
    scheduler.advance(config.evictAfterMs);

    expect(calls[0]?.events).toEqual(['rest', 'dispose']);
  });

  it('starts the delays once a load settles, so a slow load is never dropped while awaited', async () => {
    const { cache, scheduler, calls } = cacheUnderTest();
    const read = cache.read('lupa');

    scheduler.advance(10 * config.evictAfterMs);
    expect(cache.read('lupa')).toBe(read);
    expect(scheduler.pending()).toBe(0);
    calls[0]?.resolve();
    await settled();
    scheduler.advance(config.evictAfterMs - 1);

    expect(cache.read('lupa')).toBe(read);
    expect(calls[0]?.events).toEqual(['rest']);
  });

  it('keeps a load released before it settles until its delays pass from when it settled', async () => {
    const { cache, scheduler, calls } = cacheUnderTest();
    cache.retain('lupa').release();

    scheduler.advance(config.evictAfterMs);
    calls[0]?.resolve();
    await settled();
    scheduler.advance(config.restAfterMs - 1);

    expect(calls[0]?.events).toEqual([]);
  });

  it('keeps a failed load failed until the rest delay passes, then loads it again', async () => {
    const { cache, scheduler, calls } = cacheUnderTest();
    const refused = new Error('The room refused the token.');
    const failed = cache.read('lupa');
    calls[0]?.reject(refused);
    await expect(failed).rejects.toBe(refused);

    scheduler.advance(config.restAfterMs - 1);
    expect(cache.read('lupa')).toBe(failed);
    scheduler.advance(1);
    const again = cache.read('lupa');
    calls[1]?.resolve();

    await expect(again).resolves.toBe('lupa#2');
    expect(calls[0]?.events).toEqual([]);
  });

  it('keeps a failed load failed while it is retained', async () => {
    const { cache, scheduler, calls } = cacheUnderTest();
    const retained = cache.retain('lupa');
    calls[0]?.reject(new Error('IndexedDB is unavailable.'));
    await expect(retained.value).rejects.toThrow('IndexedDB is unavailable.');

    scheduler.advance(10 * config.evictAfterMs);
    expect(cache.read('lupa')).toBe(retained.value);
    retained.release();
    scheduler.advance(config.restAfterMs);

    expect(cache.read('lupa')).not.toBe(retained.value);
    expect(calls).toHaveLength(2);
  });

  it('counts a second release of one retain as nothing', async () => {
    const { cache, scheduler, calls } = cacheUnderTest();
    const first = cache.retain('lupa');
    const second = cache.retain('lupa');
    calls[0]?.resolve();
    await settled();

    first.release();
    first.release();
    scheduler.advance(config.evictAfterMs);

    expect(calls[0]?.events).toEqual([]);
    second.release();
    scheduler.advance(config.evictAfterMs);
    expect(calls[0]?.events).toEqual(['rest', 'dispose']);
  });

  it('disposes of a value without resting it when its eviction delay is the shorter', async () => {
    const { cache, scheduler, calls } = cacheUnderTest({ restAfterMs: 5000, evictAfterMs: 1000 });
    cache.retain('lupa').release();
    calls[0]?.resolve();
    await settled();

    scheduler.advance(1000);
    expect(calls[0]?.events).toEqual(['dispose']);
    scheduler.advance(10_000);

    expect(calls[0]?.events).toEqual(['dispose']);
    expect(scheduler.pending()).toBe(0);
  });

  it('gives each cache values of its own', () => {
    const loads = controlledLoads<'lupa'>();
    const scheduler = fakeScheduler();

    void createRetainedCache(loads.load, config, scheduler).read('lupa');
    void createRetainedCache(loads.load, config, scheduler).read('lupa');

    expect(loads.calls.map(({ value }) => value)).toEqual(['lupa#1', 'lupa#2']);
  });
});
