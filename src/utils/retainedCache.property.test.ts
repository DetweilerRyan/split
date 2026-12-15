import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { type Retained, createRetainedCache } from './retainedCache';
import { controlledLoads, settled } from './retainedCache.testing';
import { fakeScheduler } from './scheduler.testing';

const keys = ['a', 'b'] as const;
type Key = (typeof keys)[number];

/**
 * What a test does to the cache, or to the loads and the time behind it, in one step. Retains,
 * settles and advances come often, so a value is often woken from rest before it's disposed of.
 */
const step = fc.oneof(
  { arbitrary: fc.record({ kind: fc.constant('read'), key: fc.constantFrom(...keys) }), weight: 1 },
  {
    arbitrary: fc.record({ kind: fc.constant('retain'), key: fc.constantFrom(...keys) }),
    weight: 3,
  },
  // The nth retain so far, released whether or not it was before, since a second release counts as nothing.
  { arbitrary: fc.record({ kind: fc.constant('release'), nth: fc.nat() }), weight: 2 },
  // The nth load still pending, resolved or, less often, rejected.
  {
    arbitrary: fc.record({
      kind: fc.constant('settle'),
      nth: fc.nat(),
      fails: fc.nat({ max: 3 }).map((n) => n === 0),
    }),
    weight: 2,
  },
  { arbitrary: fc.record({ kind: fc.constant('advance'), ms: fc.nat({ max: 60 }) }), weight: 3 },
  // The nth loaded value not yet disposed of gets work in flight, such as a room's edits, or a
  // change of its sync status just after it stopped showing.
  { arbitrary: fc.record({ kind: fc.constant('busy'), nth: fc.nat() }), weight: 1 },
  // The nth busy value finishes its work, as a room's edits reach the server.
  { arbitrary: fc.record({ kind: fc.constant('idle'), nth: fc.nat() }), weight: 1 },
);

/** Delays shorter, equal and longer than each other, and than the steps' advances. */
const delays = fc.record({
  restAfterMs: fc.nat({ max: 80 }),
  evictAfterMs: fc.nat({ max: 160 }),
});

/** A retain or read the test made, and the load whose value it should give. */
type Handed = {
  readonly load: number;
  readonly outcome: Promise<{ readonly value: string } | { readonly error: unknown }>;
};

/** Settles `promise` into a value now, so a rejected one is handled before its turn. */
function outcomeOf(promise: Promise<string>): Handed['outcome'] {
  return promise.then(
    (value) => ({ value }),
    (error: unknown) => ({ error }),
  );
}

