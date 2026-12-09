import type { Metadata } from 'next';
import Link from 'next/link';
import { ForgetOldLink } from '../RoomApp';

export const metadata: Metadata = { title: 'This link no longer works — SplitSmart' };

/**
 * What an old link opens: a link that carried the receipt itself, at `/ingest` or `/`, as rooms
 * were made before the MCP server made them. The app no longer reads one, and migrates nothing, as
 * #235 decided, so it asks for a new room link. `/` sends its old links here. It renders on the
 * server; in the browser, it takes the receipt out of the address bar.
 */
export default function OldLinkPage() {
  return (
    <main className="mx-auto max-w-xl px-4 py-8">
      <ForgetOldLink />
      <section className="card p-5" aria-labelledby="old-link-title">
        <h1 id="old-link-title" className="text-xl font-extrabold">
          This link no longer works
        </h1>
        <p className="mt-2 text-slate-600">
          SplitSmart no longer opens links in this format. Ask whoever sent it for a new room link.
        </p>
        <Link href="/" className="button-secondary mt-4 min-h-11 text-sm">
          About SplitSmart
        </Link>
      </section>
    </main>
  );
}
