# Next.js

How SplitSmart uses Next.js, on the server and in the browser: where code runs, and how the framework's APIs are used. How a React component or hook is written, wherever it runs, is in [React](react.md).

## Next.js's guides

Before using or changing a Next.js API, file convention or `next.config.ts` option, read its guide in [`node_modules/next/dist/docs/`](../../node_modules/next/dist/docs/index.md). The guides are installed with `next`, so they match its version.

## Server and client code

- **Pages and layouts are Server Components unless their file starts with `'use client'`.** They run on the server. They can't use state or browser APIs, so they can't call a hook.
- **Put `'use client'` only on the file where code crosses from a Server Component into client code.** The files it imports need none.
  - **A marked file's imports, and the components it renders directly, are client code too.** A Server Component passed to it as `children` or another prop stays a Server Component.
- **Before adding an import to a route file, read the [entry imports check](../../scripts/check-entry-imports/README.md).**
- **Route handlers run on the server only.** [Route handlers and `proxy.ts`](#route-handlers-and-proxyts) says where their code goes.

## Routing and the URL

- **Use `next/navigation` for the path, the query and navigation,** not `location` or `history`.
  - **Read the path with `usePathname`, the query with `useSearchParams`, and a route's dynamic segments with `useParams`.**
  - **Navigate with `<Link>`,** or with `useRouter` where a link can't do it.
- **In the browser, read the address the page is served from as [Browser APIs](react.md#browser-apis) says,** so a link made there stays on that deployment.

## Route handlers and `proxy.ts`

- **Before placing a route handler's server-only code, read [Code layout](code-layout.md#where-a-module-goes).**
- **Read Next's [Proxy guide](../../node_modules/next/dist/docs/01-app/01-getting-started/16-proxy.md) before adding a `proxy.ts`.**

## The server's values

- **Read values the server knows on the server or at build time,** such as the site's address in a route handler.
- **Before reading an environment variable, or building one into a route file through `next.config.ts`'s `env`, read [The environment](types-and-schemas.md#the-environment).**

## Fast Refresh

- **Keep a client-side connection that must outlive Fast Refresh on `globalThis`,** set on first use, such as a sync client. Fast Refresh re-runs an edited module and the modules importing it. In module state, each edit would open a second connection while the old one stays open.
  - **Say so in a comment beside it,** citing Next's [Fast Refresh guide](../../node_modules/next/dist/docs/03-architecture/fast-refresh.md).
  - **It's an exception to [_least power_](code-design-principles.md#3-least-power-use-the-least-powerful-construct-that-does-the-job)'s ban on writing to a global.** Keep everything else off `globalThis`.

## `next.config.ts`

- **Keep `agentRules: false`,** so `next dev` writes no block of its own into `AGENTS.md`. [Next.js's guides](#nextjss-guides) take its place.
- **What a build checks when the config loads is in [Deployment](deployment.md).**

## Changing this document

The reasons for these rules and the decisions behind them are in [nextjs.meta.md](nextjs.meta.md). Read it only when changing or questioning a rule here.
