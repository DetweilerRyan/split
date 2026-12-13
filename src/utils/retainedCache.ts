// A cache whose entries live while something retains them, and a while after, such as a connection
// a screen opens and a later screen may reuse. Its user retains an entry while it shows it, and
// releases it when it stops. An entry nothing retains is rested, then disposed and dropped, each
// after a delay its config sets. An entry starts unretained, so one a render reads but never
// commits, as React's Suspense can leave behind, is dropped too. Its delays start once its load
// settles and its value says it's idle, so a slow load isn't dropped while it's still awaited, and
// a value with work in flight, such as edits not yet sent, isn't rested before the work is done.

import { type Scheduler, timerDelay } from './scheduler';

/** What a load gives the cache: the value, and what the cache calls as the value goes unused. */
export type Retainable<Value> = {
  readonly value: Value;
  /**
   * Calls `done` once the value has no work in flight that resting it would cut short, at once if
   * it has none, and at most once. Returns a function that stops waiting.
   */
  readonly whenIdle: (done: () => void) => () => void;
  /** Lets the value go quiet while nothing retains it, such as by closing its connection. */
  readonly rest: () => void;
  /** Brings a rested value back, when something retains it again. */
  readonly wake: () => void;
  /** Ends the value for good, just before the cache drops it. The cache calls it at most once. */
  readonly dispose: () => void;
};

/**
 * How long, in milliseconds, the cache keeps an entry nothing retains. Each delay counts from when
 * nothing retains the entry and its load has settled.
 */
