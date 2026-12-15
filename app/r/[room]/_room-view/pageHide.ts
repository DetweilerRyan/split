// The page lifecycle's `visibilitychange` and `pagehide` events, as one. The room's composition
// root calls `createPageHide` with `document` and `window`, and provides what it makes through
// `PageHideContext`, since the fields that use it sit several components below the room.

import { createContext, use } from 'react';

/** What `createPageHide` reads of the browser: the document's visibility, and both events. */
export type PageLifecycle = {
  readonly document: Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>;
  readonly window: Pick<Window, 'addEventListener' | 'removeEventListener'>;
};

/**
 * Calls a listener when the page is hidden, as switching apps on a phone does, or unloaded, as
 * closing the tab does. Returns a function that stops listening.
 */
export type OnPageHide = (listener: () => void) => () => void;

/** Follows the page's hiding through `page`'s document and window. */
export function createPageHide(page: PageLifecycle): OnPageHide {
  return (listener) => {
    function onVisibilityChange() {
      if (page.document.visibilityState === 'hidden') listener();
    }
    page.document.addEventListener('visibilitychange', onVisibilityChange);
    page.window.addEventListener('pagehide', listener);
    return () => {
      page.document.removeEventListener('visibilitychange', onVisibilityChange);
      page.window.removeEventListener('pagehide', listener);
    };
  };
}

/**
 * The page's hiding, which a composition root provides. It has no working default: a field that
 * missed the page hiding would lose what was typed, so `usePageHide` throws without a provider.
 */
export const PageHideContext = createContext<OnPageHide | null>(null);

/** The page's hiding, from the nearest `PageHideContext`. Throws when no root provides one. */
export function usePageHide(): OnPageHide {
  const onPageHide = use(PageHideContext);
  if (onPageHide === null) {
    throw new Error(
      'No PageHideContext provider gave this component the page hiding. Provide one from the composition root, such as RoomView.root.tsx, or a fake in a test.',
    );
  }
  return onPageHide;
}
