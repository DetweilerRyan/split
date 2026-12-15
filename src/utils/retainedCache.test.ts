import { describe, expect, it } from 'vitest';

import { createRetainedCache } from './retainedCache';
import { controlledLoads, settled } from './retainedCache.testing';
import { fakeScheduler } from './scheduler.testing';

const config = { restAfterMs: 5000, evictAfterMs: 120_000 };

/** A cache over loads the test settles by hand, timed by a scheduler it advances by hand. */
function cacheUnderTest(delays = config) {
  const loads = controlledLoads<'lupa' | 'joes'>();
  const scheduler = fakeScheduler();
  const cache = createRetainedCache({ load: loads.load, scheduler }, delays);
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

  it('still disposes of and drops a value whose rest throws as it is evicted', async () => {
    const { cache, scheduler, calls } = cacheUnderTest({ restAfterMs: 5000, evictAfterMs: 1000 });
    cache.retain('lupa').release();
    calls[0]?.resolve();
    await settled();
    calls[0]?.throwFrom('rest');

    expect(() => scheduler.advance(1000)).toThrow('lupa#1 could not rest.');

    expect(calls[0]?.events).toEqual(['rest', 'dispose']);
    expect(scheduler.pending()).toBe(0);
    void cache.read('lupa');
    expect(calls.map(({ value }) => value)).toEqual(['lupa#1', 'lupa#2']);
  });

  it('rests a value just before disposing of it when its eviction delay is the shorter', async () => {
    const { cache, scheduler, calls } = cacheUnderTest({ restAfterMs: 5000, evictAfterMs: 1000 });
    cache.retain('lupa').release();
    calls[0]?.resolve();
    await settled();

    scheduler.advance(999);
    expect(calls[0]?.events).toEqual([]);
    scheduler.advance(1);
    expect(calls[0]?.events).toEqual(['rest', 'dispose']);
    scheduler.advance(10_000);

    expect(calls[0]?.events).toEqual(['rest', 'dispose']);
    expect(scheduler.pending()).toBe(0);
  });

  it('waits to rest a value while it has work in flight, then rests it on the delay from when it went idle', async () => {
    const { cache, scheduler, calls } = cacheUnderTest();
    const shown = cache.retain('lupa');
    calls[0]?.resolve();
    await settled();
    calls[0]?.busy();

    shown.release();
    scheduler.advance(60_000);
    expect(calls[0]?.events).toEqual([]);
    calls[0]?.idle();
    scheduler.advance(config.restAfterMs - 1);
    expect(calls[0]?.events).toEqual([]);
    scheduler.advance(1);
    expect(calls[0]?.events).toEqual(['rest']);
    scheduler.advance(config.evictAfterMs - 60_000 - config.restAfterMs);

    expect(calls[0]?.events).toEqual(['rest', 'dispose']);
    expect(scheduler.pending()).toBe(0);
  });

  it('stops waiting for a value that stays busy once its eviction delay passes from its release, and rests and disposes of it', async () => {
    const { cache, scheduler, calls } = cacheUnderTest();
    const shown = cache.retain('lupa');
    calls[0]?.resolve();
    await settled();
    calls[0]?.busy();

    shown.release();
    scheduler.advance(config.evictAfterMs - 1);
    expect(calls[0]?.events).toEqual([]);
    scheduler.advance(1);

    expect(calls[0]?.events).toEqual(['rest', 'dispose']);
    expect(scheduler.pending()).toBe(0);
    calls[0]?.idle();
    expect(calls[0]?.events).toEqual(['rest', 'dispose']);
  });

  it('waits again when its rest delay ends for a value that turned busy after it started', async () => {
    const { cache, scheduler, calls } = cacheUnderTest();
    cache.retain('lupa').release();
    calls[0]?.resolve();
    await settled();
    scheduler.advance(1000);
    calls[0]?.busy();

    scheduler.advance(config.restAfterMs);
    expect(calls[0]?.events).toEqual([]);
    calls[0]?.idle();

    expect(calls[0]?.events).toEqual(['rest']);
  });

  // Found by a soak run on #389.
  it('rests no value it has disposed of, though the value calls a cancelled wait back', async () => {
    const { cache, scheduler, calls } = cacheUnderTest({ restAfterMs: 1, evictAfterMs: 10 });
    void cache.read('lupa');
    calls[0]?.resolve();
    await settled();
    calls[0]?.busy();
    calls[0]?.ignoreStops();

    // Evicted while it waits to rest; the wait it stopped is still called back.
    scheduler.advance(10);
    calls[0]?.idle();
    scheduler.advance(10);

    expect(calls[0]?.events).toEqual(['rest', 'dispose']);
  });

  it('stops waiting for a busy value once it is retained again', async () => {
    const { cache, scheduler, calls } = cacheUnderTest();
    const first = cache.retain('lupa');
    calls[0]?.resolve();
    await settled();
    calls[0]?.busy();
    first.release();

    const second = cache.retain('lupa');
    calls[0]?.idle();
    scheduler.advance(10 * config.evictAfterMs);

    expect(calls[0]?.events).toEqual([]);
    second.release();
    scheduler.advance(config.evictAfterMs);
    expect(calls[0]?.events).toEqual(['rest', 'dispose']);
  });

  it('counts no holder when waking throws, and still rests and disposes of the value', async () => {
    const { cache, scheduler, calls } = cacheUnderTest();
    cache.retain('lupa').release();
    calls[0]?.resolve();
    await settled();
    scheduler.advance(config.restAfterMs);
    calls[0]?.throwFrom('wake');

    expect(() => cache.retain('lupa')).toThrow('lupa#1 could not wake.');
    scheduler.advance(config.evictAfterMs);

    expect(calls[0]?.events).toEqual(['rest', 'wake', 'rest', 'dispose']);
    expect(scheduler.pending()).toBe(0);
  });

  it('still disposes of a value on time when resting throws', async () => {
    const { cache, scheduler, calls } = cacheUnderTest();
    cache.retain('lupa').release();
    calls[0]?.resolve();
    await settled();
    calls[0]?.throwFrom('rest');

    expect(() => scheduler.advance(config.restAfterMs)).toThrow('lupa#1 could not rest.');
    scheduler.advance(config.evictAfterMs - config.restAfterMs);

    expect(calls[0]?.events).toEqual(['rest', 'dispose']);
    expect(scheduler.pending()).toBe(0);
  });

  it('still drops a value whose dispose throws, so the next read loads it again', async () => {
    const { cache, scheduler, calls } = cacheUnderTest();
    cache.retain('lupa').release();
    calls[0]?.resolve();
    await settled();
    scheduler.advance(config.restAfterMs);
    calls[0]?.throwFrom('dispose');

    expect(() => scheduler.advance(config.evictAfterMs)).toThrow('lupa#1 could not dispose.');
    void cache.read('lupa');

    expect(calls.map(({ value }) => value)).toEqual(['lupa#1', 'lupa#2']);
  });

  it('treats a value that throws when asked if it is idle as idle, so it is still let go', async () => {
    const { cache, scheduler, calls } = cacheUnderTest();
    const shown = cache.retain('lupa');
    calls[0]?.resolve();
    await settled();
    calls[0]?.throwFrom('whenIdle');

    expect(() => shown.release()).toThrow('lupa#1 could not tell when it is idle.');
    expect(() => scheduler.advance(config.restAfterMs)).toThrow(
      'lupa#1 could not tell when it is idle.',
    );
    // Eviction doesn't ask.
    scheduler.advance(config.evictAfterMs - config.restAfterMs);

    expect(calls[0]?.events).toEqual(['rest', 'dispose']);
  });

  it('still resolves a value whose whenIdle throws as its load settles, and throws the error on from a timer', async () => {
    const { cache, scheduler, calls } = cacheUnderTest();
    const read = cache.read('lupa');
    calls[0]?.throwFrom('whenIdle');
    calls[0]?.resolve();

    await expect(read).resolves.toBe('lupa#1');
    expect(() => scheduler.advance(0)).toThrow('lupa#1 could not tell when it is idle.');
    // The rest delay asks again whether it's idle, which throws again, but it still rests.
    expect(() => scheduler.advance(config.restAfterMs)).toThrow(
      'lupa#1 could not tell when it is idle.',
    );
    // Eviction doesn't ask.
    scheduler.advance(config.evictAfterMs - config.restAfterMs);
    expect(calls[0]?.events).toEqual(['rest', 'dispose']);
  });

  it('gives each cache values of its own', () => {
    const loads = controlledLoads<'lupa'>();
    const scheduler = fakeScheduler();

    void createRetainedCache({ load: loads.load, scheduler }, config).read('lupa');
    void createRetainedCache({ load: loads.load, scheduler }, config).read('lupa');

    expect(loads.calls.map(({ value }) => value)).toEqual(['lupa#1', 'lupa#2']);
  });

  it.each([
    ['a rest delay', { restAfterMs: 1.5, evictAfterMs: 120_000 }, '1.5'],
    ['an eviction delay', { restAfterMs: 5000, evictAfterMs: -1 }, '-1'],
  ])('refuses %s no timer keeps when it is made, before it loads anything', (_, delays, shown) => {
    const loads = controlledLoads<'lupa'>();

    expect(() =>
      createRetainedCache({ load: loads.load, scheduler: fakeScheduler() }, delays),
    ).toThrow(
      new RangeError(
        `A timer's delay must be a whole number of milliseconds from 0 to 2147483647, not "${shown}".`,
      ),
    );
    expect(loads.calls).toEqual([]);
  });
});