export type RetainedCacheConfig = {
  /**
   * When to rest the entry, counted from when its value is also idle, or to drop it if its load
   * failed, so the next read loads it again.
   */
  readonly restAfterMs: number;
  /**
   * When to dispose of the entry and drop it, resting it first if it isn't resting, whether or not
   * its value is idle by then. So a value that never turns idle is still let go.
   */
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

/** An entry: its value, and how to retain it. */
type Entry<Value> = {
  readonly value: Promise<Value>;
  readonly retain: () => Retained<Value>;
};

/** Where an entry's load is, and, once loaded, whether it's resting. */
type Outcome<Value> =
  | { readonly status: 'loading' }
  | { readonly status: 'loaded'; readonly held: Retainable<Value> }
  | { readonly status: 'resting'; readonly held: Retainable<Value> }
  | { readonly status: 'failed' };

/** What the cache reaches outside itself for. */
export type RetainedCacheDeps<Key, Value> = {
  /** Loads the value at `key`. */
  readonly load: (key: Key) => Promise<Retainable<Value>>;
  readonly scheduler: Pick<Scheduler, 'after'>;
};

/**
 * Runs `action` once `held` is idle, unless the returned function stops it first, even if the
 * value calls back late, as an event emitter that calls a copy of its listeners can. A value
 * that throws when asked is treated as idle, so it's still let go, and the error is thrown on.
 */
function afterIdle(held: Pick<Retainable<unknown>, 'whenIdle'>, action: () => void) {
  let stopped = false;
  let ran = false;
  // Read through a function: the type checker can't see the callback set it.
  function hasRun() {
    return ran;
  }
  try {
    const stopWaiting = held.whenIdle(() => {
      if (stopped) return;
      ran = true;
      action();
    });
    return () => {
      stopped = true;
      stopWaiting();
    };
  } catch (error) {
    // Only when asking threw: an error from the action itself has already done its part.
    if (!hasRun()) action();
    throw error;
  }
}

/** Cancel functions gathered as they start, to cancel all at once. */
function cancellations() {
  let cancels: readonly (() => void)[] = [];
  return {
    track: (cancel: () => void) => {
      cancels = [...cancels, cancel];
    },
    cancelAll: () => {
      const started = cancels;
      cancels = [];
      for (const cancel of started) cancel();
    },
  };
}

/**
 * The value `loading` gives, telling `settle` how it settled. It resolves whenever the load does:
 * an error `settle` throws then is thrown on from a timer, where the platform reports it as
 * uncaught.
 */
function loadedValue<Value>(
  loading: Promise<Retainable<Value>>,
  settle: (settled: Outcome<Value>) => void,
  scheduler: Pick<Scheduler, 'after'>,
): Promise<Value> {
  return loading.then(
    (held) => {
      try {
        settle({ status: 'loaded', held });
      } catch (error) {
        scheduler.after(0, () => {
          throw error;
        });
      }
      return held.value;
    },
    (error: unknown) => {
      settle({ status: 'failed' });
      throw error;
    },
  );
}

/**
 * Ends `held`: rests it unless it's `resting` already, then disposes of it, even if resting throws.
 */
function end(held: Retainable<unknown>, resting: boolean) {
  try {
    if (!resting) held.rest();
  } finally {
    held.dispose();
  }
}

/**
 * The entry at `key`: its value, loading, and how it's retained, rested and, through `drop`,
 * dropped from its cache.
 */
function openEntry<Key, Value>(
  key: Key,
  deps: RetainedCacheDeps<Key, Value>,
  config: RetainedCacheConfig,
  drop: () => void,
): Entry<Value> {
  const { load, scheduler } = deps;
  let outcome: Outcome<Value> = { status: 'loading' };
  let holders = 0;
  // What cancels each timer and wait the entry has started while nothing retains it.
  const { track, cancelAll } = cancellations();

  function rest(held: Retainable<Value>) {
    outcome = { status: 'resting', held };
    held.rest();
  }

  /** Disposes of the value, rested first as it always is, and drops it. */
  function evict(held: Retainable<Value>) {
    cancelAll();
    drop();
    end(held, outcome.status === 'resting');
  }

  /**
   * Starts the rest delay of an idle value nothing retains. When it ends, it waits again for a
   * value that has turned busy since. That catches a value whose `whenIdle` lags its work only if
   * the lag is well under `restAfterMs`.
   */
  function startRest(held: Retainable<Value>) {
    track(scheduler.after(config.restAfterMs, () => track(afterIdle(held, () => rest(held)))));
  }

  /** Starts the delays of an entry nothing retains, once its load has settled. */
  function goUnretained() {
    switch (outcome.status) {
      case 'loading':
        return;
      case 'failed':
        track(scheduler.after(config.restAfterMs, drop));
        return;
      // Never resting here: an entry rests only while its delays run, and retaining it wakes it
      // before its last release can start them again.
      case 'resting':
      case 'loaded': {
        const { held } = outcome;
        // Eviction doesn't wait for the value to be idle, so one that never is still goes.
        track(scheduler.after(config.evictAfterMs, () => evict(held)));
        track(afterIdle(held, () => startRest(held)));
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

  const value = loadedValue(load(key), settle, scheduler);

  /** Wakes a resting value. If waking throws, its delays start again, so it's still let go. */
  function wake() {
    if (outcome.status !== 'resting') return;
    const { held } = outcome;
    outcome = { status: 'loaded', held };
    try {
      held.wake();
    } catch (error) {
      goUnretained();
      throw error;
    }
  }

  function retain(): Retained<Value> {
    cancelAll();
    // Woken before it's counted, so a wake that throws counts no holder nobody can release.
    wake();
    holders += 1;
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

/**
 * A cache that loads each key's value through `deps.load`, and keeps it while something retains it
 * and for `config`'s delays after, timed by `deps.scheduler`. Make one where every user that should
 * share its values can reach it. A value's `whenIdle`, `rest`, `wake` or `dispose` that throws
 * leaves the cache as if it hadn't: the entry counts no holder it failed to wake, and is still
 * rested and disposed of on time. The error is thrown on to whoever called the cache, or to the
 * scheduler's caller, or, when a load settles, from a timer of its own.
 */
export function createRetainedCache<Key, Value>(
  deps: RetainedCacheDeps<Key, Value>,
  config: RetainedCacheConfig,
): RetainedCache<Key, Value> {
  // Checked now, so a delay no timer keeps fails where the cache is made, not when it's first used.
  timerDelay(config.restAfterMs);
  timerDelay(config.evictAfterMs);
  const entries = new Map<Key, Entry<Value>>();

  function entryAt(key: Key) {
    let entry = entries.get(key);
    if (entry === undefined) {
      const opened = openEntry(key, deps, config, () => {
        // A later entry may hold the key by now; this entry drops only itself.
        if (entries.get(key) === opened) entries.delete(key);
      });
      entries.set(key, opened);
      entry = opened;
    }
    return entry;
  }

  return {
    read: (key) => entryAt(key).value,
    retain: (key) => entryAt(key).retain(),
  };
}
