# Entry imports check

[`check-entry-imports.ts`](check-entry-imports.ts) fails when a module the browser loads before the `Temporal` polyfill reaches app code. `npm run check:entry-imports` runs it from the repository root, and so does CI.

A browser without `Temporal`, such as Safari, gets the polyfill only through [`app/RoomApp.root.tsx`](../../app/RoomApp.root.tsx)'s `next/dynamic` loaders. Each loader installs it before importing its chunk. A module that runs before those loaders, and reaches `Temporal`, breaks the app in that browser alone.

## What it checks

It runs `next analyze`, then reads the module graph `next analyze export` writes, as Next ships it to the browser. From each route's first modules, it follows every import the browser makes before the polyfill:

- Next's client bootstrap, which loads `instrumentation-client.ts`;
- each client component a route renders: a module marked `'use client'`, and what it imports.

A server component, and what only it imports, runs on the server, so the graph leaves it out. A route file without `'use client'` may import any app module.

It requires:

- **Each module the browser loads before the polyfill is allowed:** Next.js, React, a stylesheet, or a module [`rules.ts`](rules.ts) lists. Any other app module or package fails.
  - **A stylesheet is any module Turbopack marks `css` or `css module`** in its identifier's closing parentheses, the app's or a package's, whatever its path. A CSS Module's `css module` part exports only its class names. The check follows nothing it loads, such as another stylesheet or a font, since none of them runs.
  - **The list holds:**
    - each Next.js route file in `app/`, outside a private folder whose name starts with `_`: `page`, `layout`, `template`, `loading`, `error`, `global-error`, `not-found`, `global-not-found`, `forbidden`, `unauthorized` and `default`;
    - `app/RoomApp.root.tsx`;
    - `instrumentation-client.ts` or `.js`, at the root or in `src/`;
    - the modules its `ALLOWED` list names: the polyfill loader in `src/polyfills/`.
- **A listed module's own code doesn't read `Temporal`,** except a RoomApp loader's own statements after its await. The check reads each listed module the browser loads before the polyfill from its source, since the graph shows imports, not a global.
  - **It refuses** the name `Temporal`, as in `Temporal.Now`, and a property named `Temporal`, as in `globalThis.Temporal` or `const { Temporal: T } = globalThis`. A string key counts too, as in `globalThis['Temporal']`, under any parentheses, casts or `!`.
  - **It passes** a type, a comment, another string, a key in an object or class, `typeof Temporal`, and `'Temporal' in globalThis`.
  - **An import of temporal-polyfill or zod-temporal** fails as any package does, under the first rule.
- **An `import()` follows the same rules as a static import,** except in two places, whose modules run after the polyfill:
  - each `next/dynamic` loader in `app/RoomApp.root.tsx`;
  - each module in `ALLOWED`, importing its own polyfill package. It may `import()` nothing else.
- **Each `next/dynamic` loader in `app/RoomApp.root.tsx` is a function written in place.** The check reads this from the source, since the graph can't show the order. The loader:
  - awaits `loadTemporalPolyfill()` in a statement of its own, with no arguments;
  - awaits the function it imports from `src/polyfills/temporal.ts`, a name the module binds nowhere else;
  - makes each `import()` in a later statement of its own body, outside any function it declares there, which could run before the await.
- **Every `import()` in `app/RoomApp.root.tsx` is in a loader.** One outside the loaders fails, even where the graph refuses it too.
- **The graph's `next/dynamic` entries from `app/RoomApp.root.tsx` number as many as its loaders,** so the check has read the source of every loader the graph follows.
- **The export is in the form the check reads,** at `schema_version` 1, with every field it uses, and each route's entries read in full.

It passes with `The browser loads <n> modules before the Temporal polyfill, and the rules allow each.`, then the number of loaders.

## When it fails

Each error names the module, and the import, the route or the loader's line, and says what to do. To fix one:

- **Move the import** into the chunk a `RoomApp` loader imports. Most app code belongs there.
- **Keep it on the server:** import it from a route file without `'use client'`, and pass what the client component needs as props.
- **Import it lazily** through a `RoomApp` loader that awaits the polyfill, rather than a loader of the route file's own.
- **Await the polyfill first,** in a loader that skips it: make `await loadTemporalPolyfill();` its own statement, before the loader's `import()`.
- **Await the polyfill's own function,** the one `src/polyfills/temporal.ts` exports, rather than one of the module's own.
- **Make the `import()` in the loader's own statements,** after the await, rather than in a function the loader declares or in RoomApp outside a loader.
- **Move a use of `Temporal`** out of a listed module, into the chunk a `RoomApp` loader imports, or into the loader after its await.
- **Give each loader a chunk of its own,** and render `RoomApp` from a route, when the loaders don't match the graph's entries.

