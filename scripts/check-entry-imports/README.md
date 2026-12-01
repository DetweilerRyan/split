# Entry imports check

[`check-entry-imports.ts`](check-entry-imports.ts) fails when a module the browser loads before the `Temporal` polyfill reaches app code. `npm run lint` runs it from the repository root, so a failure fails CI.

A browser without `Temporal`, such as Safari, gets the polyfill only through [`app/RoomApp.tsx`](../../app/RoomApp.tsx)'s `next/dynamic` loaders. Each loader installs it before importing its chunk. A module that runs before those loaders, and reaches `Temporal`, breaks the app in that browser alone.

## What it checks

It checks these modules:

- each Next.js route file in `app/`: `page`, `layout`, `template`, `loading`, `error`, `global-error`, `not-found`, `global-not-found`, `forbidden`, `unauthorized` and `default`;
- `app/RoomApp.tsx`;
- `instrumentation-client.ts` or `.js`, at the root or in `src/`;
- the modules its `ALLOWED` list names: the polyfill loaders in `src/polyfills/`.

It requires:

- **Each checked module imports statically only** Next.js, React, a stylesheet, or another checked module. A type-only import is allowed anywhere, since it runs nothing.
- **Each checked module imports with `import()` only** `app/RoomApp` or a module in `ALLOWED`, outside RoomApp's loaders. So it can't load app code through a loader of its own.
- **Each module in `ALLOWED` imports with `import()` only** its own polyfill package.
- **Each `next/dynamic` loader in `app/RoomApp.tsx` is a function written in place.** It awaits `loadTemporalPolyfill()` in a statement of its own, before any `import()` it makes.

It passes with `None of the <n> modules loaded before the Temporal polyfill imports app code.`

## When it fails

Each error names the module, and the import or the loader's line, and says what to do. To fix one:

- **Move the import** into the chunk a `RoomApp` loader imports. Most app code belongs there.
- **Import it lazily** through a `RoomApp` loader that awaits the polyfill, rather than a loader of the route file's own.
- **Make it a type-only import,** if only its type is needed.
- **Await the polyfill first,** in a loader that skips it: make `await loadTemporalPolyfill();` its own statement, before the loader's `import()`.

Add a module to `ALLOWED`, in [`rules.ts`](rules.ts), only when it can't reach `Temporal`. Say why in a comment beside it.

## Running it by hand

```sh
node scripts/check-entry-imports/check-entry-imports.ts
```

## How it's built

[`check-entry-imports.ts`](check-entry-imports.ts) only connects [`run.ts`](run.ts) to the real file system and the process. The modules beside it do the work:

| Module                       | What it does                                                                   |
| :--------------------------- | :----------------------------------------------------------------------------- |
| [`rules.ts`](rules.ts)       | Lists the checked modules and `ALLOWED`, and decides what each may import      |
| [`parse.ts`](parse.ts)       | Reads a module's imports, and RoomApp's loaders, from its source               |
| [`resolve.ts`](resolve.ts)   | Finds the file an import names, as the bundler would                           |
| [`modules.ts`](modules.ts)   | Gathers the checked modules in a project, with what `parse.ts` reads from each |
| [`problems.ts`](problems.ts) | Words an error for each import or loader the rules refuse                      |
| [`run.ts`](run.ts)           | Runs the check on a project, and says what to print and how to exit            |

## Tests

- **Each module's unit test,** beside it, checks that module alone. `modules.test.ts` and `run.test.ts` read an in-memory project, with no files on disk.
- **[`check-entry-imports.real.test.ts`](check-entry-imports.real.test.ts)** runs it on throwaway projects built from the fixtures in [`fixtures/`](fixtures/).
  - `base` is a small app laid out as the script expects.
  - Each other folder holds the files one scenario adds or replaces.
  - Each fixture file ends in `.txt`, which the test takes off as it copies.

## Changing this document

The reasons for the check, and the options not taken, are in [README.meta.md](README.meta.md). Read it only when changing or questioning the check.
