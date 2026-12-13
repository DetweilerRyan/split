import { use, useEffect, useState } from 'react';

/** Values kept while something retains them: what `useRetained` reads and retains. */
export type RetainedValues<Key, Value> = {
  /** The value at `key`, loading it if need be, without retaining it, as a render may. */
  readonly read: (key: Key) => Promise<Value>;
  /** Retains the value at `key`, loading it if need be, until `release` is called. */
  readonly retain: (key: Key) => {
    readonly value: Promise<Value>;
    readonly release: () => void;
  };
};

/**
 * The value at `key` in `values`, suspending until it loads. The value is retained from when the
 * component commits until it unmounts or `key` changes, never during a render: a render that
 * suspends, or that React throws away, has no cleanup to release it. If `values` dropped what the
 * render read before it committed, the component renders again with the value it retained.
 */
export function useRetained<Key, Value>(values: RetainedValues<Key, Value>, key: Key): Value {
  const { read, retain } = values;
  // What the effect retained in place of what a render read, for the key it read.
  const [replaced, replace] = useState<{ readonly key: Key; readonly value: Promise<Value> }>();
  const value = replaced?.key === key ? replaced.value : read(key);
  useEffect(() => {
    const retained = retain(key);
    // The cache is the outside system here: it dropped what the render read, so show what it kept.
    // oxlint-disable-next-line react/set-state-in-effect -- only the commit can tell, by retaining.
    if (retained.value !== value) replace({ key, value: retained.value });
    return retained.release;
  }, [retain, key, value]);
  return use(value);
}
