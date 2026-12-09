# Next.js

How SplitSmart uses Next.js, on the server and in the browser: where code runs, and how the framework's APIs are used. How a React component or hook is written, wherever it runs, is in [React](react.md).

## Next.js's guides

Before using or changing a Next.js API, file convention or `next.config.ts` option, read its guide in [`node_modules/next/dist/docs/`](../../node_modules/next/dist/docs/index.md). The guides are installed with `next`, so they match its version.

## Server and client code

- **Pages and layouts are Server Components unless their file starts with `'use client'`.** They run on the server, and can't call a hook or reach the browser.
- **Put `'use client'` at the top of a file that needs state, effects, event handlers or a browser API.**
  - **Mark the interactive file, not its parents.** A marked file's imports, and the components it renders, join the browser's bundle with it.
- **Keep app code out of what a route file imports,** as the [entry imports check](../../scripts/check-entry-imports/README.md) says. The browser loads that code through `app/RoomApp.tsx`'s loaders, after the `Temporal` polyfill.
- **Route handlers run on the server only.** [Route handlers and `proxy.ts`](#route-handlers-and-proxyts) says where their code goes.

## Routing and the URL

- **Use `next/navigation` for the path, the query and navigation,** not `location` or `history`.
  - **Read the path with `usePathname`, the query with `useSearchParams`, and a route's dynamic segments with `useParams`.**
  - **Navigate with `<Link>`,** or with `useRouter` where a link can't do it.
- **In the browser, read the address the page is served from as [Browser APIs](react.md#browser-apis) says,** so a link made there stays on that deployment.

## Route handlers and `proxy.ts`

- **Put a route handler's server-only code where [Code layout](code-layout.md#where-a-module-goes) says:** beside its route, or in a private folder of `app/api/` when two routes share it.
- **Read Next's [Proxy guide](../../node_modules/next/dist/docs/01-app/01-getting-started/16-proxy.md) before adding a `proxy.ts`.**

## The server's values

- **Read values the server knows on the server or at build time,** such as the site's address in a route handler.
- **Read an environment variable as [The environment](types-and-schemas.md#the-environment) says.** That includes the one exception: a value `next.config.ts`'s `env` option builds into a route file.

## `next.config.ts`

- **Keep `agentRules: false`,** so `next dev` writes no block of its own into `AGENTS.md`. [Next.js's guides](#nextjss-guides) take its place.
- **What a build checks when the config loads is in [Deployment](deployment.md).**

## Changing this document

The reasons for these rules and the decisions behind them are in [nextjs.meta.md](nextjs.meta.md). Read it only when changing or questioning a rule here.
