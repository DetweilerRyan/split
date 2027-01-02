// A fake `PageRest`, and what provides one to what a test renders.

import type { ReactNode } from 'react';

import { type PageRest, PageRestContext } from './pageRest';

/** A wrapper a test renders a component in, such as a fake's, which provides a context. */
type Wrapper = (props: { readonly children: ReactNode }) => ReactNode;

/** Provides `pageRest`, the real one or a fake, to what a test renders, inside `within` if given. */
export function providing(pageRest: PageRest, within?: Wrapper): Wrapper {
  const Within = within;
  return ({ children }) => {
    const provided = <PageRestContext value={pageRest}>{children}</PageRestContext>;
    return Within === undefined ? provided : <Within>{provided}</Within>;
  };
}

/**
 * A page at rest until `touched`, and again once `letGo`, whatever happens on the real one.
 * `wrapper` provides it to what a test renders.
 */
export function fakePageRest() {
  const subscribers = new Set<() => void>();
  let resting = true;
  function set(now: boolean) {
    resting = now;
    subscribers.forEach((changed) => changed());
  }
  const pageRest: PageRest = {
    subscribe(changed) {
      subscribers.add(changed);
      return () => {
        subscribers.delete(changed);
      };
    },
    atRest: () => resting,
  };
  return {
    touched: () => set(false),
    letGo: () => set(true),
    wrapper: providing(pageRest),
  };
}
