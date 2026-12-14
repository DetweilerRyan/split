import { participantId } from '../domain/receipt/roomSnapshot';

// The one name this phone remembers for whoever uses it, across every room, kept in the device's
// storage so joining another receipt can offer it. Storage changes without React knowing, so
// components read it through useSyncExternalStore with these functions rather than during render.

/**
 * The `localStorage` key for the name this phone remembers. It's one for the phone, apart from
 * each room's `splitsmart-user-<roomId>`, so it must never change.
 */
export const REMEMBERED_NAME_KEY = 'splitsmart-remembered-name';

/**
 * What the remembered name needs of the device: its storage, and the changes other tabs make to
 * it. The composition root passes what `createDeviceStorage` makes.
 */
export type RememberedNameDevice = {
  readonly storage: () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  /** Calls `listener` when another tab changes storage, with the key it changed, `null` for all. */
  readonly subscribe: (listener: (event: { readonly key: string | null }) => void) => () => void;
};

/** What `createRememberedName` keeps the name on: the device, one service. */
export type RememberedNameDeps = { readonly device: RememberedNameDevice };

/**
 * Reading, saving, forgetting and following the name this phone remembers, on `deps.device`. Only
 * one is kept: saving one replaces the one before. It reads only a name someone can join with:
 * storage may hold anything, such as another tab's or an older version's text, and that reads as
 * none.
 */
export function createRememberedName(deps: RememberedNameDeps) {
  const { device } = deps;
  // Same-tab listeners. The browser's storage event fires only in other tabs, never in the tab
  // that wrote, so a write here has to notify this tab's subscribers itself.
  const listeners = new Set<() => void>();

  /** Tells this tab's subscribers the name changed. */
  function changed() {
    for (const listener of listeners) listener();
  }

  return {
    /**
     * The name this phone remembers, as stored, or `null` when it remembers none, or what's
     * stored isn't a name: a name needs a letter or a number to stand for anyone on a receipt.
     */
    read(): string | null {
      const stored = device.storage().getItem(REMEMBERED_NAME_KEY);
      return stored === null || participantId(stored) === null ? null : stored;
    },

    /** Remembers `name` in place of any name before, and tells this tab, unless it's the same. */
    save(name: string) {
      const storage = device.storage();
      if (storage.getItem(REMEMBERED_NAME_KEY) === name) return;
      storage.setItem(REMEMBERED_NAME_KEY, name);
      changed();
    },

    /** Forgets the name this phone remembers, and tells this tab, unless it remembers none. */
    forget() {
      const storage = device.storage();
      if (storage.getItem(REMEMBERED_NAME_KEY) === null) return;
      storage.removeItem(REMEMBERED_NAME_KEY);
      changed();
    },

    /**
     * Calls `onChange` when this tab or another changes the name this phone remembers. Returns a
     * function that stops listening.
     */
    subscribe(onChange: () => void) {
      // event.key is null when another tab clears all of localStorage.
      function onStorage(event: { readonly key: string | null }) {
        if (event.key === REMEMBERED_NAME_KEY || event.key === null) onChange();
      }
      listeners.add(onChange);
      const stop = device.subscribe(onStorage);
      return () => {
        listeners.delete(onChange);
        stop();
      };
    },
  };
}

/** The name this phone remembers, as `createRememberedName` makes it. */
export type RememberedName = ReturnType<typeof createRememberedName>;
