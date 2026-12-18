import type { Retainable } from './retainedCache';

/** What the cache did to one load's value, in the order it did it. */
export type LoadEvent = 'rest' | 'wake' | 'dispose';

/** A value's callback the test can make throw. */
export type Throwing = LoadEvent | 'whenIdle';

/** One call of the load, which the test settles by hand, and what the cache did to its value. */
export type ControlledLoad<Key> = {
  readonly key: Key;
  /** The value it resolves to: its key and which call of the load it was, such as `a#1`. */
  readonly value: string;
  readonly events: readonly LoadEvent[];
  readonly resolve: () => void;
  readonly reject: (error: Error) => void;
  /** Gives the value work in flight, so it isn't idle until `idle` is called. */
  readonly busy: () => void;
  /** Ends the value's work in flight, telling whoever waits for it. */
  readonly idle: () => void;
  /** Makes the value's `callback` throw from now on, after recording its event. */
  readonly throwFrom: (callback: Throwing) => void;
  /**
   * Makes stopping a wait do nothing from now on, so `idle` still calls it back, as an event
   * emitter that calls a copy of its listeners can, after one of them stops another.
   */
  readonly ignoreStops: () => void;
};

/**
 * A load whose calls stay pending until the test settles them, each resolving to a value named for
 * its key and its call. `calls` lists every call, and each records what the cache did to its value.
 * A value is idle until the test makes it busy.
 */
export function controlledLoads<Key extends string>(): {
  readonly load: (key: Key) => Promise<Retainable<string>>;
  readonly calls: readonly ControlledLoad<Key>[];
} {
  const calls: ControlledLoad<Key>[] = [];

  function load(key: Key): Promise<Retainable<string>> {
    const events: LoadEvent[] = [];
    const value = `${key}#${calls.length + 1}`;
    const throwing = new Set<Throwing>();
    const waiting = new Set<() => void>();
    let isIdle = true;
    let stopsIgnored = false;

    function happen(event: LoadEvent) {
      events.push(event);
      if (throwing.has(event)) throw new Error(`${value} could not ${event}.`);
    }

    const retainable: Retainable<string> = {
      value,
      whenIdle(done) {
        if (throwing.has('whenIdle')) throw new Error(`${value} could not tell when it is idle.`);
        if (isIdle) {
          done();
          return () => {};
        }
        waiting.add(done);
        return () => {
          if (!stopsIgnored) waiting.delete(done);
        };
      },
      rest: () => happen('rest'),
      wake: () => happen('wake'),
      dispose: () => happen('dispose'),
    };

    return new Promise((resolve, reject) => {
      calls.push({
        key,
        value,
        events,
        resolve: () => resolve(retainable),
        reject,
        busy: () => {
          isIdle = false;
        },
        idle: () => {
          isIdle = true;
          const done = [...waiting];
          waiting.clear();
          for (const call of done) call();
        },
        throwFrom: (callback) => {
          throwing.add(callback);
        },
        ignoreStops: () => {
          stopsIgnored = true;
        },
      });
    });
  }

  return { load, calls };
}

/**
 * Lets every promise callback already queued run, such as a settled load's. It resolves in a task
 * of its own, a message to itself, which runs once the queued callbacks have, as Node and the
 * browser both order them. It waits for no clock, so it's the same on simulated time and real time.
 */
export function settled() {
  return new Promise<void>((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(undefined);
  });
}
