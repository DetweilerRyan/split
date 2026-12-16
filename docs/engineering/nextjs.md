# Next.js

How SplitSmart uses Next.js, on the server and in the browser: where code runs, and how the framework's APIs are used. How a React component or hook is written, wherever it runs, is in [React](react.md).

## Next.js's guides

Before using or changing a Next.js API, file convention or `next.config.ts` option, read its guide in [`node_modules/next/dist/docs/`](../../node_modules/next/dist/docs/index.md). The guides are installed with `next`, so they match its version.

## Server and client code

- **Pages and layouts are Server Components unless their file starts with `'use client'`.** They run on the server. They can't use state or browser APIs, so they can't call a hook.
- **Put `'use client'` only on the file where code crosses from a Server Component into client code.** The files it imports need none.
  - **A marked file's imports, and the components it renders directly, are client code too.** A Server Component passed to it as `children` or another prop stays a Server Component.
- **Before adding an import to a `'use client'` file, a route file or `instrumentation-client.ts`, read the [entry imports check](../../scripts/check-entry-imports/README.md).**
- **Route handlers run on the server only.** [Route handlers and `proxy.ts`](#route-handlers-and-proxyts) says where their code goes.

## Composition roots

Only a composition root names a global, as [_core and shell_](code-design-principles.md#1-core-and-shell-keep-essential-logic-apart-from-the-machinery-around-it) says. `npm run lint` lets these files name one, along with tests, test helpers and `src/polyfills/`.

- **These files are roots:**
  - a `route.ts`, `page.tsx` or `layout.tsx` under `app/`;
  - a `*.root.tsx` under `app/`, given only to the modules [Containers](react.md#containers) names;
  - an entry point a tool runs, such as `next.config.ts`, `instrumentation.ts`, `instrumentation-client.ts`, or a test's setup or global setup file.
- **List a new setup file in [`.oxlintrc.json`](../../.oxlintrc.json)'s exemptions,** which name each one by its path.
- **Import a route, page, layout or `*.root.tsx` only as [Composition roots](composition-roots.md#the-strict-import-rule) allows.**
- **Bind browser globals in a client root,** a `*.root.tsx`. A server page can't reach `window`, and can't pass a function to a client component.
- **Bind them inside a function the root runs,** such as its `useState` initializer, never when its module loads.
- **Read the environment in a root,** and pass it to `src/env.ts`'s parsers, as [The environment](types-and-schemas.md#the-environment) says.

## Routing and the URL

- **Use `next/navigation` for the path, the query and navigation,** not `location` or `history`.
  - **In client code, read the path with `usePathname`, the query with `useSearchParams`, and a route's dynamic segments with `useParams`.** A server page reads its segments from its `params` prop.
    - **Except under a room: read which of its pages shows from `usePathname`, through `roomPageOf`.** Its pages move through the browser's history, which updates `usePathname` but leaves `useParams` with the segments of the page first opened.
  - **Navigate with `<Link>`,** or with `useRouter` where a link can't do it.
  - **Move between a room's pages through the room's `navigation`, and link them with `RoomLink`,** never `<Link>` or `useRouter`. They push to the browser's history, which Next follows ([Native History API](../../node_modules/next/dist/docs/01-app/01-getting-started/04-linking-and-navigating.md)), so a phone that's lost its connection still opens them. Wrong: a `<Link>` to the People page, which asks the server for the page and, offline, fails to load it. Each entry the room pushes keeps the way there in its state, under its own key, so Back follows it after a reload too. `router.refresh()` and server actions replace the current entry's state, so they drop the way there; that's safe, as Back then replaces the page with the one it's under rather than going back. Neither is used under a room today.
- **In the browser, read the address the page is served from as [Browser APIs](react.md#browser-apis) says,** so a link made there stays on that deployment.
- **Build a room's path with `roomPath`, and its pages' with `peoplePath`, `personPath` and `addPersonPath`; read a room's segment with `decodeRoomParam`,** from [`src/domain/room/roomPath.ts`](../../src/domain/room/roomPath.ts). A room's link is `/r/<segment>`, where the segment is the 16 bytes of the room id's UUID, base64url-encoded without padding, then their Luhn mod 64 check character: 23 characters. A segment in any other form, or whose check character doesn't match, carries no room id. Wrong: a segment of the UUID's bytes alone, where most one-character typos name another room.
  - **Show a link that carries no room id the room route's not-found page,** through `notFound()`, so the link stays in the address bar. Wrong: redirecting to the home page with a flag that picks its message.
  - **Keep the room in its route's layout, and render nothing in each of its pages,** so moving between them keeps it mounted and connected. The room shows the page its path names.
  - **Decode the segment in each of the room's server pages, before anything streams,** so `notFound()` answers 404. The layout decodes it too, and shows the room only for a segment that names one, as a `notFound()` thrown in a layout skips its own segment's not-found page. Wrong: decoding it in the client root, where the response has already started with 200.
  - **Give the room's client code its Suspense boundary below the page, never through a route `loading.tsx`.** A fallback that streams sends the status first, so a later `notFound()` keeps 200. Wrong: a `loading.tsx` beside one of the room's pages.

## Route handlers and `proxy.ts`

- **Before placing a route handler's server-only code, read [Code layout](code-layout.md#where-a-module-goes).**
- **Read Next's [Proxy guide](../../node_modules/next/dist/docs/01-app/01-getting-started/16-proxy.md) before adding a `proxy.ts`.**

## The server's values

- **Read values the server knows on the server or at build time,** such as the site's address in a route handler.
- **Before reading an environment variable, read [The environment](types-and-schemas.md#the-environment).**

## Fast Refresh

- **Keep a client-side connection that must outlive Fast Refresh in a cache on `globalThis`,** set on first use, such as a chat socket.
  - **Let the composition root name the cache and pass it down,** since only a root names a global.
  - **Say so in a comment beside it,** citing Next's [Fast Refresh guide](../../node_modules/next/dist/docs/03-architecture/fast-refresh.md).
  - **It's the one exception Fast Refresh adds to [_least power_](code-design-principles.md#3-least-power-use-the-least-powerful-construct-that-does-the-job)'s ban on writing to a global.**

## `next.config.ts`

- **Keep `agentRules: false`,** so `next dev` writes no block of its own into `AGENTS.md`. [Next.js's guides](#nextjss-guides) take its place.
- **What a build checks when the config loads is in [Deployment](deployment.md).**
- **Build the config in the exported `nextConfig(variables)`,** which checks the environment, and export `nextConfig(process.env)` as the default. A test then passes variables, rather than changing `process.env`.

## Fonts

- **Load each font from its Fontsource package's CSS, in [`app/packagedFonts.ts`](../../app/packagedFonts.ts),** which the root layout, the browser tests' setup and Storybook's preview each import. Name its family in `app/index.css`'s `@theme`, as the package's CSS names it. Wrong: `next/font/local` pointing at a package's files, whose generated family names the tests and stories can't load; or a font host's stylesheet, which sends each visitor's address to the host.
- **Add a weight or style as its own stylesheet from the static package,** such as `@fontsource/<family>/600-italic.css`, not the whole family or its variable package.

## Changing this document

The reasons for these rules and the decisions behind them are in [nextjs.meta.md](nextjs.meta.md). Read it only when changing or questioning a rule here.
