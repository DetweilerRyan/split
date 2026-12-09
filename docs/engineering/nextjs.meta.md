# Next.js: reasons and sources

Why [nextjs.md](nextjs.md)'s rules are as they are. Read it only when changing or questioning a rule there.

## The document

- **Its own document,** as the owner asked on [#242](https://github.com/DetweilerRyan/split/pull/242#issuecomment-7400571745): "make a dedicated next js doc that includes the pointer and is a placeholder for future guidelines we may come up with." Earlier commits had put the pointer in code design principles, then as a row of the engineering index ([comment](https://github.com/DetweilerRyan/split/pull/242#issuecomment-7393511168)).

## Next.js's guides

- **Why the guides:** Next 16 ships docs matching its version in `node_modules/next/dist/docs/`. Its APIs may differ from what an agent learned in training.
- **Why not Next's own block:** by default, `next dev` appends a block to `AGENTS.md` when it detects an agent, and re-adds it if removed. `AGENTS.md` is a maintained map whose rules have reasons in sidecars. The owner chose `agentRules: false` in `next.config.ts` on [#242](https://github.com/DetweilerRyan/split/pull/242#issuecomment-7393396470).

## The URL and the server's values

- **Asked for by the owner on [#286](https://github.com/DetweilerRyan/split/issues/286),** with the browser-API rules in [components and hooks](components.md#browser-apis), whose sidecar holds the rest of the reasons.
- **`next/navigation` owns the URL.** The guides installed with Next 16.4.5 say `usePathname` "is a **Client Component** hook that lets you read the current URL's **pathname**", and `useSearchParams` reads "the current URL's **query string**" (`node_modules/next/dist/docs/01-app/03-api-reference/04-functions/`). For navigation, `useRouter`'s guide recommends: "Use the [`<Link>` component] for navigation unless you have a specific requirement for using `useRouter`."
- **History calls stay in step with those hooks.** The Native History API section says "`pushState` and `replaceState` calls integrate into the Next.js Router, allowing you to sync with `usePathname` and `useSearchParams`" (`01-app/01-getting-started/04-linking-and-navigating.md`, also [online](https://nextjs.org/docs/app/getting-started/linking-and-navigating#native-history-api)). So reading the URL through the hooks stays right if code ever needs `pushState`, which would go through an adapter, since lint refuses `history`.
- **A value the server knows is read there:** Next's hydration-error page advises "If the browser can reuse a server-generated value, generate it once in a Server Component and pass it as a prop" ([Text content does not match server-rendered HTML](https://nextjs.org/docs/messages/react-hydration-error), checked 2026-12-09).
- **"Such as the site's address in a route handler":** #286's wording said only "the site's address". The session added "in a route handler", where the MCP route reads it from the request. A page's share link instead uses the address it's served from, read in the browser, since a preview's rooms are in a separate Liveblocks project. Without the qualifier the two rules would conflict.
