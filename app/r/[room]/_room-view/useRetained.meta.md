# `useRetained`: reasons and sources

Why [`useRetained`](useRetained.ts) retains a cache entry the way it does, the sources behind it, and the options not taken. Read this only when changing or questioning the hook. [`useRetained.readme.md`](useRetained.readme.md) says what the hook is for and how to use it.

The owner asked for this sidecar on [#389](https://github.com/DetweilerRyan/split/pull/389) ([comment](https://github.com/DetweilerRyan/split/pull/389#discussion_r4905068365)): "write an md side car for this file." Then clarified ([comment](https://github.com/DetweilerRyan/split/pull/389#issuecomment-7676123644)): "I meant for a useRetained.md sidecar that documents what problem it exsits to solve and how to use it and possibly what code design principles it enableds or uses. the meta.md sidecar is likely also relevant to add especially if there are plans for improving it or generalizing it further in the future."

Each description of the hook below is as #389 left it on 2026-12-13. The hook came from [#378](https://github.com/DetweilerRyan/split/issues/378), which the owner opened after calling the room cache's growth a memory leak on #377 ([comment](https://github.com/DetweilerRyan/split/pull/377#discussion_r4899625758)): "we will need a generalized solution to this problem if not for this benign memory leak but for use cases in the future."

## Retaining at commit, never during render

- **On 2026-12-13, `useRetained` retained only in `useEffect`.** A render that suspends, a Strict Mode first render, or a transition React abandons runs no effect and no cleanup. So a retain taken during render could never be released. React has no cleanup for a render that never commits ([react#15317](https://github.com/facebook/react/issues/15317)).
- **So an entry starts unretained, with its delays running once its load settles,** and a commit's retain cancels them. That half lives in [`createRetainedCache`](../../../../src/utils/retainedCache.ts); the hook relies on it. #378 records the precedents, researched on 2026-12-12 ([research](https://github.com/DetweilerRyan/split/issues/378)):
  - **TanStack Query** schedules garbage collection when a query is created, and raises `gcTime` to at least 1 s under Suspense ([`query.ts`](https://github.com/TanStack/query/blob/main/packages/query-core/src/query.ts), [`suspense.ts`](https://github.com/TanStack/query/blob/main/packages/react-query/src/suspense.ts)).
  - **Relay** takes a temporary retain while rendering and a permanent one on commit ([`SuspenseResource.js`](https://github.com/facebook/relay/blob/main/packages/react-relay/relay-hooks/SuspenseResource.js)).
  - **Apollo** uses `autoDisposeTimeoutMs`, and warns that a load slower than the timeout can be evicted while a render still waits on it ([`SuspenseCache.ts`](https://github.com/apollographql/apollo-client/blob/main/src/react/internal/cache/SuspenseCache.ts)). That's why the cache starts its delays when a load settles, not when it starts.
  - **Their default delays** were 5 minutes for TanStack and Relay, and 30 seconds for Apollo, as #378 recorded on 2026-12-12.
- **Not taken: a ref count kept during render.** The owner's starting point on #377 was "a ref count of each mounted component … triggering a 2 minute timeout". #378 kept the count, and moved where it's taken to the commit for the reasons above.
- **The delays the entry runs on are the owner's,** set by the room's root, not the hook: "5 s disconnect, 2 min cache" ([comment](https://github.com/DetweilerRyan/split/pull/389#issuecomment-7666673403)), "Wait for sync" ([comment](https://github.com/DetweilerRyan/split/pull/389#issuecomment-7666754622)) and "Stop after 2 minutes" ([comment](https://github.com/DetweilerRyan/split/pull/389#issuecomment-7667072705)), all on 2026-12-13.

## How it behaves under React's extra renders

Each case below is one of [`useRetained.browser.test.tsx`](useRetained.browser.test.tsx)'s tests, as #389 left them on 2026-12-13.

- **Strict Mode** runs a mounted component's effect, its cleanup, and the effect again. On 2026-12-13 that was a retain, a release and a retain. The release starts the entry's wait for its delays, and the second retain cancels it, so nothing is let go.
- **Suspense:** the render that suspends reads an entry nothing retains yet. When the load settles and the component commits, the effect retains it. If the commit comes first, its timers never start.
- **An abandoned transition** reads an entry for a key that never commits. Nothing retains it, so its delays let it go, while the entry the screen shows stays retained.

## Holding the replaced value in state

- **On 2026-12-13, `useRetained` kept the retained value in state, keyed by the key it was retained for.** The first version on #389 forced a re-render instead. Its browser test showed the re-render got the dropped promise back: the React Compiler memoizes `read(key)` until `read` or `key` changes, and neither had.
- **Not taken: a forced re-render that calls `read(key)` again,** for that reason.
- **The root rebuilds its wiring for the new value** with [`useBuiltFor`](useBuiltFor.ts), whose browser test drives this case through the real cache.

## Forgetting the replacement when the key changes

- **On 2026-12-13, `useRetained` dropped its replacement during the render where the key changed.** Without that, a key that changed and came back would show the value retained for it earlier, which the cache may have let go since. #389's browser test "forgets the value it retained in place of a dropped one once its key changes" commits that stale value without the reset.
- **The room's root never changes the key:** on 2026-12-13, `RoomRoot` was mounted with `key={roomId}`, so each room got a new component. The reset is there for a caller that keeps one component across keys, as a generic hook may have.

## Fast Refresh and the cache on `globalThis`

- **The cache lives on `globalThis`, not in the hook or a module.** On 2026-12-13, the room's root kept it as `__splitRooms`, as [Next.js's sidecar](../../../../docs/engineering/nextjs.meta.md#fast-refresh) records. A module-level cache would be made again by each edit in `next dev`, entering every room a second time while the old cache still held it.
- **Fast Refresh runs every effect again on an edit:** "Hooks with dependencies—such as `useEffect`, `useMemo`, and `useCallback`—will _always_ update during Fast Refresh", in Next.js 16.4.5's installed [Fast Refresh guide](../../../../node_modules/next/dist/docs/03-architecture/fast-refresh.md), on 2026-12-13. For this hook that's a release and a retain of the same entry, which the retain's cancel makes harmless, as under Strict Mode. The same guide says `useState` keeps its value, so a replacement survives an edit, still keyed by its key.
- **The cache keeps the delays and loader it was made with** until a reload. On 2026-12-13 the root's comment said so for `roomsConfig`.

## Beside the room's root, not in `src/hooks/`

- **On 2026-12-13, the room's root was `useRetained`'s only user.** [Code layout](../../../../docs/engineering/code-layout.md) keeps code beside its one user, and the lint check `check-shared-folders` fails a module in `src/hooks/` that fewer than two folders import.
- **Only the cache is shared:** `createRetainedCache` is in `src/utils/` from the start, as the owner decided on #378: "a reusable, generalized solution, in `src/utils/` from the start." It has no React in it.

## Improving or generalizing it

Open options and known limits, as #389 left the hook and its cache on 2026-12-13. None is planned.

- **Moving it to `src/hooks/`:** open once a second folder retains a cached value while it shows it, such as a second route. `check-shared-folders` then allows it there, and code layout's rule moves it.
- **Other kinds of value:** open. `createRetainedCache` took any value whose load says how to rest, wake and dispose of it, and when it's idle. A second kind, such as another live subscription, would need its own cache from a root, and could share this hook.
- **One replacement at a time:** on 2026-12-13, `useRetained` held at most one replaced value, for the key it last read. A key that changed and came back read the cache again, at the cost of a render. No caller changed its key, so nothing measured that cost.
- **A full room reopened within 5 s isn't reconnected:** on 2026-12-13, the cache woke only a resting value, and a room rests 5 s after nothing shows it. A room Liveblocks turned away as full, shown again sooner, stayed turned away until a reload or until it was let go again. Not taken on #389: waking on every retain, which calls `wake` on values that never rested.
- **Retaining several keys at once:** not considered on #389. A screen that shows a list of cached values would need a hook over many keys, or one component per key.
