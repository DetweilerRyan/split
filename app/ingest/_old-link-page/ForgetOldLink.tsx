'use client';

import { useEffect } from 'react';

type ForgetOldLinkProps = {
  /** Where the page is, `window.location` when it's left out. */
  readonly location?: Pick<Location, 'pathname' | 'hash' | 'search'> | undefined;
  /** The page's history, `window.history` when it's left out. */
  readonly history?: Pick<History, 'replaceState'> | undefined;
};

/**
 * Takes the receipt an old link carried, in its hash or its `ingest` query, out of the address
 * bar. It replaces the page's entry in the back/forward history with the bare page, so going back
 * doesn't show it either. It renders nothing.
 */
export default function ForgetOldLink({
  location = window.location,
  history = window.history,
}: ForgetOldLinkProps) {
  const { pathname, hash, search } = location;

  useEffect(() => {
    if (hash !== '' || new URLSearchParams(search).has('ingest')) {
      history.replaceState(null, '', pathname);
    }
  }, [history, pathname, hash, search]);

  return null;
}
