# Entry imports check

[`check-entry-imports.ts`](check-entry-imports.ts) fails when a module the browser loads before the `Temporal` polyfill reaches app code. `npm run lint` runs it from the repository root, so a failure fails CI.

A browser without `Temporal`, such as Safari, gets the polyfill only through [`app/RoomApp.tsx`](../app/RoomApp.tsx)'s `next/dynamic` loaders. Each loader installs it before importing its chunk. A module that runs before those loaders, and reaches `Temporal`, breaks the app in that browser alone.

## What it checks

It checks these modules:

- each Next.js route file in `app/`: a page, a layout, and their loading, error and not-found UI;
- `app/RoomApp.tsx`;
- `instrumentation-client.ts`;
- the modules its `ALLOWED` list names: the polyfill loaders in `src/polyfills/`.

It requires:

- **Each checked module imports statically only** Next.js, React, a stylesheet, or another checked module. A type-only import is allowed anywhere, since it runs nothing.
- **A route file imports with `import()` only** `app/RoomApp` or a module in `src/polyfills/`. So it can't load app code through a `next/dynamic` loader of its own.
- **Each `next/dynamic` loader in `app/RoomApp.tsx` is a function written in place.** It awaits `loadTemporalPolyfill()` in a statement of its own, before any `import()` it makes.

It passes with `None of the <n> modules loaded before the Temporal polyfill imports app code.`

## When it fails

Each error names the module, the import, and what to do. To fix one:

- **Move the import** into the chunk a `RoomApp` loader imports. Most app code belongs there.
- **Import it lazily** through a `RoomApp` loader that awaits the polyfill, rather than a loader of the route file's own.
- **Make it a type-only import,** if only its type is needed.

Add a module to `ALLOWED` only when it can't reach `Temporal`. Say why in a comment beside it.

## Running it by hand

```sh
node scripts/check-entry-imports.ts
```

## Tests

- **[`check-entry-imports.test.ts`](check-entry-imports.test.ts)** checks its parsing and rules on single modules.
- **[`check-entry-imports.real.test.ts`](check-entry-imports.real.test.ts)** runs it on throwaway projects built from the fixtures in [`check-entry-imports-fixtures/`](check-entry-imports-fixtures/).
  - `base` is a small app laid out as the script expects.
  - Each other folder holds the files one scenario adds or replaces.
  - Each fixture file ends in `.txt`, as oxCrap's do, so no tool lints, formats or type-checks it. The test takes the suffix off as it copies.

## Changing this document

The reasons for the check, and the options not taken, are in [check-entry-imports.meta.md](check-entry-imports.meta.md). Read it only when changing or questioning the check.
