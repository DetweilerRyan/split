# Next.js

How to work with Next.js in this repository. The rules for SplitSmart's own use of Next.js will go here as they're decided.

## Next.js's guides

Before using or changing a Next.js API, file convention or `next.config.ts` option, read its guide in [`node_modules/next/dist/docs/`](../../node_modules/next/dist/docs/index.md). The guides are installed with `next`, so they match its version.

## The URL and the server's values

- **Use `next/navigation` for the path, the query and navigation,** not `location` or `history`.
  - **Read the path with `usePathname`, the query with `useSearchParams`, and a route's dynamic segments with `useParams`.**
  - **Navigate with `<Link>`,** or with `useRouter` where a link can't do it.
- **Read values the server knows on the server or at build time,** such as the site's address in a route handler.
- **In the browser, read the address the page is served from as [Browser APIs](components.md#browser-apis) says,** so a link made there stays on that deployment.

## Changing this document

The reasons for these rules and the decisions behind them are in [nextjs.meta.md](nextjs.meta.md). Read it only when changing or questioning a rule here.
