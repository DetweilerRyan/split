/** What a fake device's storage event carries: the key another tab changed, `null` for all. */
type FakeStorageEvent = { readonly key: string | null };

/**
 * A device whose storage is a `Map`, starting with `entries`, in place of `createDeviceStorage`'s.
 * `anotherTabWrites` stores a value and sends the event the browser would send this tab.
 */
export function fakeDevice(entries: Readonly<Record<string, string>> = {}) {
  const items = new Map(Object.entries(entries));
  const listeners = new Set<(event: FakeStorageEvent) => void>();
  const storage = {
    getItem: (key: string) => items.get(key) ?? null,
    setItem(key: string, value: string) {
      items.set(key, value);
    },
    removeItem(key: string) {
      items.delete(key);
    },
  };
  return {
    items,
    storage: () => storage,
    subscribe(listener: (event: FakeStorageEvent) => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    /** Another tab's write of `value` under `key`, or its clearing of everything when `key` is `null`. */
    anotherTabWrites(key: string | null, value?: string) {
      if (key === null) items.clear();
      else if (value !== undefined) items.set(key, value);
      for (const listener of listeners) listener({ key });
    },
  };
}
