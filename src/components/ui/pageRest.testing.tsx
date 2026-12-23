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
  const followers = new Set<(atRest: boolean) => void>();
  let resting = true;
  function set(now: boolean) {
    resting = now;
    followers.forEach((tell) => tell(now));
  }
  const pageRest: PageRest = {
    follow(tell) {
      followers.add(tell);
      tell(resting);
      return () => {
        followers.delete(tell);
      };
    },
  };
  return {
    touched: () => set(false),
    letGo: () => set(true),
    wrapper: providing(pageRest),
  };
}
