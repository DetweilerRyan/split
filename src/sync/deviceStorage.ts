// The browser's `localStorage`, and its `storage` event. This is the only module that names them,
// as docs/engineering/components.md asks of a browser API, so a test replaces this module.

/** This device's `localStorage`, which persists across reloads and is shared by the site's tabs. */
export function deviceStorage(): Storage {
  return localStorage;
}

/**
 * Calls `listener` when another tab changes `localStorage`. The browser never sends the event to
 * the tab that wrote. Returns a function that stops listening.
 */
export function subscribeToDeviceStorage(listener: (event: StorageEvent) => void): () => void {
  window.addEventListener('storage', listener);
  return () => window.removeEventListener('storage', listener);
}
