'use client';

import { useEffect } from 'react';

/** Where the page is: the parts of `window.location` it reads. */
type PageLocation = Pick<Location, 'hash' | 'search'>;

/** The page that says an old link no longer works. */
const OLD_LINK_PAGE = '/ingest';

/**
 * Whether `location` is an old link: a room link `#room=` names, or a link carrying the receipt
 * itself, in a `seed` or `ingest` parameter. Such links opened rooms before the MCP server made
 * them.
 */
function isOldLink({ hash, search }: PageLocation): boolean {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  return (
    ['room', 'seed', 'ingest'].some((name) => params.has(name)) ||
    new URLSearchParams(search).has('ingest')
  );
}

type OldLinkRedirectProps = {
  /** Where the page is, `window.location` when it's left out. */
  readonly location?: PageLocation | undefined;
  /** Replaces the page with the one at `path`, as `location.replace` does, which it is by default. */
  readonly replace?: ((path: string) => void) | undefined;
};

/**
 * Sends an old link to the page that says it no longer works. A hash never reaches the server, so
 * the browser reads it. `location.replace` takes the old link's entry out of the back/forward
 * history, so the receipt it carried goes with it. It renders nothing.
 */
export default function OldLinkRedirect({
  location = window.location,
  replace = (path) => window.location.replace(path),
}: OldLinkRedirectProps) {
  const oldLink = isOldLink(location);

  useEffect(() => {
    if (oldLink) replace(OLD_LINK_PAGE);
  }, [oldLink, replace]);

  return null;
}
