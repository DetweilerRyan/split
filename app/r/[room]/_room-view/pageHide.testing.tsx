import type { ReactNode } from 'react';

import { PageHideContext } from './pageHide';

/**
 * The page's hiding, faked: `hidePage` hides the page, as switching apps on a phone or closing the
 * tab does. `wrapper` provides it to the component a test renders.
 */
export function fakePageHide() {
  const listeners = new Set<() => void>();
  function onPageHide(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }
  return {
    onPageHide,
    listeners,
    hidePage: () => {
      for (const listener of listeners) listener();
    },
    wrapper: ({ children }: { readonly children: ReactNode }) => (
      <PageHideContext value={onPageHide}>{children}</PageHideContext>
    ),
  };
}
