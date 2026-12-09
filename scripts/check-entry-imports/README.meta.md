# Entry imports check: reasons

The reasons for [the entry imports check](README.md).

- **Why it exists:** #183 delivers the `Temporal` polyfill only to browsers without `Temporal`, through `RoomApp`'s loaders ([Delivering the polyfill](https://github.com/DetweilerRyan/split/issues/183#delivering-the-polyfill)).
  - A module that runs before those loaders and reaches `Temporal`, directly or through zod-temporal, works in Chrome and breaks only on iPhones.
  - So nothing in CI's Chromium would catch it. The end-to-end run without `Temporal` misses a loader that skips the polyfill too, since `instrumentation-client.ts` usually installs it first. An independent review of #202 found this.
- **An allow-list, not a search for `Temporal`:** a module outside the list fails whether it uses `Temporal` directly, through zod-temporal, or through a package. So the check fails closed. Each allowed module is held to the same rules, so nothing reaches past the list.
- **Route files' `import()` and RoomApp's loaders are checked too.** The first version trusted every `import()`. The review of #202 showed that a route file with its own loader, or a `RoomApp` loader without the await, passed.
- **The real test uses fixture files, with neutral names.** The owner asked on #202 ([comment](https://github.com/DetweilerRyan/split/pull/202#discussion_r4747284826)): "be sure to not import real source code from this repo into this real test. use fixture data to test it." The owner chose files on disk over inline strings ([clarification](https://github.com/DetweilerRyan/split/pull/202#issuecomment-7300278170)).
  - The `.txt` suffix keeps lint, formatting and type-checking off files that are meant to be wrong, one of them unparseable. So neither lint, the formatter nor TypeScript needs an ignore entry for them.
  - The folder beside the test and the suffix follow oxCrap's `reformat-fixtures/`, and real testing's "keep it in a fixture file beside the test".
- **A folder of its own,** holding the script, its tests, this document and the fixtures, as `scripts/oxcrap/` does. The owner asked for it on #202, in a Claude Code session on 2026-12-01 ([recorded](https://github.com/DetweilerRyan/split/pull/202#issuecomment-7300625595)): "we don't want to confuse the check-entry-imports-fixtures folder with a script itself".
- **A readme sidecar,** as the owner asked on #202 ([comment](https://github.com/DetweilerRyan/split/pull/202#discussion_r4747268780)): "add a readme sidecar (check-entry-imports.md)". The script's long header comment moved into it.
  - **Named `README.md`,** with this sidecar `README.meta.md`, once the check had a folder of its own, as the owner asked on #202 ([comment](https://github.com/DetweilerRyan/split/pull/202#discussion_r4749236714)): "this file can now become README.md", and "and this file can become README.meta.md" ([comment](https://github.com/DetweilerRyan/split/pull/202#discussion_r4749238139)).
- **Split into modules,** as the owner asked on #202 ([comment](https://github.com/DetweilerRyan/split/pull/202#discussion_r4749250123)): "go ahead and split this file so that it's parts can be more easily unit tested."
  - The split follows oxCrap's: an entry file that only touches the file system and the process, and modules that take what they read as arguments.
  - Since #287, the entry also runs Next's analyzer, and the modules take the export's text, so `walk.test.ts` and `run.test.ts` read in-memory exports. `modules.ts` and `resolve.ts`, which gathered and resolved each module's imports from source, went: the graph does both.
- **Every `import()` in a checked module is checked,** not only a route file's. An independent review of #202 found three ways past the first rule, each confirmed by running it:
  - `RoomApp` could load app code through React's `lazy`, or a top-level `import()`, outside any `next/dynamic` loader. `instrumentation-client.ts` could `import()` app code too.
  - `next/dynamic` imported as `{ default as … }` wasn't seen as a loader.
  - A route file could `import()` any module in `src/polyfills/`, though only those in `ALLOWED` are checked.
- **A polyfill loader may `import()` only its own package,** so the list of what may run before the polyfill stays closed.

## The module graph, since #287

