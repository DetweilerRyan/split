import type { Retainable } from './retainedCache';

/** What the cache did to one load's value, in the order it did it. */
export type LoadEvent = 'rest' | 'wake' | 'dispose';

/** One call of the load, which the test settles by hand, and what the cache did to its value. */
export type ControlledLoad<Key> = {
  readonly key: Key;
  /** The value it resolves to: its key and which call of the load it was, such as `a#1`. */
  readonly value: string;
  readonly events: readonly LoadEvent[];
  readonly resolve: () => void;
  readonly reject: (error: Error) => void;
};

/**
 * A load whose calls stay pending until the test settles them, each resolving to a value named for
 * its key and its call. `calls` lists every call, and each records what the cache did to its value.
 */
export function controlledLoads<Key extends string>(): {
  readonly load: (key: Key) => Promise<Retainable<string>>;
  readonly calls: readonly ControlledLoad<Key>[];
} {
  const calls: ControlledLoad<Key>[] = [];

  function load(key: Key): Promise<Retainable<string>> {
    const events: LoadEvent[] = [];
    const value = `${key}#${calls.length + 1}`;
    return new Promise((resolve, reject) => {
      calls.push({
        key,
        value,
        events,
        resolve: () =>
          resolve({
            value,
            rest: () => events.push('rest'),
            wake: () => events.push('wake'),
            dispose: () => events.push('dispose'),
          }),
        reject,
      });
    });
  }

  return { load, calls };
}

/** Lets every promise callback already queued run, such as a settled load's. */
export function settled() {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });
}
