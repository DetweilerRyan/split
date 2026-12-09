// The page lifecycle's `visibilitychange` and `pagehide` events. This is the only module that
// names `document` and `window` for them, as docs/engineering/components.md asks of a browser API,
// so a test replaces this module.

/**
 * Calls `listener` when the page is hidden, as switching apps on a phone does, or unloaded, as
 * closing the tab does. Returns a function that stops listening.
 */
export function onPageHide(listener: () => void): () => void {
  function onVisibilityChange() {
    if (document.visibilityState === 'hidden') listener();
  }
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pagehide', listener);
  return () => {
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('pagehide', listener);
  };
}