- **It reads Next's own module graph after a build,** the owner's choice of option 4 on #287 ([decision](https://github.com/DetweilerRyan/split/issues/287#issuecomment-7557225918)), made in a Claude Code session on 2026-12-09 after a research spike.
  - **Why:** the source check treated every route file as browser code. So `/`, a static server component, couldn't import `src/env.ts`, which imports zod, though none of it reaches the browser. #283 worked around that with `next.config.ts`'s `env`, which needed an exception to [types-and-schemas.md](../../docs/engineering/types-and-schemas.md)'s rule that only `src/env.ts` reads the environment.
  - **How:** Next 16.4's `next analyze --output` and `next analyze export` write the graph Next ships, as JSON Lines, with each module's layer and its sync and async edges ([Next's bundling guide](../../node_modules/next/dist/docs/01-app/02-guides/package-bundling.md), lines 73–121, and [its CLI reference](../../node_modules/next/dist/docs/01-app/03-api-reference/06-cli/next.md), lines 277–287).
  - **What the spike showed,** as the decision records: `/` importing `src/env.ts` left its client graph unchanged; a `'use client'` component importing it showed up, with zod; a misplaced directive was treated as Next ships it; the analysis took 4–6 s.
- **Options not taken,** each on #287:
  - **Tell server route files from client ones in the source.** It would mean reimplementing Next's directive rules, which the check had already been bypassed around three times.
  - **Trace `Temporal` reachability** instead of an allow-list. It no longer fails closed for a package that reaches `Temporal` some other way.
  - **Load the polyfill before any app code,** in `instrumentation-client.ts`. Chromium users would download it too, which #183 chose to avoid.
- **What it keeps,** as the decision lists: an allow-list that fails closed, packages included; `async` edges to app code only from RoomApp's `next/dynamic` entries; the source check of each loader's await, since a graph can't see statement order; and a count of the graph's `next/dynamic` entries against the loaders the source check read.
- **The five bypasses above stay closed,** each with a fixture scenario in the real test:
  - a route file with its own loader: `route-with-own-loader`, now a `'use client'` page, since a server page's loader ships nothing;
  - a loader without the await: `loader-without-await`;
  - React's `lazy`, a top-level `import()`, and the client instrumentation's `import()`: `lazy-imports-past-loaders`;
  - `next/dynamic` as `{ default as … }`: `dynamic-imported-by-another-name`. Next doesn't mark that loader's `import()` as a `next/dynamic` entry, so the walk refuses it too, and the count differs;
  - an `import()` of a module in `src/polyfills/` outside the list: `lazy-import-of-unlisted-polyfill`, now from a `'use client'` page.
- **`@swc/helpers` is allowed,** since Next's own client code imports its interop helpers. The real graph reached no other package before the polyfill, beyond Next's.
- **An `import()` is walked like a static import,** outside the two exceptions. The source check refused any `import()` but of RoomApp or a polyfill loader, because it couldn't follow one. The graph can, so an `import()` of a listed module is checked as that module.
- **The export's form is checked strictly,** since `next analyze export` is new in 16.4, at `schema_version: 1`, and the decision names a format change as the main risk. A silent pass on a format change is the worst outcome, so the check refuses:
  - another `schema_version`;
  - a missing field it reads;
  - fewer route lines than the meta line counts, as from an export cut short;
  - an edge to a module the export has no line for.
  - A page route's server entry must list `client_references`, even when it renders none. Otherwise a renamed field would hide every client component.
- **Its own npm script and CI step, out of `npm run lint`,** since it needs a Turbopack compile, as the decision says.
  - **After the production build in CI,** measured on 2026-12-09 in a sandbox: a separate `next analyze --output` took about 4 s from a clean `.next`, and about 2.5 s after `next build`, which leaves Turbopack's cache warm. `next build --analyze`, which writes the same analysis during the build, added 3–4 s to it, so it saved nothing.
  - **Not cached between runs,** since the graph must be this commit's.
  - **The analysis doesn't touch the build's output,** so the end-to-end tests after it still run the production build.
- **The real test builds throwaway apps in the system's temporary folder,** with `node_modules` linked to the repository's.
  - **Turbopack refuses a link out of its root,** so the base fixture's `next.config.ts` names the link's target in `experimental.turbopackAdditionalRoots`. The graph then names packages under that root, such as `[@packages]/zod/…`, which `graph.ts` reads as packages.
  - **Not inside the repository,** where Turbopack finds the repository's lockfile, makes the repository its root, and applies its PostCSS config to the fixture.
  - **Concurrent,** so its 15 tests take about 10 s, not 30.
  - **Next's telemetry is off** in each run, so the test stays offline.
- **An independent review of #297** ran the graph check against bypasses. It found the walk sound, and these, each confirmed by running it:
  - **Fixed in #297:**
    - a file named like a route file in a private `_` folder was listed, though Next doesn't route it;
    - a loader that imports nothing counted towards the loaders, so it could hide another `next/dynamic` entry from the count;
    - a route whose entries Next marks `unknown` in `coverage` was read as complete.
  - **Open, and older than #297,** since the source check had them too:
    - a listed module's own code may use `Temporal`, since the check refuses what a listed module imports, not what it runs;
    - a loader counts as guarded when a function of its own, not the polyfill's, is named `loadTemporalPolyfill`;
    - a loader can start its `import()` before the await, through a function declared later in its body, since the source check compares positions.
  - **Open false failures, which the app doesn't hit:** a package's stylesheet, an asset a stylesheet's `url()` loads, a server action a client component imports, and a `pages/` folder.
