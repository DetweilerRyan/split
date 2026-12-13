// Why this hook retains the way it does, its sources and the options not taken are in
// useRetained.meta.md beside it; read that only when changing or questioning the hook.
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
  // What the effect retained in place of what a render read, for the key it read. It's forgotten
  // as soon as the key changes, so a key that comes back reads the cache afresh, not a value the
  // cache may have dropped since. `read(key)` alone wouldn't do: the React Compiler keeps its
  // result until `read` or `key` changes.
  const [replaced, replace] = useState<{ readonly key: Key; readonly value: Promise<Value> }>();
  if (replaced !== undefined && replaced.key !== key) replace(undefined);
  const value = replaced?.key === key ? replaced.value : read(key);
  // Children's effects run before this one in the same commit, so they may use the value before
  // it's retained. Nothing can drop it in between: the cache's timers don't run mid-commit.
  useEffect(() => {
    const retained = retain(key);
    // The cache is the outside system here: it dropped what the render read, so show what it kept.
    // oxlint-disable-next-line react/set-state-in-effect -- only the commit can tell, by retaining.
    if (retained.value !== value) replace({ key, value: retained.value });
    return retained.release;
  }, [retain, key, value]);
  return use(value);
}
