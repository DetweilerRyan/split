# Temporal polyfill

[`temporal.ts`](temporal.ts) gives the app `Temporal` in a browser that lacks it. Today that's Safari, and every browser on iOS, since all of them use WebKit. A browser with `Temporal` never downloads the polyfill.

## How the app loads it

`loadTemporalPolyfill()` imports `temporal-polyfill/global` when `globalThis` has no `Temporal`, and does nothing otherwise. It resolves once `Temporal` is there. It rejects when the download fails, as a failed app chunk does, and [`app/error.tsx`](../../app/error.tsx) asks the person to check their connection and refresh.

- **[`app/RoomApp.root.tsx`](../../app/RoomApp.root.tsx)'s loaders await it** before they import any app code, so no code that uses `Temporal` runs first.
- **[`instrumentation-client.ts`](../../instrumentation-client.ts) starts it early,** before the page hydrates, and doesn't wait for it. Only the loaders' await guarantees that `Temporal` exists before app code runs.
- **The server needs no polyfill.** Production runs Node 26, whose `Temporal` is native.

## Rules

- **Load app code only through a `RoomApp` loader that awaits the polyfill.** [The entry imports check](../../scripts/check-entry-imports/README.md) fails client code, or a loader, that doesn't.
- **Import only `temporal-polyfill/global`,** never its ponyfill entry or `/implementation`. Two `Temporal` implementations in one page break `instanceof`.
- **Store a `Temporal` value's encoded form at every edge,** as [types and schemas' codecs](../../docs/engineering/types-and-schemas.md#codecs) says.

## How it's tested

- **[`temporal.test.ts`](temporal.test.ts)** checks that it loads the polyfill only when `Temporal` is missing.
- **The `polyfill` Vitest project,** which [testing conventions](../../docs/engineering/testing/testing-conventions.md) describes, reruns unit tests with the built-in `Temporal` replaced by the polyfill. [`temporal.setup.ts`](temporal.setup.ts) makes the swap, and throws if it didn't happen.
- **The end-to-end tests run every scenario that opens the app twice in Chromium,** the second time with `Temporal` deleted, as [end-to-end testing](../../docs/engineering/testing/end-to-end-testing.md) says. That run fails if the app didn't end up on the polyfill's `Temporal`.

## Removing it

Remove the polyfill once every browser the app supports ships `Temporal`. Delete each of these:

- this module, its sidecar, `temporal.test.ts` and `temporal.setup.ts`;
- its calls in `app/RoomApp.root.tsx` and `instrumentation-client.ts`;
- the `polyfill` project in `vitest.config.ts`, and its row in [testing conventions](../../docs/engineering/testing/testing-conventions.md);
- the `without-temporal` project in `playwright.config.ts`, the `@no-browser` tags, and their rules in [end-to-end testing](../../docs/engineering/testing/end-to-end-testing.md);
- `temporal-polyfill` in `package.json`, and its entry in the check's `ALLOWED`.

Keep the `RoomApp` loaders, which then only import their chunks. Keep [the entry imports check](../../scripts/check-entry-imports/README.md) while `dialogClosedBy` needs a polyfill.

## Changing this document

The reasons for loading the polyfill this way, and the options not taken, are in [temporal.meta.md](temporal.meta.md). Read it only when changing or questioning how the polyfill loads.
