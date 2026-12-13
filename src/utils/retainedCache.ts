// A cache whose entries live while something retains them, and a while after, such as a connection
// a screen opens and a later screen may reuse. Its user retains an entry while it shows it, and
// releases it when it stops. An entry nothing retains is rested, then disposed and dropped, each
// after a delay its config sets. An entry starts unretained, so one a render reads but never
// commits, as React's Suspense can leave behind, is dropped too. Its delays start once its load
// settles, so a slow load isn't dropped while it's still awaited.

import type { Scheduler } from './scheduler';

/** What a load gives the cache: the value, and what the cache calls as the value goes unused. */
export type Retainable<Value> = {
  readonly value: Value;
  /** Lets the value go quiet while nothing retains it, such as by closing its connection. */
  readonly rest: () => void;
  /** Brings a rested value back, when something retains it again. */
  readonly wake: () => void;
  /** Ends the value for good, just before the cache drops it. The cache calls it at most once. */
  readonly dispose: () => void;
};

/**
 * How long, in milliseconds, the cache keeps an entry nothing retains, counted from when it went
 * unretained or, if later, from when its load settled.
 */
export type RetainedCacheConfig = {
  /** When to rest the entry, or to drop it if its load failed, so the next read loads it again. */
  readonly restAfterMs: number;
  /** When to dispose of the entry and drop it. */
  readonly evictAfterMs: number;
};

/** An entry retained until `release` is called. A second call does nothing. */
export type Retained<Value> = {
  /** The entry's value: the promise `read` gives while the entry stays in the cache. */
  readonly value: Promise<Value>;
  readonly release: () => void;
};

export type RetainedCache<Key, Value> = {
  /**
   * The value at `key`, loading it if the cache has none. It doesn't retain the entry, so a render
   * may call it: an entry nothing retains goes once its delays pass. It keeps rejecting with its
   * load's error until it's dropped.
   */
  readonly read: (key: Key) => Promise<Value>;
  /**
   * Retains the entry at `key`, loading it if the cache has none, as a screen does while it shows
   * it.
   */
  readonly retain: (key: Key) => Retained<Value>;
};

/** Where an entry's load is, and, once loaded, whether it's resting. */
type Outcome<Value> =
  | { readonly status: 'loading' }
  | { readonly status: 'loaded'; readonly held: Retainable<Value> }
  | { readonly status: 'resting'; readonly held: Retainable<Value> }
  | { readonly status: 'failed' };

function doNothing() {
  // A timer that was never set, or has already been cancelled, has nothing to cancel.
}

/**
 * A cache that loads each key's value through `load`, and keeps it while something retains it and
 * for `config`'s delays after, timed by `scheduler`. Make one where every user that should share
 * its values can reach it.
 */
export function createRetainedCache<Key, Value>(
  load: (key: Key) => Promise<Retainable<Value>>,
  config: RetainedCacheConfig,
  scheduler: Pick<Scheduler, 'after'>,
): RetainedCache<Key, Value> {
  const entries = new Map<Key, ReturnType<typeof openEntry>>();

  /** The entry at `key`: its value, loading, and how it's retained, rested and dropped. */
  function openEntry(key: Key) {
    let outcome: Outcome<Value> = { status: 'loading' };
    let holders = 0;
    let cancelTimers = doNothing;

    function drop() {
      entries.delete(key);
    }

    function rest(held: Retainable<Value>) {
      outcome = { status: 'resting', held };
      held.rest();
    }

    function evict(held: Retainable<Value>, cancelRest: () => void) {
      cancelRest();
      drop();
      held.dispose();
    }

    /** Starts the delays of an entry nothing retains, once its load has settled. */
    function goUnretained() {
      switch (outcome.status) {
        case 'loading':
          return;
        case 'failed':
          cancelTimers = scheduler.after(config.restAfterMs, drop);
          return;
        // Never resting here: an entry rests only while its delays run, and retaining it wakes it
        // before its last release can start them again.
        case 'resting':
        case 'loaded': {
          const { held } = outcome;
          const cancelRest = scheduler.after(config.restAfterMs, () => rest(held));
          const cancelEvict = scheduler.after(config.evictAfterMs, () => evict(held, cancelRest));
          cancelTimers = () => {
            cancelRest();
            cancelEvict();
          };
          return;
        }
        default: {
          const unhandled: never = outcome;
          return unhandled;
        }
      }
    }

    function settle(settled: Outcome<Value>) {
      outcome = settled;
      if (holders === 0) goUnretained();
    }

    const value = load(key).then(
      (held) => {
        settle({ status: 'loaded', held });
        return held.value;
      },
      (error: unknown) => {
        settle({ status: 'failed' });
        throw error;
      },
    );

    function retain(): Retained<Value> {
      holders += 1;
      cancelTimers();
      cancelTimers = doNothing;
      if (outcome.status === 'resting') {
        outcome = { status: 'loaded', held: outcome.held };
        outcome.held.wake();
      }
      let released = false;
      return {
        value,
        release() {
          if (released) return;
          released = true;
          holders -= 1;
          if (holders === 0) goUnretained();
        },
      };
    }

    return { value, retain };
  }

  function entryAt(key: Key) {
    let entry = entries.get(key);
    if (entry === undefined) {
      entry = openEntry(key);
      entries.set(key, entry);
    }
    return entry;
  }

  return {
    read: (key) => entryAt(key).value,
    retain: (key) => entryAt(key).retain(),
  };
}
