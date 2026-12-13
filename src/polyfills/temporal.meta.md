# Temporal polyfill: reasons

The reasons for [the Temporal polyfill](temporal.readme.md).

Each description of the polyfill's code below is as [#215](https://github.com/DetweilerRyan/split/pull/215), #183's second pull request, left it on 2026-12-01. On 2026-12-11, `package.json` still pinned `temporal-polyfill` 1.0.8.

- **A document of its own,** as the owner asked on #202 ([comment](https://github.com/DetweilerRyan/split/pull/202#discussion_r4749110702)): "add a temporal.md readme document". The module's long doc comment moved into it.
- **Moving to `Temporal`, and the polyfill,** are the owner's decisions on #183, which records the research behind them ([approved dependencies](https://github.com/DetweilerRyan/split/issues/183#approved-dependencies)).
  - **The polyfill:** `temporal-polyfill` 1.0.8, about 19 kB gzipped, as #183 records. Not chosen: `@js-temporal/polyfill`, a 2025 alpha of 52 kB with no global install.
  - **Safari:** stable Safari lacked `Temporal` when #183 was written; Chrome, Edge, Firefox and Node 26 had it ([delivering the polyfill](https://github.com/DetweilerRyan/split/issues/183#delivering-the-polyfill)).
- **Loaded only where it's missing,** through `RoomApp`'s loaders, as the owner chose on #183 ([delivering the polyfill](https://github.com/DetweilerRyan/split/issues/183#delivering-the-polyfill)).
  - **Sources:** Next.js's own docs, in the installed `supported-browsers.md`, advise to "conditionally load the polyfill if needed". Philip Walton's "Loading Polyfills Only When Needed" is the same pattern.
  - **Not chosen:**
    - a static import in `instrumentation-client.ts`, which ships it to every visitor;
    - `next/script`'s `beforeInteractive`, which doesn't block hydration and loads for everyone;
    - choosing by user agent, which hurts caching;
    - a hosted polyfill service, discouraged since polyfill.io's 2024 compromise.
  - **The cost:** Safari users wait for one more request, about 94 ms at the 75th-percentile mobile round trip (Alex Russell, 2024). Starting the download early in `instrumentation-client.ts` hides most of it. Android's slowest phones have `Temporal`, so they skip about 19 kB.
- **No polyfill on the server:** the owner pinned Node 26 instead ([decision](https://github.com/DetweilerRyan/split/issues/183#issuecomment-7294551530)). Loading it there would have extended its approved role beyond the browser.
- **Every edge stores strings** for a reason the polyfill makes worse, which [types and schemas' sidecar](../../docs/engineering/types-and-schemas.meta.md#codecs) gives: a polyfilled `Temporal` object clones to `{}`.
- **The end-to-end run without `Temporal` checks that it ran on the polyfill.** Deleting `Temporal` fails without an error, so an independent review of #202 found the run could silently test Chromium twice.
- **From #215 on 2026-12-01, the `polyfill` Vitest project reran `src/sync/` and `src/services/` too,** as [planned on #183](https://github.com/DetweilerRyan/split/issues/183#issuecomment-7294754122). Once the snapshot holds decoded `Temporal` values, the iPhone-only risk lives in sync: `structuredClone` turning a polyfilled `Temporal` object into `{}`.
- **Temporal's became the only polyfill on 2026-12-13.** [#393](https://github.com/DetweilerRyan/split/pull/393) removed `dialog-closedby-polyfill` and its loader, `dialogClosedBy.ts`, as the owner chose ([decision](https://github.com/DetweilerRyan/split/pull/393#issuecomment-7677287340)): no dialog set `closedby` once the room's dialogs became sheets. Its `readme.md` had kept the entry imports check "while `dialogClosedBy` needs a polyfill"; from then on the check guards Temporal alone.
