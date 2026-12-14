// The browser's `localStorage`, and the `storage` event another tab's write sends. The composition
// root calls `createDeviceStorage` with `window`, and a test passes a fake.

/** What `createDeviceStorage` reads of the browser's window: its storage, and its events. */
type StorageWindow = Pick<Window, 'addEventListener' | 'removeEventListener'> & {
  readonly localStorage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
};

/**
 * This device's `localStorage`, which persists across reloads and is shared by the site's tabs,
 * and the changes other tabs make to it, both read from `page`, the browser's window.
 */
export function createDeviceStorage(page: StorageWindow) {
  return {
    /**
     * The device's storage, read on each call, since reading `localStorage` can throw, as when a
     * browser blocks site data. Each caller decides what that means.
     */
    storage: () => page.localStorage,
    /**
     * Calls `listener` when another tab changes `localStorage`. The browser never sends the event
     * to the tab that wrote. Returns a function that stops listening.
     */
    subscribe(listener: (event: StorageEvent) => void): () => void {
      page.addEventListener('storage', listener);
      return () => page.removeEventListener('storage', listener);
    },
  };
}
