import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'This link no longer works — SplitSmart' };

/**
 * What an old receipt link opens: a link to `/ingest` that carried the receipt itself, as rooms
 * were made before the MCP server made them. The app no longer reads one, and migrates nothing, as
 * #235 decided, so it asks for a new room link. It's static, and reads nothing from the address.
 */
export default function OldLinkPage() {
  return (
    <main className="mx-auto max-w-xl px-4 py-8">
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
