import { McpServerAddress, OldLinkRedirect } from './RoomApp';

/**
 * The home page: what SplitSmart is, and how to start a room through an assistant. It renders on
 * the server. In the browser, an old link goes on to the page that says it no longer works.
 */
export default function HomePage() {
  return (
    <main className="mx-auto max-w-xl px-4 py-8">
      <OldLinkRedirect />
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
            <code className="font-mono text-sm break-all">
              <McpServerAddress />
            </code>
            .
          </li>
          <li>Send it a photo of the receipt.</li>
          <li>Share the room link it gives you with the table.</li>
        </ol>
        <p className="mt-5 text-slate-600">Joining a room? Ask whoever started it for its link.</p>
      </section>
    </main>
  );
}
