# Entry imports check: reasons

The reasons for [the entry imports check](README.md).

This list describes the check as [#202](https://github.com/DetweilerRyan/split/pull/202) left it on 2026-12-01, except where a bullet gives a later date.

- **Why it exists:** #183 delivered the `Temporal` polyfill only to browsers without `Temporal`, through `RoomApp`'s loaders ([Delivering the polyfill](https://github.com/DetweilerRyan/split/issues/183#delivering-the-polyfill)).
  - A module that runs before those loaders and reaches `Temporal`, directly or through zod-temporal, works in Chrome and breaks only on iPhones.
  - So nothing in CI's Chromium would catch it. The end-to-end run without `Temporal` missed a loader that skipped the polyfill too, since `instrumentation-client.ts` usually installed it first. An independent review of #202 found this.
- **An allow-list, not a search for `Temporal`:** a module outside the list fails whether it uses `Temporal` directly, through zod-temporal, or through a package. So the check fails closed. Each allowed module is held to the same rules, so nothing reaches past the list.
- **Route files' `import()` and RoomApp's loaders are checked too.** The first version trusted every `import()`. The review of #202 showed that a route file with its own loader, or a `RoomApp` loader without the await, passed.
- **The real test uses fixture files, with neutral names.** The owner asked on #202 ([comment](https://github.com/DetweilerRyan/split/pull/202#discussion_r4747284826)): "be sure to not import real source code from this repo into this real test. use fixture data to test it." The owner chose files on disk over inline strings ([clarification](https://github.com/DetweilerRyan/split/pull/202#issuecomment-7300278170)).
  - The `.txt` suffix keeps lint, formatting and type-checking off files that are meant to be wrong. So neither lint, the formatter nor TypeScript needs an ignore entry for them. From #297 on 2026-12-09, one was unparseable: `config-does-not-parse`'s `next.config.ts`, which made `next analyze` fail.
    - **A page that doesn't parse can't test that,** since Next analyzes it as a module with no imports and exits 0. On 2026-12-09, lint, type-checking and the build each failed such a page. Lint covered it wherever the check ran without a build: in the stop hook, and before the check in CI.
  - The folder beside the test and the suffix follow oxCrap's `reformat-fixtures/`, and real testing's "keep it in a fixture file beside the test".
- **A folder of its own,** holding the script, its tests, this document and the fixtures, as `scripts/oxcrap/` does. The owner asked for it on #202, in a Claude Code session on 2026-12-01 ([recorded](https://github.com/DetweilerRyan/split/pull/202#issuecomment-7300625595)): "we don't want to confuse the check-entry-imports-fixtures folder with a script itself".
- **A readme sidecar,** as the owner asked on #202 ([comment](https://github.com/DetweilerRyan/split/pull/202#discussion_r4747268780)): "add a readme sidecar (check-entry-imports.md)". The script's long header comment moved into it.
  - **Named `README.md`,** with this sidecar `README.meta.md`, once the check had a folder of its own, as the owner asked on #202 ([comment](https://github.com/DetweilerRyan/split/pull/202#discussion_r4749236714)): "this file can now become README.md", and "and this file can become README.meta.md" ([comment](https://github.com/DetweilerRyan/split/pull/202#discussion_r4749238139)).
- **Split into modules,** as the owner asked on #202 ([comment](https://github.com/DetweilerRyan/split/pull/202#discussion_r4749250123)): "go ahead and split this file so that it's parts can be more easily unit tested."
  - The split follows oxCrap's: an entry file that only touches the file system and the process, and modules that take what they read as arguments.
  - On 2026-12-09, after [#297](https://github.com/DetweilerRyan/split/pull/297) for #287, the entry also ran Next's analyzer, and the modules took the export's text. So `walk.test.ts` and `run.test.ts` read in-memory exports. `modules.ts` and `resolve.ts`, which gathered and resolved each module's imports from source, went: the graph does both.
- **Every `import()` in a checked module is checked,** not only a route file's. An independent review of #202 found three ways past the first rule, each confirmed by running it:
  - `RoomApp` could load app code through React's `lazy`, or a top-level `import()`, outside any `next/dynamic` loader. `instrumentation-client.ts` could `import()` app code too.
  - `next/dynamic` imported as `{ default as … }` wasn't seen as a loader.
  - A route file could `import()` any module in `src/polyfills/`, though only those in `ALLOWED` are checked.
- **A polyfill loader may `import()` only its own package,** so the list of what may run before the polyfill stays closed.

## The module graph, since #287

This section describes the check as [#297](https://github.com/DetweilerRyan/split/pull/297) left it on 2026-12-09.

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
  - an edge to a module the export has no line for;
  - a kind of edge other than `sync`, `async` and `traced`, which a new kind of import would add.
  - A page route's server entry must list `client_references`, even when it renders none. Otherwise a renamed field would hide every client component.
- **A root other than `[project]` fails unless the caller names it,** as the owner decided on #297 ([decisions](https://github.com/DetweilerRyan/split/pull/297#issuecomment-7558854857)): "Only roots the real test names are read as packages. Any other root fails the check, with a message saying to list it."
  - **`[externals]` is read as packages without being named.** The repository's own export has it, for the packages and Node built-ins the server requires at run time: 38 modules, measured on 2026-12-09. It never holds app code.
  - **Why:** reading every other root as packages would pass app code under a root Next adds later, such as a monorepo's.
- **Its own npm script and CI step, out of `npm run lint`,** since it needs a Turbopack compile, as the decision says.
  - **After the production build in CI,** measured on 2026-12-09 in a sandbox: a separate `next analyze --output` took about 4 s from a clean `.next`, and about 2.5 s after `next build`, which leaves Turbopack's cache warm. `next build --analyze`, which writes the same analysis during the build, added 3–4 s to it, so it saved nothing.
  - **Not cached between runs,** since the graph must be this commit's.
  - **The analysis doesn't touch the build's output,** so the end-to-end tests after it still run the production build.
- **The real test builds throwaway apps in the system's temporary folder,** with `node_modules` linked to the repository's.
  - **Turbopack refuses a link out of its root,** so the base fixture's `next.config.ts` names the link's target in `experimental.turbopackAdditionalRoots`. The graph then names packages under that root, such as `[@packages]/zod/…`. The real test runs the check with `--package-root @packages`, so `graph.ts` reads them as packages.
  - **Not inside the repository,** where Turbopack finds the repository's lockfile, makes the repository its root, and applies its PostCSS config to the fixture.
  - **Concurrent,** so its 20 tests take about 9 s, measured on 2026-12-09 in a sandbox.
  - **Next's telemetry is off** in each run, so the test stays offline.
- **An independent review of #297** ran the graph check against bypasses. It found the walk sound, and these, each confirmed by running it:
  - **Fixed in #297:**
    - a file named like a route file in a private `_` folder was listed, though Next doesn't route it;
    - a loader that imports nothing counted towards the loaders, so it could hide another `next/dynamic` entry from the count;
    - a route whose entries Next marks `unknown` in `coverage` was read as complete.
  - **Older than #297,** since the source check had them too, and closed by #298, below.
  - **Open false failures, which the app doesn't hit:** a package's stylesheet, an asset a stylesheet's `url()` loads, a server action a client component imports, and a `pages/` folder.
    - **The first two were closed on [#434](https://github.com/DetweilerRyan/split/issues/434), on 2026-12-16,** when the app began loading its fonts from the Fontsource packages' stylesheets. The check failed with `Route / renders @fontsource/plus-jakarta-sans as a client component`. Turbopack's export listed each package stylesheet as a client reference of the route, and each font file as that stylesheet's import, marked `(static in css)`.
    - **The fix:** the graph marks each module a stylesheet when Turbopack marks it `css`, and the walk allows it and follows none of its imports. Until then `isAllowed` had allowed an app module ending in `.css`; that test moved to the graph, so one place decides. A walk test of a package stylesheet with a font, and the app's stylesheet with an image, failed with either half of the fix taken out.
    - **From Turbopack's marker, not the path,** as #434's review asked on 2026-12-16, so the check follows what Turbopack made of a file. On 2026-12-16, the app's export marked each stylesheet `(css)` or `(css, css client reference)`, and each font a stylesheet loads `(static in css, tag client)`. A graph test of a `.css` path Turbopack marks `ecmascript` failed against the path-based version.
    - **`css module` counts too,** from #434's second review on 2026-12-16. Turbopack marks a `.module.css` file's script part `(css module)`, which exports only its class names and imports only the `(css)` part. With `css` alone, a throwaway client page importing a CSS Module failed the check, where the path-based version had passed it. The app had no CSS Module then.

## A listed module's own code, since #298

[#298](https://github.com/DetweilerRyan/split/issues/298) closed the three gaps the review of #297 found open. The owner chose on 2026-12-09, in a Claude Code session, to file them as one follow-up rather than widen #297. From [#302](https://github.com/DetweilerRyan/split/pull/302) on 2026-12-09, each had a fixture scenario in the real test, beside the five bypasses above:

- **A listed module's own code read `Temporal`:** `listed-module-uses-temporal`, a `'use client'` page and RoomApp outside its loader.
- **A loader awaited a function of its own named `loadTemporalPolyfill`:** `loader-awaits-local-function`.
- **A loader made its `import()` in a function it declared after the await,** and called before it: `loader-imports-before-await`.

The decisions behind each fix, as [#302](https://github.com/DetweilerRyan/split/pull/302) left the check on 2026-12-09:

- **`Temporal` is found in the source, not the graph.** The graph records each module's imports, and reading the global `Temporal` needs none, so no graph can show it.
  - **Only the listed modules the walk reaches are read.** A server route file runs on the server, where `Temporal` is native, so its own code may use it.
  - **Imports of temporal-polyfill and zod-temporal are left to the graph,** which refuses every package outside the list. It sees only imports that run, so a type-only import passes, as the fixture shows.
  - **What counts as a use leans to failing:** any name `Temporal` outside a type, and a property named `Temporal` on any object, as in `globalThis.Temporal`, or destructured from one. A string counts only as a property's name, as in `globalThis['Temporal']`, or as a key a pattern destructures, under any parentheses, casts or `!`, so `'Temporal' in globalThis` and messages pass. `typeof Temporal` passes too, since it reads nothing that isn't there.
  - **A string anywhere but a member's or pattern's key isn't seen,** as the owner decided on #302 ([decision](https://github.com/DetweilerRyan/split/pull/302#issuecomment-7560833422)): "document the blind spot; don't refuse those forms." So these pass, though none builds the name at run time:
    - `Reflect.get(globalThis, 'Temporal')`;
    - `Object.getOwnPropertyDescriptor(globalThis, 'Temporal')`;
    - `const k = 'Temporal'; globalThis[k]`.

    Each is a deliberate dodge, and the check guards against accidental use. Refusing the string everywhere would refuse `'Temporal' in globalThis` and messages too. Lint's `no-eval` and `no-new-func` already refuse `eval` and `new Function`, which could build any code.
- **The awaited call must resolve to the polyfill's import.** The source check matched the name, so a function of the module's own passed.
  - **Any other binding of the name, in any scope, fails each loader.** Telling scopes apart would need a scope analysis the check doesn't have, and RoomApp has no reason to bind the name twice.
  - **The call passes nothing,** since `loadTemporalPolyfill` takes the global object to test, and a stand-in would skip the install.
  - **The import's path resolves through `@/`, as `tsconfig.json`'s `paths` maps it, or relative to RoomApp.** If the alias moves, the graph refuses the module the import then names, which the list doesn't hold.
- **Each `import()` must be in a loader's own statements after its await.** The source check compared positions, so a function declared after the await, and hoisted, could import before it.
  - **A function declared at the top of the loader's body after the await doesn't count as after it,** since hoisting lets it run first. One declared in a block, or a function expression, runs only once the block or statement does.
  - **An `import()` outside every loader fails in the source too,** though the graph refuses it as an `import()` that isn't a `next/dynamic` entry. So the rule doesn't rest on how Next marks entries. `lazy-imports-past-loaders` now gets both errors for each.
- **A RoomApp loader's own statements after its await may read `Temporal`,** since the polyfill is installed by then.

## A build folder of its own, since #315

[#315](https://github.com/DetweilerRyan/split/issues/315): on `main` at 4fdfec2 on 2026-12-09, after several merges and builds in one checkout, `next analyze` failed three times in a row with Turbopack's `AnalyzedRoute::file_content was canceled` (`GenericFailure`). It passed once `.next` was moved aside. CI, which starts clean, passed.

The descriptions of the check below are as [#318](https://github.com/DetweilerRyan/split/pull/318) left it on 2026-12-09, except where a bullet gives a later date.

- **The cause:** `next analyze` reads and writes the Turbopack cache `next build` keeps in `.next/cache/turbopack`.
  - Next 16.4.5's `build/turbopack-analyze` turns the cache on from `experimental.turbopackFileSystemCacheForBuild`.
  - That option is on by default since 16.3 ([Next's docs](../../node_modules/next/dist/docs/01-app/03-api-reference/05-config/01-next-config-js/turbopackFileSystemCache.md), line 44).
  - The analysis also took `.next/lock` and wrote `.next/diagnostics/analyze`.
- **The exact error wasn't reproduced** in a sandbox on 2026-12-09. Each of these passed:
  - a build at db8bf09, then the check at 4fdfec2;
  - a `.next` copied from a checkout last built on 2026-12-01;
  - an analysis killed after 1 to 4 s, then run again;
  - an analysis beside `next build`, which `.next/lock` holds back until the build ends.
- **A cache corrupted on purpose crashes `next analyze`,** with a Turbopack panic and `GenericFailure`, the same kind of failure. The real test uses that, below.
- **How it's fixed:** each run analyzes into a folder of its own, `.next-entry-imports-` and six characters, made with `mkdtemp` at the app's root and removed after the run.
  - **Next has no option to name the folder for `next analyze`.** Only `next analyze export` has `--dist-dir` ([CLI reference](../../node_modules/next/dist/docs/01-app/03-api-reference/06-cli/next.md), line 287). So the check names it in `THROWAWAY_DIST_DIR`, and `next.config.ts` sets `distDir` from it.
  - **`src/env.ts`'s `throwawayDistDir` reads the variable,** since [types and schemas](../../docs/engineering/types-and-schemas.md#the-environment) has every variable parsed there. It takes only a folder at the root whose name starts with `.next-entry-imports-`, the prefix the check makes and git ignores.
    - **Why only that prefix:** Next empties the folder it builds into ([`distDir`'s docs](../../node_modules/next/dist/docs/01-app/03-api-reference/05-config/01-next-config-js/distDir.md): it "will sometimes delete its contents"). Review round 1 of #318 deleted a file with `THROWAWAY_DIST_DIR=victim npx next build`, when any root folder's name was accepted, so `src`, `app` or `node_modules` could have been emptied.
    - **The owner's decision** on #318 ([comment](https://github.com/DetweilerRyan/split/pull/318#issuecomment-7568251890)): "accept only the ignored prefix."
    - **Stryker couldn't mutate the pattern then.** `stryker.config.json` set `ignoreStatic`, and the regex is built when `src/env.ts` loads, so its mutants were "Ignored (static)". Review round 2 of #318 found that nothing tested the `^` anchor or the escaped dot. So the pattern's mutants were checked by hand on 2026-12-09, each against the properties and the examples:

      | Mutant                            | Properties | Examples |
      | :-------------------------------- | :--------- | :------- |
      | `^` dropped                       | fail       | fail     |
      | `+` made `*`                      | pass       | fail     |
      | the prefix's dot unescaped        | fail       | fail     |
      | any root folder's name, as before | fail       | fail     |
      | a dot allowed after the prefix    | fail       | fail     |
      | `/` allowed after the prefix      | fail       | fail     |

    - **#320 made the hand check unnecessary.** On 2026-12-10 it turned `ignoreStatic` off, so `npm run test:mutation:property-only -- src/env.ts` mutated the pattern, as [mutation testing practices' sidecar](../../docs/engineering/testing/mutation-testing-practices.meta.md#testing-static-mutants-320) records.
  - **A run stopped by SIGINT or SIGTERM removes its folder.** Node dies at once on either signal unless something listens, which skipped the removal (review round 1 of #318).
    - **The check listens for both,** and exits with 130 or 143 after removing the folder. Node can't run a listener while `spawnSync` blocks, so it reads the signal after one more turn of the event loop. Without that turn, the process ended with status 0.
    - **A Ctrl-C reaches Next too,** whose analysis then fails. So the check prints that failure before exiting with 130.
    - **The real test sends each signal to the check alone,** once its folder exists, and expects the status and no folder. A Ctrl-C to the whole process group, tried by hand, exited with 130 and left no folder too.
    - **SIGKILL can't be caught,** so a run killed that way still leaves its folder.
  - **The run keeps no Turbopack cache,** since no later run reads it. Next's docs advise that "to skip writing a cache that will not be read" (line 55). It saved about 0.3 s and 45 MB a run.
  - **A folder for each run, not one fixed folder,** so two runs at once don't delete each other's. Two checks run together in one checkout both passed.
- **Options not taken:**
  - **Clear `.next/cache/turbopack` before each run.** It touches the app's `.next`, slows the next `next build`, and races a build running beside it.
  - **Turn the cache off and keep `.next`.** The analysis would still take `.next`'s lock and write there.
  - **Keep the check's own folder, and its cache, between runs.** It would start warm, but its cache could go stale the same way after a branch switch.
- **Its cost, measured on 2026-12-09 in a sandbox with 16 cores:**
  - **The check takes 3.6 to 4.2 s,** against 0.8 to 0.9 s after `next build`, and 4.6 s from a clean `.next`, before.
  - **So running after the production build no longer warmed it.** CI still ran it there, which cost nothing.
  - **In CI, the step took 8 s,** against 9 s on `main` ([run 48405455040](https://github.com/DetweilerRyan/split/actions/runs/48405455040), against [run 48399706029](https://github.com/DetweilerRyan/split/actions/runs/48399706029)). `Tooling tests`' step took 82 s, against 75 s.
- **The error for a failed analysis says no earlier build's cache caused it,** so an agent doesn't delete `.next` hoping to fix it. Turbopack can still crash on its own, so it says to run the check again then.
- **The check fails when Next writes nothing to its folder,** as when `next.config.ts` ignores `THROWAWAY_DIST_DIR`. The analysis would then use `.next` again, and the export would find no snapshot. `config-ignores-throwaway-dist-dir` covers it.
- **The real test corrupts the cache** in an app's `.next` after a first analysis, by overwriting each `.sst` file past its first 4 KiB.
  - **It proves the corrupt cache crashes Next's own analysis,** by running it after the check. Next crashes on its first read only, then marks the cache invalid (`__turbo_tasks_invalidated_db`) and drops it. So a run before the check would leave it nothing stale to meet.
  - **It failed with the check from 4fdfec2,** which crashed with the panic, and passes with this one.
  - **It runs three analyses in a row,** so the real test takes 11 to 22 s, against 9 s, measured on 2026-12-09 in a sandbox.

## One polyfill loader, since #393

- **`ALLOWED` lost `src/polyfills/dialogClosedBy.ts` on 2026-12-13,** with its entry in the polyfill packages. [#393](https://github.com/DetweilerRyan/split/pull/393) removed `dialog-closedby-polyfill`, as the owner chose ([decision](https://github.com/DetweilerRyan/split/pull/393#issuecomment-7677287340)), once no dialog set `closedby`. The check stayed, since it guards Temporal. The rules test that a loader refuses another package now names `lucide-react`.
