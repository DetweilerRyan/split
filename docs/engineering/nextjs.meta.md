# Next.js: reasons and sources

Why [nextjs.md](nextjs.md)'s rules are as they are. Read it only when changing or questioning a rule there.

## The document

- **Its own document,** as the owner asked on [#242](https://github.com/DetweilerRyan/split/pull/242#issuecomment-7400571745): "make a dedicated next js doc that includes the pointer and is a placeholder for future guidelines we may come up with." Earlier commits had put the pointer in code design principles, then as a row of the engineering index ([comment](https://github.com/DetweilerRyan/split/pull/242#issuecomment-7393511168)).
- **Broadened to the full stack on #291,** as the owner decided ([recorded](https://github.com/DetweilerRyan/split/pull/291#issuecomment-7555665424)): "react.md and full-stack nextjs.md, do it in 291". The owner had found the name too specific ([recorded](https://github.com/DetweilerRyan/split/pull/291#issuecomment-7555564044)), and rejected "front end" as the umbrella, since Next.js is full stack.
  - **Its sections** are the ones the owner's decision lists: the installed guides, server and client code, routing and the URL, route handlers and `proxy.ts`, the server's values, and `next.config.ts`.
  - **Only rules already followed or decided are here.** A section with nothing decided points to Next's guide. What another document owns, such as the environment, a build's checks or the entry imports check, is linked, not restated.
  - **How a component or hook is written** stays in [React](react.md), wherever it runs.

## Next.js's guides

- **Why the guides:** Next 16 ships docs matching its version in `node_modules/next/dist/docs/`. Its APIs may differ from what an agent learned in training.
- **Why not Next's own block:** by default, `next dev` appends a block to `AGENTS.md` when it detects an agent, and re-adds it if removed. `AGENTS.md` is a maintained map whose rules have reasons in sidecars. The owner chose `agentRules: false` in `next.config.ts` on [#242](https://github.com/DetweilerRyan/split/pull/242#issuecomment-7393396470), merged 2026-12-08.

## Routing, the URL and the server's values

- **Asked for by the owner on [#286](https://github.com/DetweilerRyan/split/issues/286),** with the browser-API rules in [React](react.md#browser-apis), whose sidecar holds the rest of the reasons.
- **`next/navigation` owns the URL.** The guides are in `node_modules/next/dist/docs/01-app/03-api-reference/04-functions/`, for Next 16.4.5. There, `usePathname` "is a **Client Component** hook that lets you read the current URL's **pathname**". `useSearchParams` reads "the current URL's **query string**". For navigation, `useRouter`'s guide recommends: "Use the [`<Link>` component] for navigation unless you have a specific requirement for using `useRouter`."
- **History calls stay in step with those hooks.** The Native History API section says "`pushState` and `replaceState` calls integrate into the Next.js Router, allowing you to sync with `usePathname` and `useSearchParams`" (`01-app/01-getting-started/04-linking-and-navigating.md`, also [online](https://nextjs.org/docs/app/getting-started/linking-and-navigating#native-history-api)). So reading the URL through the hooks stays right if code ever needs `pushState`. On 2026-12-09 that would have gone through an adapter, since lint refused `history`.
- **A value the server knows is read there:** Next's hydration-error page gives the advice ([Text content does not match server-rendered HTML](https://nextjs.org/docs/messages/react-hydration-error), checked 2026-12-09). It says: "If the browser can reuse a server-generated value, generate it once in a Server Component and pass it as a prop".
- **"Such as the site's address in a route handler":** #286's wording said only "the site's address". The session added "in a route handler", where the request carries it. On 2026-12-09, the MCP route read it from the request. A page's share link instead used the address it was served from, read in the browser, since a preview's rooms were in a separate Liveblocks project. Without the qualifier the two rules would conflict.
- **A room's link carries its UUID's 16 bytes, base64url:** the owner's decision on [#407](https://github.com/DetweilerRyan/split/issues/407), 2026-12-14, "file an issue with all three fixes". On 2026-12-14 the segment was base64url of the whole `urn:split:room:<uuid>`, 68 characters, and an assistant retyping one changed a character, so the link opened the home page. The 22-character segment leaves less to mistype.
  - **No older form still opens a room:** the owner's "no, don't keep any backwards compatibliity" ([#407](https://github.com/DetweilerRyan/split/issues/407#issuecomment-7717877760), 2026-12-14). The 68-character links and `/r/split-<id>` links made before UUID ids carry no room.
  - **With a check character: the owner's "UUID + check, 23 chars"** ([#408](https://github.com/DetweilerRyan/split/pull/408#issuecomment-7718290439), 2026-12-15). Measured on 2026-12-14 over 20,000 random UUIDs, trying every one-character edit of each segment: without a check character, 87.88% of substitutions, 84.60% of case flips and 79.12% of neighbour swaps still decoded to a valid room id, since only 6 of a version 4 UUID's 128 bits are fixed. With the Luhn mod 64 character, none of the substitutions or case flips did, and 0.04% of swaps did: only swaps of `A` and `_`, worth 0 and 63, which Luhn mod 64 can't tell apart. Today's 68-character segment had let 7.11% of substitutions through. The option not taken: dropping the UUID's 6 fixed bits to keep the segment at 22 characters, which departed from "the UUID's 16 bytes" as #407 put it.
  - **A link that carries no room id gets the room route's not-found page:** the owner's "Its own page" ([#408](https://github.com/DetweilerRyan/split/pull/408#issuecomment-7718290439), 2026-12-15). The person keeps the link they opened in the address bar, to show whoever sent it, and the home page stays static. The option not taken: redirecting to the home page with a flag, as the room route did with no flag until then.
  - **Written here, not in [Sync](sync.md),** since the link carries the id and never reaches the room's document.

## Server and client code

- **Pages and layouts are Server Components by default.** The guide says "By default, layouts and pages are Server Components" (`01-app/01-getting-started/05-server-and-client-components.md`). The glossary adds: "They cannot use state or browser APIs" (`01-app/04-glossary.md`).
- **`'use client'` goes only where code crosses into client code.** The guide says a marked file's imports and the components it directly renders join the client bundle. "This means you don’t need to add the directive to every component that is intended for the client."
  - **Server Components passed as props stay on the server.** The rule "does not apply to Server Components passed as children or other props".
  - **(evidence)** checked in the code on 2026-12-11: only three files carried the directive, `app/RoomApp.tsx`, `app/error.tsx` and `app/r/[room]/page.tsx`.
  - **Review of #291 found the first wording** asked for the directive on every interactive file, which the repository didn't do on 2026-12-09.
- **What a route file may import** is the [entry imports check](../../scripts/check-entry-imports/README.md)'s, so this document points to it before such an import.
  - **Widened to `'use client'` files and `instrumentation-client.ts`** when #287 made the check read Next's module graph, in #297, merged 2026-12-09. The browser then loaded those before the polyfill. A server route file's own imports stay on the server.

## Composition roots

- **Added for [#299](https://github.com/DetweilerRyan/split/issues/299),** whose rule names the roots: a `route.ts`, `page.tsx`, `layout.tsx` or `*.root.tsx`, or an entry point a tool runs. _Core and shell_ stays framework-agnostic and points here, as the owner asked. The [code design principles' sidecar](code-design-principles.meta.md#only-a-composition-root-names-a-global-299) has the decision and its sources.
- **`instrumentation.ts`** joined the list on #380's pull request, 2026-12-12, when it first exported `onRequestError`, which binds `console`.
- **Why those files:** Seemann puts a composition root "as close as possible to the application's entry point". Next runs a page, a layout or a route handler as an entry, and a container's `.root.tsx` is its only caller.
- **Browser globals are bound in a client root,** since a server page can't reach the browser. Next says "Props passed to Client Components need to be serializable" (`01-app/01-getting-started/05-server-and-client-components.md`, Next 16.4.5), so a server page can't pass a client component a function either.
- **Inside a function the root runs, not on load:** a root loaded with `ssr: false` runs only in the browser, so it needs no `typeof window` check. On 2026-12-09, the room's root was loaded with `ssr: false`, so it needed no such check. Binding a global when the module loads would be an import-time effect, which _least power_ refuses.
- **The proposal found no page that needed to pass a function across the boundary,** on 2026-12-09.
- **A root reads the environment,** since `process` is a global, from #299's third pull request. When it merged, on 2026-12-09, the routes, the home page, the room's root and `next.config.ts` passed it to `src/env.ts`'s parsers. [Types and schemas' sidecar](types-and-schemas.meta.md#the-environment) has the details.

## Route handlers and `proxy.ts`

- **Where a route handler's code goes** is [code layout](code-layout.meta.md#server-only-code-beside-its-route)'s, from #239 and #240. Next's guide says route handlers "allow you to create custom request handlers for a given route using the Web Request and Response APIs" (`01-app/01-getting-started/15-route-handlers.md`).
- **No `proxy.ts` rules yet.** **(evidence)** checked in the code on 2026-12-11: the app had no `proxy.ts`. Next's guide notes: "Starting with Next.js 16, Middleware is now called Proxy to better reflect its purpose" (`01-app/01-getting-started/16-proxy.md`).

## Fast Refresh

- **The owner's decision, on [#292's pull request](https://github.com/DetweilerRyan/split/pull/296#issuecomment-7557611084):** the sync provider's caches on `globalThis`, in `src/sync/yjsProvider.ts` on 2026-12-09, are a named exception, kept out of the code design principles, which stay framework-agnostic. So the exception lives here, as Next's dev behaviour.
- **Next's guide:** "If you edit a file with exports that _aren't_ React components, Fast Refresh will re-run both that file, and the other files importing it" (`03-architecture/fast-refresh.md`).
- **What it guards:** without the caches, editing a module the provider imports would open a second client and provider, while the old ones stay connected.
- **Set on first use, not on import,** so the module keeps _least power_'s import-time rule. The provider cache was first written on import, until #292's pull request, merged 2026-12-09, moved it into `getRoomProvider`.
- **It names itself an exception to _least power_,** since the owner opened that principle's list on [#292's pull request](https://github.com/DetweilerRyan/split/pull/296#issuecomment-7558019108) to exceptions a framework guide names.
- **Written as a rule, not a one-off,** because any client connection kept in module state meets the same re-run.
- **The root names the cache and passes it down,** since [#299](https://github.com/DetweilerRyan/split/issues/299): only a root names a global, `globalThis` included, as the composition-root rule says. When #299's second pull request merged, on 2026-12-09, the cache stayed on `globalThis`, so the exception to _least power_ stood. `RoomView.root.tsx` named it in `browserServices()`, with the comment, and `getRoomProvider` took it as an argument.
- **The rooms this tab opens took the providers' map's place on `globalThis`,** on [#378](https://github.com/DetweilerRyan/split/issues/378), 2026-12-13, the session's call. The map kept each room's provider for good, and would have handed out a provider already left once rooms were released. The cache that releases them, `createRoomLoads`, now lives on `globalThis` itself, as `__splitRooms`, beside the Liveblocks client, so an edit in `next dev` keeps the rooms it holds, and doesn't enter a room a second time. The cache keeps the loader, scheduler and delays it was made with, so an edit to `roomsConfig`, or to the loader and what it calls, shows only after a reload. `openRoom` in `src/sync/yjsProvider.ts` enters the room afresh on each call. Liveblocks also shares one room per client, and `getYjsProviderForRoom` one provider per room, so a second open of a room the cache somehow lost would share its connection rather than open another.

## `next.config.ts`

- **`agentRules: false`** is the owner's choice on #242, above. What a build checks when the config loads is [Deployment](deployment.md)'s. A rule on building a value in through its `env` option went with #287.
- **`nextConfig(variables)`** came, in #299's third pull request, merged 2026-12-09, when `src/env.ts` became pure parsers. The config could no longer check the environment by importing `src/env.ts`, so it called the parsers itself.
  - **Why a function:** its tests had changed `process.env` with `vi.stubEnv`, then imported the config again. Passing variables tests the same checks with no global changed, as [testing conventions](testing/testing-conventions.md#replacing-external-dependencies) asks.
  - **Next reads only the default export,** so the named one changes nothing it loads. `npm run build` checked that on 2026-12-09.