Add a module to `ALLOWED`, in [`rules.ts`](rules.ts), only when it can't reach `Temporal`. Say why in a comment beside it.

When it says the export isn't in the form it reads, Next has changed `next analyze export`. Read [Next's bundling guide](../../node_modules/next/dist/docs/01-app/02-guides/package-bundling.md), then update [`graph.ts`](graph.ts) to read the new form. Never let the check pass an export it can't read.

When `next analyze` fails, fix what Next names. The check analyzes into a fresh folder each run, so deleting `.next` won't help. If Next names only Turbopack's internals, run the check again.

When it says `next analyze` wrote nothing to its folder, make [`next.config.ts`](../../next.config.ts) set `distDir` from `THROWAWAY_DIST_DIR` again.

## Running it by hand

```sh
npm run check:entry-imports
```

It analyzes into a folder of its own at the root, named `.next-entry-imports-` and six characters, and saves a snapshot there named `entry-imports`.

- **It makes the folder for the run, and removes it after.** So it never reads or writes `.next`, and a running `next dev` or `next build` is unaffected.
- **It names the folder to Next in `THROWAWAY_DIST_DIR`.** [`next.config.ts`](../../next.config.ts) builds into that folder, keeping no Turbopack cache.
- **A run stopped by Ctrl-C or SIGTERM removes its folder,** then exits with 130 or 143.
- **A run killed with SIGKILL leaves its folder behind.** Delete it; git ignores it.

To check an export saved earlier instead, pass its file:

```sh
node scripts/check-entry-imports/check-entry-imports.ts graph.jsonl
```

A module under a root other than `[project]` or `[externals]` fails the check. When the export has a root that holds only packages, such as a Turbopack additional root, name it with `--package-root`, without its brackets. The real test runs it with `--package-root @packages`.

## How it's built

[`check-entry-imports.ts`](check-entry-imports.ts) only connects [`run.ts`](run.ts) to Next's analyzer, the file system and the process. The modules beside it do the work:

| Module                       | What it does                                                                           |
| :--------------------------- | :------------------------------------------------------------------------------------- |
| [`graph.ts`](graph.ts)       | Reads the export's JSON Lines into a graph, and refuses a form it doesn't know         |
| [`rules.ts`](rules.ts)       | Lists the allowed modules, and decides what each `import()` does to the walk           |
| [`walk.ts`](walk.ts)         | Walks the graph from each route's first modules, and finds each refused module         |
| [`ast.ts`](ast.ts)           | Parses a module's source, and walks its syntax tree                                    |
| [`parse.ts`](parse.ts)       | Reads RoomApp's loaders from its source, and whether each awaits the polyfill          |
| [`uses.ts`](uses.ts)         | Finds where a listed module's own code reads `Temporal`                                |
| [`problems.ts`](problems.ts) | Words an error for each refused module, use of `Temporal`, `import()`, loader or count |
| [`run.ts`](run.ts)           | Runs the check on an export and the listed modules' source, and says what to print     |

## Tests

- **Each module's unit test,** beside it, checks that module alone. `walk.test.ts` and `run.test.ts` read in-memory exports, which [`graph.testing.ts`](graph.testing.ts) builds.
- **[`check-entry-imports.real.test.ts`](check-entry-imports.real.test.ts)** runs it on throwaway Next.js apps built from the fixtures in [`fixtures/`](fixtures/). It analyzes each app with the repository's own Next.js, so it takes about 20 seconds.
  - `base` is a small app laid out as the script expects.
  - Each other folder holds the files one scenario adds or replaces.
  - Each fixture file ends in `.txt`, which the test takes off as it copies.
  - The test links each app's `node_modules` to the repository's. The base app's `next.config.ts` lets Turbopack follow the link.
  - The base app's `next.config.ts` builds into the folder `THROWAWAY_DIST_DIR` names, as the repository's does.
  - One test corrupts Turbopack's cache in an app's `.next`, then checks that the check passes and leaves `.next` as it was.

## Changing this document

The reasons for the check, and the options not taken, are in [README.meta.md](README.meta.md). Read it only when changing or questioning the check.
