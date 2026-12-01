# Temporal polyfill: reasons

The reasons for [the Temporal polyfill](temporal.md).

- **A document of its own,** as the owner asked on #202 ([comment](https://github.com/DetweilerRyan/split/pull/202#discussion_r4749110702)): "add a temporal.md readme document". The module's long doc comment moved into it.
- **Moving to `Temporal`, and the polyfill,** are the owner's decisions on #183, which records the research behind them ([issue](https://github.com/DetweilerRyan/split/issues/183)).
  - **The polyfill:** `temporal-polyfill` 1.0.8, about 19 kB gzipped. Not chosen: `@js-temporal/polyfill`, a 2025 alpha of 52 kB with no global install.
  - **Safari:** stable Safari lacked `Temporal` when #183 was written; Chrome, Edge, Firefox and Node 26 had it.
- **Loaded only where it's missing,** through `RoomApp`'s loaders, as the owner chose on #183. Next.js's own docs advise "conditionally load the polyfill if needed".
  - **Not chosen:** a static import in `instrumentation-client.ts`, which ships it to every visitor; `next/script`'s `beforeInteractive`, which doesn't block hydration; choosing by user agent; and a hosted polyfill service.
  - **The cost:** Safari users wait for one more request. Starting the download early in `instrumentation-client.ts` hides most of it.
- **No polyfill on the server:** the owner pinned Node 26 instead ([decision](https://github.com/DetweilerRyan/split/issues/183#issuecomment-7294551530)). Loading it there would have extended its approved role beyond the browser.
- **`structuredClone` turns a polyfilled `Temporal` object into `{}`,** where native `Temporal` throws `DataCloneError`, as #183's research found. That's why every edge stores strings.
