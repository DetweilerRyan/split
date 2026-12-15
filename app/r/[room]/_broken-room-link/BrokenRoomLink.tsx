import Link from 'next/link';

/**
 * What a room link that carries no room id shows, at its own address: that it looks incomplete or
 * mistyped, and to ask whoever sent it to copy it again. Most such links were changed on their way,
 * such as by an assistant that retyped one; links in a form the app made before show it too, as
 * the owner decided on #407. It's static, and reads nothing from the address.
 */
export function BrokenRoomLink() {
  return (
    <main className="mx-auto max-w-xl px-4 py-8">
      <section className="card p-5" aria-labelledby="broken-room-link-title">
        <h1 id="broken-room-link-title" className="text-xl font-extrabold">
          This room link doesn&apos;t work
        </h1>
        <p className="mt-2 text-slate-600">
          It looks incomplete or mistyped. Ask whoever sent it to copy it again.
        </p>
        <Link href="/" className="mt-4 button-secondary min-h-11 text-sm">
          About SplitSmart
        </Link>
      </section>
    </main>
  );
}
