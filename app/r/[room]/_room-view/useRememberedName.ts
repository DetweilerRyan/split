import { useSyncExternalStore } from 'react';
import type { Remembering } from './_joining-screen/JoiningScreen';

/**
 * The name this phone remembers across rooms, kept on the device: read, followed, saved and
 * forgotten. Its composition root reads only a name that can join, and `null` for anything else.
 */
export type RememberedNameStore = {
  /** The name this phone remembers, or `null` when it remembers none that can join. */
  readonly read: () => string | null;
  /** Remembers `name` in place of any name before. */
  readonly save: (name: string) => void;
  /** Forgets the name this phone remembers. */
  readonly forget: () => void;
  /** Calls `onChange` when this tab or another changes it. Returns a function that stops. */
  readonly subscribe: (onChange: () => void) => () => void;
};

/**
 * The name this phone remembers, followed as this tab or another changes it, and `keep`, which a
 * join calls: it remembers the name joined with, or forgets the one remembered before, so only the
 * newest is kept. Pass the same `store` on every render.
 */
export function useRememberedName(store: RememberedNameStore) {
  const { read, save, forget, subscribe } = store;
  // The server has no phone to remember a name, so it renders none.
  const name = useSyncExternalStore(subscribe, read, () => null);

  /**
   * After joining as `joinedAs`, remembers their name or forgets the one remembered before, as
   * `remembering` says. Joining as nobody changes nothing.
   */
  function keep(joinedAs: { readonly name: string } | undefined, remembering: Remembering) {
    if (joinedAs === undefined) return;
    if (remembering === 'remember') save(joinedAs.name);
    else forget();
  }

  return { name, keep } as const;
}
