# Code layout: reasons and decisions

Why [code layout](code-layout.md) puts code where it does, where its layers came from, and what was rejected. Read this only when changing or questioning a rule there.

## Decisions

### `src/utils/` holds no business or domain logic

- **The owner, on where #73's website-link parser should live,** in the session on 2026-11-24, [recorded on #73](https://github.com/DetweilerRyan/split/pull/73#issuecomment-7121733496): "i'd rather that src/utils remain free of business logic and or domain logic. what are some other options for where websiteLink can live?"
- **The folder name was the owner's:** "what about src/domain/receipt/restarantLinks.ts?" The options offered had been a `src/receipt/` folder, beside the component that used it, `src/store/`, or a `src/domain/` or `src/lib/` folder.
- **The lint rule was asked for then:** "yes, and include the lint rule in the issue", which became [#94](https://github.com/DetweilerRyan/split/issues/94).
- **Reason:** a helper folder that holds business rules hides them from whoever looks for the rules, and lets UI and infrastructure code grow into them.

### `src/domain/` may import `src/utils/` and plain libraries

- **The owner, in the session on 2026-11-24,** [recorded on #94](https://github.com/DetweilerRyan/split/issues/94#issuecomment-7121899237): "domain may also import from utils".
- **Plain libraries such as `zod` stay allowed,** because on 2026-11-24 the receipt seed's schema and room ids were zod schemas. What's kept out is UI, the sync providers and browser storage, which #94's layers table names. #94 kept Yjs out too, until #401 let it in, as the next decision says.
- **Which packages each layer keeps out, and why,** is in [dependency direction's sidecar](dependency-direction.meta.md#which-packages-each-override-keeps-out), with the package bans.

### `src/domain/room/` may import `yjs`, but no provider

- **The owner, in a Claude Code session on 2026-12-14,** [recorded on #401](https://github.com/DetweilerRyan/split/issues/401): "i'd prefer that the state and all of its mutation logic be in domain". Chosen: **"A: allow core yjs in domain"**.
- **Why:** the room document's shape keeps its business rules, such as a removed person's claims never coming back, so the shape is a business rule. Before #401, the layout was spread across `src/sync/receiptStore.ts`, `src/domain/receipt/roomSnapshot.ts` and `src/sync/storedParticipants.ts`, and several rules broke after a merge.
- **What stays out:** every provider, `y-*` and `@liveblocks/*`, so the domain still holds no connection, persistence or network.
- **Only `src/domain/room/`,** the session's call on 2026-12-14, after an independent review of [#403](https://github.com/DetweilerRyan/split/pull/403) found the allowance covered all of `src/domain/` while only the room document's layout needs it. The rest of the domain keeps #94's ban.
- **Not taken:** immer-yjs, a binding that maps a plain object onto the document, which the owner considered and didn't choose; and leaving the layout in `src/sync/` with its rules spread across it.

### `src/store/` was split, not moved, and renamed `src/sync/`

- **The owner asked:** "maybe store/ needs to be moved into domain??" ([recorded on #94](https://github.com/DetweilerRyan/split/issues/94#issuecomment-7121899237)). On 2026-11-24, the store mixed the receipt's rules with React, Yjs, the providers and browser storage, so its domain parts moved to `src/domain/` and the rest stayed as the sync and persistence layer.
- **"Rename to src/sync/"** was the owner's answer for what remained ([decisions](https://github.com/DetweilerRyan/split/issues/94#issuecomment-7122174375)).
- **`src/sync/` may not import `src/services/`.** [#94's layers table](https://github.com/DetweilerRyan/split/issues/94) names what sync may import as `src/domain/`, `src/utils/` and its packages. Sync used no service on 2026-11-24, when the rule was added, so the rule leaves services out.

### Money formatting is domain logic

- **"Domain, with the money rules":** the whole money module, formatting and currency labels included, moved to a money subject in `src/domain/` on 2026-11-24 ([decisions](https://github.com/DetweilerRyan/split/issues/94#issuecomment-7122174375)).
- **Not taken:** splitting formatting and labels out as display code beside the components.

### `src/services/` for code at the edge

- **"New src/services/"** was the owner's answer ([decisions](https://github.com/DetweilerRyan/split/issues/94#issuecomment-7122174375)), for the exchange-rate module, which on 2026-11-24 fetched and cached rates from a service and is neither a business rule nor a helper. The option the owner chose was described there as: the exchange-rate module moves to `src/services/`, which may import `domain/` and `utils/`, but nothing UI or sync.
- **Not taken:** putting it in `src/store/`, or leaving it in `src/utils/`.

### Hooks per concern

The hook rule moved to [React](react.md#hooks) on [#286](https://github.com/DetweilerRyan/split/issues/286), and its reasons to [that document's sidecar](react.meta.md#hooks-per-concern). Where the hooks live is [the next decision](#code-one-route-or-module-uses-lives-beside-it).

### A component or hook apart from what unit tests load

Vitest's `node` environment transforms code as SSR, where `@vitejs/plugin-react` 5.2.0 drops the React Compiler. A file both projects load then has two transforms, and the merged coverage report can't line them up. The compiler compiles components as well as hooks, so the rule names both, and "loads", since coverage counts a module imported indirectly too, as a review on #213 found.

- **The case,** on 2026-12-01: `useReceiptStore.ts` held the `ReceiptStore` class, tested in `unit`, and its hook, run by `browser` tests. In Node, the uncompiled copy of the hook counted as uncovered, and `npm run oxcrap` failed on CRAP 30.1.
- **Chosen by the owner on #213** ([recorded](https://github.com/DetweilerRyan/split/pull/213#issuecomment-7319835140)): "keep plain Node and move ReceiptStore into its own module".
- **Not taken:** a custom environment with Node's globals and Vite's `client` transform. It fixed the coverage in a trial, but loaded packages' browser builds in Node.

### Code one route or module uses lives beside it

- **The owner, on [#108](https://github.com/DetweilerRyan/split/pull/108#issuecomment-7138995165),** 2026-11-24: "the new hooks are pretty bespoke to RoomView so i don't like putting them in such a generalized locaion as src/hooks. the folder implies reuse yet these new hooks are not likely to be reused. i'd rather defined them colocated with RoomView until and unless they become more widely used. let's avoid hasty abstractions by isolating and encapsolating early/immature decomposed logic/behaviour locally."
- **In `app/`, beside the route:** "i'd even consider moving RoomView into app/. i'd like to minimize the number of top level code in src/", and then "fully colocated", choosing a private folder inside the route's dynamic-segment folder over one in its parent, which would have avoided brackets in the path.
  - **Why it fits Next.js:** in the App Router only files with special names, such as `page` or `layout`, become routes, and a folder whose name starts with `_` is private, kept out of routing.
  - **One folder per module,** not loose files beside `page.tsx`, so the route's own files stay apart from the module's parts, and no file name can make one a route.
  - **The brackets' cost:** a dynamic segment's folder name, such as `[id]`, is a glob character class, so a tool given the literal path as a glob needs it escaped. On 2026-12-09, the `**` patterns the configs used were unaffected. Checked in the code on 2026-12-11:
    - `npm run test:mutation:property-only` escaped the brackets, since [#310](https://github.com/DetweilerRyan/split/issues/310).
    - oxCrap's feature contract checked that it finds a file under such a folder: the scenario "A folder named like a glob character class is searched like any other" in `scripts/oxcrap/features/scoring.feature`.
    - Until [#204](https://github.com/DetweilerRyan/split/issues/204), on 2026-12-01, `scripts/oxcrap/functions.real.test.ts` had checked that its own file listing found one, against the app's code.
- **The split:** on 2026-11-24, #108 moved only `RoomView` and the six files it added. The rest moved on [#112](https://github.com/DetweilerRyan/split/issues/112), after #109, so the open pull requests weren't restacked twice.
- **The rest of the room UI, on #112, on 2026-11-24,** with the owner's choices ([recorded](https://github.com/DetweilerRyan/split/issues/112#issuecomment-7140124297)):
  - **"Folder per component with parts":** a private folder for each component with parts, inside the room view's, the rest flat. Chosen over a flat folder, with parts beside their component, and over a folder for every component.
  - **Shared components only the room view used moved into it too:** "move them too but use .gitkeep to keep the componsts and hooks folders around".
  - **A component two routes used went to `src/components/`.** Chosen over a private folder at `app/`'s root.
  - **Global CSS went beside the root layout,** which imports it, as Next puts global CSS.
- **Display code beside its UI** was already a rule, from #94's layers decision. This one generalises it, so it folds in.
- **The `@/` alias from `app/` into `src/`** was the session's call on #108, on 2026-11-24, without the owner's input: the relative path from `app/r/[room]/_room-view/` was four folders up, and tsconfig, Vitest and rev-dep already resolved it. The owner endorsed the alias on 2026-11-25, and it now covers imports between `src/`'s folders too, as [the next decision](#cross-folder-imports-use-the-alias) says.
- **Not enforced:** on 2026-11-24, nothing stopped code outside a private folder importing its parts. rev-dep's rules limit what a folder imports, not who imports from it, and an oxlint pattern would be string matching, which [dependency direction](dependency-direction.meta.md) turned down. Review holds it until there's a second such folder. The owner kept it so when choosing, on [#118](https://github.com/DetweilerRyan/split/issues/118), the shared-folders check, which checks only the other direction, [below](#shared-folders-are-checked).

### Cross-folder imports use the alias

- **The owner, in the session on [#134](https://github.com/DetweilerRyan/split/pull/134), 2026-11-25,** [recorded there](https://github.com/DetweilerRyan/split/pull/134#issuecomment-7153126626) and quoted on [#138](https://github.com/DetweilerRyan/split/issues/138): "i'm a fan of using the @ alias to cleanup imports from utils and others". On #134, three property tests had moved to importing `Frozen` from `@/utils/frozen` rather than `../../utils/frozen`. [The rule](code-layout.md#imports) is under "Imports".
- **Why:** an alias names where a module lives, the same from every importer, so moving the importer doesn't change the import, and a reader doesn't count `../`s.
- **Private `_` folders stay relative,** as #138 proposed: they keep a module's parts beside it, so a relative path to them is short and moves with the module.
- **[#411](https://github.com/DetweilerRyan/split/pull/411) rewrote `src/`'s imports on 2026-12-15:** 99 `../` imports, tests, stories and test helpers included. By then no file in `app/` imported `src/` by a relative path.
- **oxCrap follows an import through the alias** from #411 on, since it counts a lookup table imported from another module. [Its sidecar](../../scripts/oxcrap/oxcrap.meta.md#imports-through-a-tsconfig-alias-are-followed) says how.
- **The owner's answers to #411's open questions,** in the session on 2026-12-15, [recorded on #411](https://github.com/DetweilerRyan/split/pull/411#issuecomment-7742180940):
  - **"Allow ../ within app/":** no second alias. On 2026-12-15, `app/` had 44 `../` imports, most of them a route's private part importing its parent folder, which the colocation chosen on #108 and #112 keeps short and local. A second alias such as `@app/*` would have needed entries in `tsconfig.json`, Vitest and Storybook, and moving `@/` to the root would have rewritten every `@/` import.
  - **"scripts/ stays relative":** Node runs `scripts/` directly, without `tsconfig.json`'s `paths`. The seven imports from `e2e/`, `.storybook/` and `app/` that reach `src/` or `e2e/` by a relative path are [#419](https://github.com/DetweilerRyan/split/issues/419)'s.
  - **Lint: "Yes, follow-up issue",** [#418](https://github.com/DetweilerRyan/split/issues/418). Until it landed, review held the rule.
- **#418 made `npm run lint` refuse a `../` import in `src/`,** on 2026-12-16, with oxlint's `import/no-relative-parent-imports` in a `src/**` override.
  - **The owner chose the built-in rule,** in a Claude Code session on 2026-12-16, [recorded on #430](https://github.com/DetweilerRyan/split/pull/430#issuecomment-7757529151): "Built-in rule". It replaced a `no-restricted-imports` regex that had to be copied into each `src/` package-ban override, since a later override's options replace an earlier one's. The built-in rule takes no options, so no later override drops it, and nothing is copied.
  - **It is right here, though [dependency direction](dependency-direction.meta.md#rev-dep-checks-the-rules) used it for oxCrap, added on #64 and dropped on #66.** There, the rule was to keep imports inside a folder, and banning `../` also banned imports within it. Here, the owner's rule is that `src/` never writes `../`, so matching how an import is written is the point.
  - **Gaps the owner accepted with that choice,** checked on oxlint 1.93.0 on 2026-12-16: it passes `./x/../../b` and `@/../x`, a `..` after the first segment, which no one writes by accident. It refuses `../a`, `./../b` and `..`, in `import type`, `export … from`, `export *` and `import()` alike.
  - **`./` and a private `./_<name>/` folder stay allowed,** the session's call: the owner's rule is about `../`, and the private-folder rule above keeps them relative.
  - **It needs no setting:** the `import` plugin was already on, and the rule reads the import string, so `@/` needs no resolver.

### Imports between top-level folders

- **The owner decided on [#411](https://github.com/DetweilerRyan/split/pull/411), on 2026-12-15:** `scripts/` stays relative, and the seven imports from app-side test code get a follow-up, [#419](https://github.com/DetweilerRyan/split/issues/419).
- **[#431](https://github.com/DetweilerRyan/split/pull/431) rewrote them on 2026-12-16,** from `main` at `978b0571`. Five reached `src/`: four in `e2e/` and one in `.storybook/preview.ts`. They use `@/`. Two in `app/`'s service tests reached `e2e/liveblocksDevServer`.
- **Each tool was run to see it resolve an alias, on 2026-12-16.** A negative control pointed each import at a missing module and saw the tool fail:
  - **Playwright 1.65.0 and playwright-bdd 9.2.1 read `tsconfig.json`'s `paths`** with no setting. `bddgen` loads the steps, and through them a runtime `@/` import in the screenplay. A missing `@/` module failed with "Cannot find package '@/domain'". `playwright test --list` didn't show it, since it loads only type-only `@/` imports, which are erased.
  - **Vitest 5.0.5 needs each alias in `vitest.config.ts`'s `resolve.alias`.** A trial `@e2e` alias there resolved, and a missing module under it failed to load.
  - **Storybook 11.0.3 resolved `@/` in `.storybook/preview.ts`,** through the `vite-tsconfig-paths` that `@storybook/nextjs-vite` bundles. A missing module failed the build with "Rollup failed to resolve import".
  - **`tsc`, rev-dep and oxCrap read `tsconfig.json`'s `paths`.** `scripts/check-entry-imports/parse.ts` maps `@/` to `src/` itself.
- **`.storybook/` joined `tsconfig.json`'s `include`,** the session's call. TypeScript's `**` skips folders whose names start with a dot, so `tsc` hadn't checked `.storybook/`. Without `paths`, oxlint's type-aware rules saw `@/` imports there as error types, and `typescript/no-unsafe-call` failed.
- **A root file's `./src/` imports stayed,** the session's call: they climb no folder, and #419 counted only `../` imports. On 2026-12-16, four root files imported that way, `next.config.ts` and `playwright.config.ts` among them.
- **`app/` has no alias,** as the owner decided on #411 ("Allow ../ within app/", [above](#cross-folder-imports-use-the-alias)). On 2026-12-16, `.storybook/main.ts` and `preview.ts` imported `app/` relatively.

#### No `@e2e/` alias, and `test-environment/`

- **A first version of #431 added an `@e2e/*` alias** for the two `app/` imports of `e2e/liveblocksDevServer`. Every tool resolved it with a tsconfig and a Vitest entry.
- **The owner, in a Claude Code session on 2026-12-16,** [recorded on #431](https://github.com/DetweilerRyan/split/pull/431#issuecomment-7757060156): "yes, drop the alias and you really need to justify why anything is allowed to import from e2e at all".
- **Then, after the session researched it,** [recorded on #431](https://github.com/DetweilerRyan/split/pull/431#issuecomment-7757166402): "New root test-environment/". The design it chose:
  - **`e2e/` belongs to the end-to-end suite alone.** Only `e2e/**` and `playwright.config.ts`, the suite's composition root, may import it.
  - **Tests get the dev server's URL and secret key from their setup root as configuration,** not by importing them.
  - **The dev server's facts move to `test-environment/liveblocksDevServer.ts`:** the services the test suites run against, owned by neither suite. Only `playwright.config.ts`, `*.global-setup.ts` and `scripts/` may import it.
- **Narrowed the same day, after a review of `3d9c7f12`:** `scripts/` left `test-environment/`'s importers, only tests may import a global setup, and `test-environment/`'s own files may import each other. [Dependency direction's sidecar](dependency-direction.meta.md#only-the-end-to-end-suite-imports-e2e-and-only-suite-roots-import-test-environment) records the side doors and the owner's words.
- **Why:** an import from `app/` into `e2e/` tied the service tests to the end-to-end suite's files, for a fact that belongs to neither. A suite's root handing its tests configuration is [composition roots](composition-roots.md)' rule, applied to tests.
- **The sources the research cited,** listed with the decision on #431:
  - **Liveblocks:** its [CI testing guide](https://development.liveblocks.io/docs/guides/how-to-set-up-continuous-integration-ci-testing), which the decision follows in giving tests the URL and key as configuration, and its [dev server](https://liveblocks.io/docs/tools/dev-server) page.
  - **Playwright:** [global setup and teardown](https://playwright.dev/docs/test-global-setup-teardown).
  - **Shared test code kept under the test tree:** [Rust](https://doc.rust-lang.org/rust-by-example/testing/integration_testing.html) and [Home Assistant](https://developers.home-assistant.io/docs/creating_integration_tests_file_structure).
- **How each suite gets it, on 2026-12-16:**
  - **The service tests:** the global setup provides `liveblocksDevSecretKey` beside `liveblocksDevServerUrl`, and the test reads both with `inject()`.
  - **The end-to-end suite:** `e2e/screenplay/tasks.ts` and `e2e/thisMachine.ts` had each imported the dev server's URL. The cast gained a worker option, `liveblocksDevServerUrl`, which `playwright.config.ts` sets in `use`. Each actor carries it, and `thisMachine.ts`'s functions take it as a parameter.
- **Not taken:** an `@e2e/*` alias, which the owner dropped; keeping the two imports relative, which leaves `app/` importing `e2e/`; and the dev server module under `scripts/`, which isn't tooling.

### Shared folders are checked

On 2026-11-24, [`scripts/check-shared-folders.ts`](../../scripts/check-shared-folders.ts) joined `npm run lint`, to fail a module in `src/components/` or `src/hooks/` that isn't imported from two or more folders. Before it, only review stopped a module one route uses from going there. Asked for on [#118](https://github.com/DetweilerRyan/split/issues/118), with the owner's choices [recorded there](https://github.com/DetweilerRyan/split/issues/118#issuecomment-7146409983):

- **A second user is "Another folder":** two importers in one folder count as one user. The other option was any second module, which would let a route's own two components share code through `src/components/`.
- **Imports into a private `_` folder from outside it stay left to review,** as on #112, when the room UI moved, so on 2026-11-24 the check didn't look at them.
- **Tests aren't users,** so a test importing a module doesn't keep it in a shared folder. A test is a file whose name holds `.test.`, as [testing conventions](testing/testing-conventions.md#which-project-a-test-belongs-in) name them. From 2026-12-09, a test helper, whose name holds `.testing.`, counted as a test too, since only tests may import it ([#283](https://github.com/DetweilerRyan/split/pull/283#issuecomment-7539738634)), as [dependency direction's sidecar](dependency-direction.meta.md#only-vitest-tests-test-helpers-and-stories-import-a-test-helper) records. From 2026-12-09, a story, whose name holds `.stories.`, didn't count either: it shows a component for review, which doesn't make the component shared ([#305](https://github.com/DetweilerRyan/split/issues/305)). On 2026-12-11, end-to-end test files weren't counted as tests, so one that imported from the two folders would count as a user. None did.

Choices #118 didn't settle, as the check stood on 2026-12-09:

- **Each file below the two folders is checked,** in any subfolder, except `.gitkeep`, tests, test helpers, and the parts in a private `_` folder there. From 2026-12-18, Markdown files weren't checked either, when `src/components/` gained an index README at the owner's request on [#451](https://github.com/DetweilerRyan/split/pull/451#issuecomment-7828265812): a document isn't shared code, and rev-dep can't list importers of one. A component with private parts gets such a folder, by the rule in code layout, and its parts have one user by design. Not taken: checking only the files directly in the two folders, which a plain subfolder would get around.
- **The folder is the importer's own folder,** not its route, so a file directly in `app/` and one in a route's private folder count as two, as #118 expected.
- **rev-dep finds the importers,** one `rev-dep imported-by --file` per module, so imports resolve as [dependency direction](dependency-direction.md)'s rules do: through `@/`, relative paths, type-only imports, re-exports and dynamic `import()`. Reading rev-dep's whole graph instead would be one call, but each call took only about a tenth of a second on 2026-11-24, when the check was written. A rev-dep error fails the check with its output, rather than passing a module it couldn't look at.
- **`src/components/ui/` is skipped** from 2026-12-13, as [Generic UI primitives in `src/components/ui/`](#generic-ui-primitives-in-srccomponentsui) says. The check stays strict for the rest of `src/components/` and for `src/hooks/`. #393 added a test of each: a primitive with one user passes, and a feature component with one user beside it still fails.
- **No sidecar of its own:** the script's reasons are this rule's, so they live here.
- **Its tests:** on 2026-11-24, [`check-shared-folders.test.ts`](../../scripts/check-shared-folders.test.ts) covered which files are checked and what counts as a user. [`check-shared-folders.real.test.ts`](../../scripts/check-shared-folders.real.test.ts) ran the script with the real rev-dep on throwaway projects. Each failing case was checked to fail with its rule broken: counting one folder as enough, and counting tests.

### Generic UI primitives in `src/components/ui/`

- **Asked for by the owner on [#393](https://github.com/DetweilerRyan/split/pull/393#issuecomment-7677092536),** in a Claude Code session on 2026-12-13: "sheet should be moved into src/components and given a readme". Only the room's folder imported `Sheet`, so the shared-folder check failed it there.
- **The owner chose "Exempt design-system parts"** from the options offered that day. `src/components/` may hold generic UI primitives with one user, and the check applies only to feature components. A subfolder the check skips tells the two apart.
- **The subfolder is `src/components/ui/`,** the coordinator's default on #393, on 2026-12-13. "ui" is the name shadcn/ui and many React codebases give the same folder, so a reader knows what it holds. Not taken: `primitives/` and `design-system/`, which say the same at more length.
- **Why primitives may have one user:** a primitive knows nothing of the app, so keeping it beside its one user buys nothing, and finding it by its place helps the next screen that needs one. A feature component knows the app, and two users still earn its move, as #118 decided.
- **The definition is what a primitive imports and names,** not how general it looks. On 2026-12-13, `Sheet` rendered the room's `Toast` itself. #393 lifted that out to an `inFront` slot its three callers fill, so the sheet names nothing of the room.
- **The wrong examples are the case the owner's choice could be stretched to:** a room-specific component placed in `ui/` to pass the check.
- **The rule's examples are made up,** as the review of #393 asked on 2026-12-13, so they don't go stale as the code changes. The real cases behind them: the room's joining card stands for the feature component placed in `ui/`, and `Sheet` rendering the room's `Toast` stands for a primitive that renders an app thing itself.
- **Not taken:**
  - a list of exempt files in the script, which grows with every primitive and says nothing about why;
  - a folder outside `src/components/`, such as `src/ui/`, which would need a layer rule of its own;
  - exempting `src/hooks/` too: no generic hook needed it on 2026-12-13.
- **Not checked by a tool:** whether a module in `ui/` really is generic. On 2026-12-13, review checked it, as it does any rule `npm run lint` can't. A lint rule refusing imports of `@/domain`, `@/sync`, `@/services` and `app/` from `src/components/ui/` would check part of it, and none was added.

### Server-only code beside its route

- **Chosen by the owner on [#239](https://github.com/DetweilerRyan/split/pull/239#issuecomment-7364101050),** 2026-12-03, for the MCP route's module that creates rooms in Liveblocks: "would it be better to leave the new server side only code in the app/ folder similar to how the RoomView component was moved into app/", then "q9: yes".
- **Why not `src/services/`:** on 2026-12-03, its oxlint override kept out `@liveblocks/*` and `yjs`, which the module needs. `src/server/` was offered and not taken.
- **The import rule came with it:** only `app/api/` may import `app/api/**`, so code holding a secret can't reach a browser bundle. On 2026-12-03, there was no `server-only` package to mark it instead.
- **Two routes share a private folder of `app/api/`.** On 2026-12-08, the token route of [#237](https://github.com/DetweilerRyan/split/issues/237) needed the secret key too, so the module moved to `app/api/_liveblocks/` from `_mcp-route/`. That follows "code that routes or modules in one folder share stays in that folder", and keeps one module importing `@liveblocks/node`.
- **[#240](https://github.com/DetweilerRyan/split/issues/240) moved an earlier `src/server/` folder's modules beside their routes,** on 2026-12-08, and the folder went. Each guard went to its route's private folder, since one route uses it.
- **The rate limiter and the capped body reader went to `app/api/_request-limits/`,** on 2026-12-08, since both guards used them. The name says what they share: each limits a request, by its rate or its size. Not taken: `_guards/`, which would also suit the guards themselves, and `_http/`, which says nothing about limits.

### The folder rule lives here

- **"New code-layout.md":** a procedure of its own, with an index row and this sidecar, while the import rules stay rows in [dependency direction](dependency-direction.md) ([decisions](https://github.com/DetweilerRyan/split/issues/94#issuecomment-7122174375)).
- **Not taken:** only rows in dependency direction. Where code belongs is a question asked before any import is written, and that procedure's "Read when" is about imports.

## Known gaps

- **On 2026-12-08, `src/data/` and `src/polyfills/` had no layer.** #94's layers table didn't place them, and placing them wasn't decided. `src/data/presets.ts` imported a domain type.
- **On 2026-11-24, the UI row had no rule.** UI could import anything above it, so there was nothing to refuse. The next bullet superseded this on 2026-12-11.
- **Since 2026-12-11, UI below a composition root imports nothing from `src/sync/`, `src/services/` or a service module under `app/api/_<name>/`.** The owner decided it on [#372](https://github.com/DetweilerRyan/split/pull/372#issuecomment-7630346274), and [Composition roots' sidecar](composition-roots.meta.md) records why. On 2026-12-11 no layer rule checked it. From [#370](https://github.com/DetweilerRyan/split/issues/370), on 2026-12-12, rev-dep checks it, and only modules that hold state or do I/O go under `app/api/_<name>/`. A pure module two routes share goes in `src/utils/` or `src/domain/`, by the helper rule, the session's call on [#377](https://github.com/DetweilerRyan/split/pull/377): before, this document and [Composition roots](composition-roots.md) each sent the reader to the other.

## What would reopen this

- **A module that fits no row,** such as a second kind of outside service that the UI or sync must call directly.
- **Sync needing a service,** which its rule refuses.
- **A domain type's sync fields growing** ([types and schemas](types-and-schemas.meta.md#where-a-type-lives)), which would put sync state in a domain type.

## A folder for a module with parts, in `src/utils/` and `src/domain/`

- **The folder has the module's name and no leading `_`, and holds the module with its parts.** Each part's tests then sit beside it, and the folder's own Stryker config can say what it plants bugs in.
- **Option not taken: the module at its layer's root, with a private `_<module>/` folder beside it,** as `src/utils/_shared-document/` first was. In `app/`, a leading `_` does something: Next.js keeps the folder out of routing. In these two layers no tool reads it, and it left a module's files in two places.
- **Cost:** a folder's name no longer says its contents are private. Its readme says which modules others may import, and for the shared document `npm run lint` refuses the rest.
- **Not changed: `src/components/` and `app/`,** where a component's private folder keeps its `_`.

## Generic schemas in `src/utils/schemas/`

- **Decided by the owner** in review of [#152](https://github.com/DetweilerRyan/split/pull/152), in the session on 2026-11-25, [recorded there](https://github.com/DetweilerRyan/split/pull/152#issuecomment-7173455716): "let's move all utilty schemas into utils/schemas folder (i think it's just numberOrZero for now)".
- **What moved,** on 2026-11-25: `numberOrZero.ts` and its tests, from `src/utils/` to `src/utils/schemas/`. It was the one generic zod schema in `src/utils/` when #152 made it one.
- **Indexed in READMEs, not listed here,** as the owner asked in [a review comment](https://github.com/DetweilerRyan/split/pull/152#discussion_r4700477089): "do away with the precedent here of listing out each of the things contained in src/utils or else the list will become too long. instead: add a src/utils/README.md to index the utilities. also add src/utils/schema/README.md". The owner wrote `schema/`; the folder is `schemas/`, as the owner named it in the first request. On 2026-11-25, each folder's README listed its files, and code layout's table pointed to `src/utils/`'s.
- **What didn't, at first:** on 2026-11-25, `storedTextSchema` stayed in `src/sync/storedText.ts`. Its body is generic, a non-empty string or a fallback, but it was named and documented for values a peer stored in the room's Yjs document, which is the sync layer's. The plan was to move it if another layer needed it.
  - **Moved on 2026-12-01,** to `src/utils/schemas/storedText.ts`, when #183's second pull request gave the domain's `roomSnapshotSchema` a need for it ([decisions](https://github.com/DetweilerRyan/split/issues/183#issuecomment-7317121763)).