describe('createRetainedCache', () => {
  it('never disposes of a retained value, rests a busy one only to dispose of it, disposes of each at most once, and leaves nothing once all is released and the delays pass', async () => {
    await fc.assert(
      fc.asyncProperty(
        delays,
        fc.array(step, { maxLength: 40, size: 'medium' }),
        async (config, steps) => {
          const { load, calls } = controlledLoads<Key>();
          const scheduler = fakeScheduler();
          const cache = createRetainedCache({ load, scheduler }, config);
          const retains: { readonly load: number; readonly retained: Retained<string> }[] = [];
          const released = new Set<number>();
          const handed: Handed[] = [];
          const settledLoads = new Map<number, 'resolved' | 'rejected'>();
          const busy = new Set<number>();
          // The fake scheduler's time, and when each loaded value was last let go.
          let clock = 0;
          const letGoAt = new Map<number, number>();

          /** The load the cache's entry at `key` came from: the key's latest. */
          function latestFor(key: Key) {
            return calls.findLastIndex((call) => call.key === key);
          }
          function heldBy(loadIndex: number) {
            return retains.filter((r, nth) => r.load === loadIndex && !released.has(nth)).length;
          }
          /** Each of a load's past values is gone: disposed of, or failed with nothing holding it. */
          function gone(loadIndex: number) {
            return (
              calls[loadIndex]?.events.includes('dispose') === true ||
              (settledLoads.get(loadIndex) === 'rejected' && heldBy(loadIndex) === 0)
            );
          }
          /** Opens the cache's entry at `key`, checking it loads only when the key's last value is gone. */
          function open<T>(key: Key, use: () => T) {
            const before = latestFor(key);
            const loadsBefore = calls.length;
            const result = use();
            if (calls.length > loadsBefore) {
              expect(before === -1 || gone(before)).toBe(true);
            }
            return { result, load: latestFor(key) };
          }

          for (const action of steps) {
            const busyBefore = new Set(busy);
            const eventsBefore = calls.map((call) => call.events.length);
            switch (action.kind) {
              case 'read': {
                const { result, load: from } = open(action.key, () => cache.read(action.key));
                handed.push({ load: from, outcome: outcomeOf(result) });
                break;
              }
              case 'retain': {
                const { result, load: from } = open(action.key, () => cache.retain(action.key));
                retains.push({ load: from, retained: result });
                handed.push({ load: from, outcome: outcomeOf(result.value) });
                break;
              }
              case 'release': {
                if (retains.length === 0) break;
                const nth = action.nth % retains.length;
                retains[nth]?.retained.release();
                released.add(nth);
                break;
              }
              case 'settle': {
                const pending = calls.flatMap((_, index) =>
                  settledLoads.has(index) ? [] : [index],
                );
                if (pending.length === 0) break;
                const index = pending[action.nth % pending.length] ?? 0;
                settledLoads.set(index, action.fails ? 'rejected' : 'resolved');
                if (action.fails) calls[index]?.reject(new Error(calls[index].value));
                else calls[index]?.resolve();
                await settled();
                break;
              }
              case 'advance':
                scheduler.advance(action.ms);
                clock += action.ms;
                break;
              case 'busy': {
                const live = calls.flatMap((_, index) =>
                  settledLoads.get(index) === 'resolved' &&
                  calls[index]?.events.includes('dispose') !== true
                    ? [index]
                    : [],
                );
                if (live.length === 0) break;
                const index = live[action.nth % live.length] ?? 0;
                calls[index]?.busy();
                busy.add(index);
                break;
              }
              case 'idle': {
                const working = [...busy];
                if (working.length === 0) break;
                const index = working[action.nth % working.length] ?? 0;
                busy.delete(index);
                calls[index]?.idle();
                break;
              }
              default: {
                const unhandled: never = action;
                throw new Error(`Unknown step ${JSON.stringify(unhandled)}`);
              }
            }

            for (const [index, call] of calls.entries()) {
              // Rested and woken in turn, rested before it's disposed of, at most once, and nothing after.
              expect(call.events.join(' ')).toMatch(/^(rest wake ?)*(rest( dispose)?)?$/);
              if (heldBy(index) > 0) {
                expect(call.events.at(-1) ?? 'wake').toBe('wake');
              }
              if (settledLoads.get(index) !== 'resolved') expect(call.events).toEqual([]);
              // Disposed of no sooner than the eviction delay after it was let go.
              if (call.events.slice(eventsBefore[index]).includes('dispose')) {
                expect(clock - (letGoAt.get(index) ?? Infinity)).toBeGreaterThanOrEqual(
                  config.evictAfterMs,
                );
              }
              // A value with work in flight is rested only as its eviction delay disposes of it.
              const during = call.events.slice(eventsBefore[index]);
              if (busyBefore.has(index) && busy.has(index) && during.includes('rest')) {
                expect(during.at(-1)).toBe('dispose');
              }
            }
            for (const [index, call] of calls.entries()) {
              if (settledLoads.get(index) !== 'resolved' || heldBy(index) > 0) {
                letGoAt.delete(index);
                continue;
              }
              const since = letGoAt.get(index) ?? clock;
              letGoAt.set(index, since);
              // Disposed of once time passes its eviction delay, even with work still in flight.
              if (action.kind === 'advance' && clock - since >= config.evictAfterMs) {
                expect(call.events).toContain('dispose');
              }
            }
          }

          for (const index of busy) calls[index]?.idle();
          for (const [nth, { retained }] of retains.entries()) {
            retained.release();
            released.add(nth);
          }
          for (const [index, call] of calls.entries()) {
            if (!settledLoads.has(index)) call.resolve();
          }
          await settled();
          scheduler.advance(Math.max(config.restAfterMs, config.evictAfterMs));

          // Every read and retain gave its load's value, or its load's error.
          for (const { load: from, outcome } of handed) {
            const call = calls[from];
            expect(await outcome).toEqual(
              settledLoads.get(from) === 'rejected'
                ? { error: new Error(call?.value) }
                : { value: call?.value },
            );
          }
          for (const [index, call] of calls.entries()) {
            expect(call.events.filter((event) => event === 'dispose')).toHaveLength(
              settledLoads.get(index) === 'rejected' ? 0 : 1,
            );
          }
          expect(scheduler.pending()).toBe(0);
          // Nothing is left, so each key loads afresh.
          const loadsBefore = calls.length;
          for (const key of keys) void cache.read(key);
          expect(calls.length - loadsBefore).toBe(keys.length);
        },
      ),
      {
        examples: [
          // Found by a soak run on #389.
          [
            { restAfterMs: 1, evictAfterMs: 0 },
            [
              { kind: 'retain', key: 'a' },
              { kind: 'settle', nth: 0, fails: false },
              { kind: 'release', nth: 0 },
              { kind: 'busy', nth: 0 },
              { kind: 'advance', ms: 1 },
              { kind: 'idle', nth: 0 },
            ],
          ],
        ],
      },
    );
  });
});
