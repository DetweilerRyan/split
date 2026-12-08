'use client';

import { useEffect } from 'react';

/** Where the page is: the parts of `window.location` it reads. */
type PageLocation = Pick<Location, 'origin' | 'hash' | 'search'>;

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

type HomeProps = {
  /** Where the page is, `window.location` when it's left out. */
  readonly location?: PageLocation | undefined;
  /** Replaces the page with the one at `path`, as `location.replace` does, which it is by default. */
  readonly replace?: ((path: string) => void) | undefined;
};

/**
 * The home page: what SplitSmart is, and how to start a room through an assistant. An old link
 * goes to the page that says it no longer works, and leaves the receipt it carried out of the
 * browser's history.
 */
export default function Home({
  location = window.location,
  replace = (path) => window.location.replace(path),
}: HomeProps) {
  const oldLink = isOldLink(location);

  useEffect(() => {
    if (oldLink) replace(OLD_LINK_PAGE);
  }, [oldLink, replace]);

  if (oldLink) {
    return <main className="mx-auto max-w-xl p-8 text-center text-slate-600">Opening…</main>;
  }
  return (
    <main className="mx-auto max-w-xl px-4 py-8">
      <section className="card p-5" aria-labelledby="home-title">
        <h1 id="home-title" className="text-2xl font-extrabold">
          SplitSmart
        </h1>
        <p className="mt-2 text-slate-600">
          Split a restaurant bill with the people at your table. Everyone opens the same room on
          their phone, claims what they had, and sees what they owe.
        </p>
        <h2 className="mt-5 font-extrabold">Start a room</h2>
        <ol className="mt-2 list-decimal space-y-2 pl-5 text-slate-700">
          <li>
            Connect your AI assistant to the SplitSmart MCP server at{' '}
            <code className="font-mono text-sm break-all">{location.origin}/api/mcp</code>.
          </li>
          <li>Send it a photo of the receipt.</li>
          <li>Share the room link it gives you with the table.</li>
        </ol>
        <p className="mt-5 text-slate-600">Joining a room? Ask whoever started it for its link.</p>
      </section>
    </main>
  );
}
