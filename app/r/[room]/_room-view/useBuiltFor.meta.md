# `useBuiltFor`: reasons and sources

Why [`useBuiltFor`](useBuiltFor.ts) keeps what it builds the way it does, the sources behind it, and the options not taken. Read this only when changing or questioning the hook. [`useBuiltFor.readme.md`](useBuiltFor.readme.md) says what the hook is for and how to use it.

The owner asked for these documents on [#389](https://github.com/DetweilerRyan/split/pull/389) ([comment](https://github.com/DetweilerRyan/split/pull/389#issuecomment-7676245946)): "do the same for useBuiltFor", as for [`useRetained`](useRetained.meta.md).

Each description of the hook below is as #389 left it on 2026-12-13.

## Where it came from

- **#389, for [#378](https://github.com/DetweilerRyan/split/issues/378), let the rooms' cache drop a room between a render and its commit.** `useRetained` then gives the component the room loaded in its place, and the room's root must build its wiring again for that provider.
- **On 2026-12-13, before the hook, `RoomRoot` did this inline,** with the same state-and-guard pattern. The session's review of 873a8f5 on #389 asked for a browser test showing that the root rebuilds its wiring on this path, through the real cache. Moving the pattern into a hook made it testable without rendering the room's whole root.
- **Not taken: exporting `RoomRoot` for the test.** Rendering it needs Liveblocks, IndexedDB and every service the root builds, so a test of one rebuild would have faked most of the app. The hook's test drives the same path through the real `createRetainedCache` and `useRetained`.

## State set during render, with a guard

- **On 2026-12-13, `useBuiltFor` kept what it built in `useState`, and set new state during the render where the source changed,** guarded by comparing the source.
- **That's React's documented pattern** in "Storing information from previous renders", in [`useState`'s reference](https://react.dev/reference/react/useState#storing-information-from-previous-renders), as read on 2026-12-13 (React 19.3.1 was installed):
  - "if you call a `set` function while rendering, it must be inside a condition like `prevCount !== count` … Otherwise, your component would re-render in a loop until it crashes";
  - "React will re-render that component immediately after your component exits with a `return` statement, and before rendering the children. This way, children don't need to render twice";
  - "This pattern can be hard to understand and is usually best avoided. However, it's better than updating state in an effect."
- **Not taken: `useMemo`.** Its [reference](https://react.dev/reference/react/useMemo#caveats), as read on 2026-12-13, says "React will throw away the cache if your component suspends during the initial mount", and that "since `useMemo` is performance optimization, not a semantic guarantee, React may throw away the cached value". The root's wiring holds slots that must keep one identity, and its render suspends on the room's load, so a discarded cache would build new slot components, which React would mount afresh, losing their state.
- **Not taken: an effect that rebuilds.** The render where the source changed would commit a result built for the old source, and the effect's update would render the component again. React's quote above names updating state in an effect as the worse option.

## The React Compiler

- **On 2026-12-13, `babel-plugin-react-compiler` 1.0.0 compiled `useBuiltFor` without bailing out.** Run on the file alone, it reported `CompileSuccess`. It kept the guard, and memoized the rebuild by `build` and `source`.
- **The hook's identity guarantee doesn't rest on the compiler.** It comes from `useState`, which React keeps. The compiler's memo cache only skips work.
- **The tests run compiled:** on 2026-12-13, `vitest.config.ts` compiled tests with the compiler, as `next.config.ts` did for the app (`reactCompiler: true`), so the browser test saw the memoizing users get.
- **The same compiler is why `useRetained` keeps its replacement in state**, as [its sidecar](useRetained.meta.md#holding-the-replaced-value-in-state) says. That's the source change `useBuiltFor` follows.

## Improving or generalizing it

Open options and known limits, as #389 left the hook on 2026-12-13. None is planned.

- **Moving it to `src/hooks/`:** open once a second folder imports it. On 2026-12-13, `RoomRoot` was its only user, and `check-shared-folders` fails a module in `src/hooks/` that fewer than two folders import.
- **Comparing by `===` only:** a source that's equal in value but new in identity rebuilds. No caller needed another comparison on 2026-12-13.
- **No cleanup for what it replaced:** a result built for an old source is dropped, not disposed of. On 2026-12-13 the root's wiring held nothing to close, and closing a provider was the rooms' cache's job. A result that needs closing would need an effect, which the hook doesn't have.
- **A discarded first build:** under Strict Mode, React calls the state initializer twice and keeps one result. That's harmless only because `build` is pure, which `useBuiltFor.readme.md` asks of callers.
