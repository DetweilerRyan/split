# Stories: reasons and sources

Why [Stories](stories.md) and the Storybook configuration in [`.storybook/`](../../.storybook/main.ts) are as they are. Read this only when changing or questioning them.

## Storybook, and what was approved

- **Decision:** the owner approved Storybook 11 on [#305](https://github.com/DetweilerRyan/split/issues/305#issuecomment-7561498517) on 2026-12-09, after the research spike's proposal there. Each of these was its own approval: `storybook`, `@storybook/nextjs-vite` and `@storybook/addon-a11y`; `@storybook/addon-mcp`; `@storybook/addon-vitest`; and Storybook's agent skills, as reviewed copies.
- **Not approved:** TypeScript 6 beside TypeScript 7. Storybook reads props through TypeScript 6's compiler API, so Controls and the props table stay empty. On 2026-12-09, Storybook warned about it on every start and every Vitest run; turning docgen off didn't silence the warning, so the default stays.
  - **The warning stays under Vitest too.** On 2026-12-09, it fired when `vitest.config.ts` built the `storybook` project's plugin. A trial deferred building the plugin until Vitest asked for it; `--project polyfill` still printed the warning five times, since Vitest resolves every project's plugins before it filters them. So [Stories](stories.md#running-them) tells agents not to act on it.
- **Viewing is from the sandbox only,** through `sbx port publish`. Not taken: Chromatic, a second Vercel project, and a path on the app's own deployment. The spike's proposal on #305 compares them.
- **Not taken as a framework:** `@storybook/nextjs`, which is deprecated and webpack-based; React Cosmos, with one maintainer; Ladle, with no release in 12 months; and a gallery route, which would ship review tooling in the app.

## A story stands in for the root, with fakes

[Code design principles](code-design-principles.md) say only a composition root names a global, and everything below receives what it needs. A story isn't a root, and [Next.js](nextjs.md)'s list of roots has none. It builds what the component needs as the root would, but with fakes. A first version called a story a composition root; an independent review on #307 found that contradicted both documents. On 2026-12-09, the spike's `RoomView` story already did this, over a `ReceiptStore` on an in-memory `Y.Doc`. So stories name no global, and need no lint exemption. The first stories, merged with #307 on 2026-12-09, confirmed it.

On 2026-12-09, stories built a room's snapshot with `src/sync/receiptStore.testing.ts`. It wrote the room into an in-memory `Y.Doc` and read it through a real `ReceiptStore`. A first version built the snapshot from the schemas itself; review round 1 on #307 found it read participants and ordered items differently from the store. Reading through the store can't drift from it.

On 2026-12-09, for [#300](https://github.com/DetweilerRyan/split/issues/300), a story came to provide a fixed locale and time zone, as a test did, through the context the room's root provides. The root read the browser's, and a story isn't a root. The story tests' browser ran in `en-US` and UTC, so a story passing those rendered as it had before. The [code design principles' sidecar](code-design-principles.meta.md#the-default-locale-and-time-zone-300) has the reasons.

Storybook's own `write-stories` skill mocks modules with `sb.mock`. That conflicts with [Testing conventions](testing/testing-conventions.md#replacing-external-dependencies)' ban on mocking the repository's own modules, so the rule here bans both.

On 2026-12-10, with [#313](https://github.com/DetweilerRyan/split/issues/313)'s stories, a container's story bound it in a component of the story file. A container's store was then a `ReceiptStore` over a `Y.Doc`, and a `play` changed it. Built at module load and passed as an arg, the store would keep one story's changes into its next render. Storybook also sends args to its manager, so the args are the room's data and fakes, never the store or anything holding a `Y.Doc`. Built in the component's `useState` initializer, which runs once per mount, each story starts from its own store. The story fills the slots from the module the root takes them from, `roomSlots.tsx` on 2026-12-10, which the owner [chose](https://github.com/DetweilerRyan/split/pull/322#issuecomment-7572546572) on #322 to move out of the root, so the story and the root render the same components. Importing the root instead would bring in the Liveblocks provider and the browser's services.

## The first stories cover presentational components only

The coordinator's brief for #305 asked for stories of the room view's presentational components first; #305 itself doesn't set the scope. In review round 1 on #307, the [owner added](https://github.com/DetweilerRyan/split/pull/307#issuecomment-7562559516) `RestaurantModal`, `ShareModal`, `IdentityModal`, `Toast` and `UnreadableNote`, on 2026-12-09. Containers such as `RoomView` waited while their wiring moved to composition roots in [#299](https://github.com/DetweilerRyan/split/issues/299)'s second pull request. [#313](https://github.com/DetweilerRyan/split/issues/313) gave them stories once it had, on 2026-12-10.

- **Stories opened at a phone's width on 2026-12-09,** 390px, with 320px and desktop in the toolbar, as the [owner chose](https://github.com/DetweilerRyan/split/pull/307#issuecomment-7562559516). The app is designed for phones first.
- **AppBar's "Long text" story showed a bug on 2026-12-09,** a long name covering the title. [#308](https://github.com/DetweilerRyan/split/issues/308) fixed it in its own pull request, as the owner chose, that same day.
- **The preview loaded the `<dialog closedby>` polyfill on 2026-12-09,** beside Temporal's, as `instrumentation-client.ts` did, so the modal stories closed on a tap outside in Safari.
  - **#393 removed it on 2026-12-13,** with the package, as the owner chose ([decision](https://github.com/DetweilerRyan/split/pull/393#issuecomment-7677287340)). The room's dialogs had become sheets that close themselves, so nothing set `closedby`.
- **The toast kept 1rem from both edges on 2026-12-09,** as the [owner chose](https://github.com/DetweilerRyan/split/pull/307#issuecomment-7563762957) in review round 2. It had had only a right inset, so the offline-rate message touched a phone's left edge. A maximum width of the screen less 2rem kept it right-aligned and one line wide on a desktop.
- **The `RestaurantModal` story found an axe violation on 2026-12-09:** each detail's `<dt>` and `<dd>` sat inside a nested `<div>` beside the icon, which a `<dl>` doesn't allow. The fix moved the icon into the `<dt>`, and the dialog looked the same.

## Run only for a change that could affect them

- **`npm test` and the Stop hook run no story; the definition of done runs those a branch could affect.** The stories render on real time and grow in number with the app, while many changes touch nothing they load. [Motion tests](testing/motion-testing.meta.md#run-only-for-a-change-that-could-affect-them) are treated the same way, for the same reasons.
  - **Option not taken: every story in `npm test`,** which needs no check of its own. It runs all of them for every change. On 2026-12-22, `npm test` took 41 s with them and 33 s without. **(evidence)**
  - **Cost: a passing `npm test` says nothing about axe.** The axe checks of a component's states live in the stories. The end-to-end tests scan only the screens a scenario ends on.
  - **Reopen when:** an axe violation reaches `main` that the chosen stories missed.
- **A story runs when it loads a changed file, in any folder.** A story shows the data it's given, so the domain's and sync's code change what it renders and what axe reads. Motion tests leave out four folders, since that code seldom changes how anything moves.
  - **Option not taken: leaving out the same four folders.** Of the 60 pull requests merged last by 2026-12-22, it would have spared none a story run. It would have skipped stories that load what changed: 15 of 20 on #511, and 9 of 18 on #410. **(evidence)**
- **What it chooses:** some stories for 14 of those 60, every one for 22, and none for 24. Each was tried on its own merged tree, on 2026-12-22, by running the script there against the commit before its first. **(evidence)**
- **What runs every story:**
  - **All of `.storybook/`, as a folder.** Storybook reads some files there by name, such as `preview-head.html`, which nothing imports.
  - **`next.config.ts`,** which Storybook's Next.js plugin loads. With a `throw` added to it on 2026-12-22, no story started. **(evidence)**
  - **`src/domain/money/iso4217.json` and `app/index.css`,** since rev-dep lists no JSON or CSS.
  - **`tsconfig.json`,** as for [motion tests](testing/motion-testing.meta.md#run-only-for-a-change-that-could-affect-them).
  - **What those files load.** `vitest.config.ts` loads code for other projects too, so a change to `src/utils/signJwt.ts` runs every story for nothing. It's the reason the script gave for 2 of the 60. Listing exceptions would cost more than those runs. **(house choice)**
  - **A package in the script's list, when its installed version changes.** The list holds what a story renders with, what makes its data, styles and fonts, what builds it, and what checks it. A new `lucide-react` alone made 10 stories fail, some on axe, on 2026-12-22. **(evidence)** axe-core and Vite are there, though `package.json` lists neither.
- **What it misses:** a package a story loads only through another, such as Yjs's `lib0`, when it changes alone; a package a story starts to import and no one adds to the list; and a file rev-dep doesn't list that isn't named. The run on `main` catches them.
- **One module chooses for both kinds, and each kind is a list of what differs.** The two ask one question of a branch, so a fix to how it's answered must reach both.
  - **Option not taken: one script that takes the kind as an argument.** The lists change for different reasons, so each has its own file.
- **Coverage is off:** a story renders a component without asserting what it does, so its coverage would lower CRAP scores for code no test checks. A story run also never replaces the report oxCrap reads.
- **An axe violation fails the story's test,** through the `error` setting. A probe story with an unlabelled button failed on axe's `button-name` rule, on 2026-12-09.

## Configuration workarounds

- **The `storybook` project logs each request its test server fails.** On 2026-12-22, 12 of 25 story files failed to load Storybook's own setup file, as in [#227](https://github.com/DetweilerRyan/split/issues/227), and nothing said what the server had answered. The definition of done runs this project, so a failure there should give its reason.
- **The React Compiler.** `@storybook/nextjs-vite` 11.0.3 ignores `next.config.ts`'s `reactCompiler: true`. So on 2026-12-09, `viteFinal` added `@vitejs/plugin-react` with `babel-plugin-react-compiler`, both already installed.
  - **It came first in the plugin list.** Added last, the framework's own transform turned JSX into calls first. The compiler then skipped every component that calls no hook, such as `AppBar`: the built `AppBar` chunk had no cache checks. Added first, every story chunk had them, on 2026-12-09.
  - **Under Vitest, the plugin ran twice:** once from the root config's plugins, and once from `viteFinal`, which the Vitest addon applies. Compiling twice gave the same output as once, checked on `AppBar.tsx` on 2026-12-09, so only time is lost.
  - **`react/compiler-runtime` needed an alias under Vitest.** On 2026-12-09, the framework's Vitest aliases mapped `react` by prefix to Next's own copy of React. The compiler's import then resolved to a path inside `index.js`, and every story failed to load.
  - **It must run first,** as React's [installation guide](https://react.dev/learn/react-compiler/installation) says: the compiler needs the original source.
- **`viteFinal` adds [`serveInstalledPackages`](../../scripts/serve-installed-packages.ts),** on 2026-12-16 ([#445](https://github.com/DetweilerRyan/split/issues/445)). In a worktree with no `node_modules` of its own, the dev server answered 403 for the Fontsource files in the main checkout's, which its `server.fs.allow` left out; with it, 200. It allows only the `node_modules` npm installed the packages in, since the dev server listens on every interface. It warns when that folder is outside the checkout, as the owner chose in a Claude Code session on 2026-12-16 ("Yes, add it first"), since a worktree that skipped `npm ci` runs against the main checkout's packages, whose versions may not match the branch's lockfile. Wrong: serving the main checkout's packages without saying so. `build-storybook` didn't need it: a build reads files without the dev server's allow list, and emitted all 63 font files in the same worktree.
- **The `storybook` project rebuilt its dependency cache on every run,** with `optimizeDeps.force`. On 2026-12-09, it had a Vite cache folder of its own, apart from the browser project's, so that project's `force` didn't reach it. That `force` came from [#290](https://github.com/DetweilerRyan/split/pull/290), where the owner chose it over listing each new package (commit 785fb01).
  - **The failure:** a warm cache can lack a package a new story imports. Vite then finds it mid-run, reloads, and loads a second copy of React. An independent review on #307 found it.
  - **Checked on 2026-12-09:** a cache warmed with one story file, then run with all 11, reloaded mid-run without `force`, and 21 of 50 stories failed with `Cannot read properties of null (reading 'useMemo')`. With `force`, the same stale cache passed all 50 with no reload, in 6.3 s.
- **Telemetry is off twice:** on 2026-12-09, `core.disableTelemetry` in `main.ts`, and `STORYBOOK_DISABLE_TELEMETRY=1` in the scripts, since the boot event fires before the config loads ([docs](https://storybook.js.org/docs/configure/telemetry)).
- **The kit allowed `storybook.js.org` on 2026-12-09,** as the [owner chose](https://github.com/DetweilerRyan/split/pull/307#issuecomment-7562776793). Storybook 11.0.3's dev server fetches `versions.json` there for its update check, and `whats-new/v1` for its What's new notice. The spike, and the first version of the setup, said wrongly that Storybook reached no host with telemetry off.
- **Fonts came from `app/fonts.ts`, which `app/layout.tsx` also read on 2026-12-09,** so the two can't drift. The owner's browser fetched them, not the sandbox.
  - **Story tests left them out:** Storybook puts `previewHead` into each test's page, so `npm test` made 41 requests to `fonts.googleapis.com`. On 2026-12-09, `main.ts` skipped the links when `VITEST` was set. A run through a logging proxy on 2026-12-09 saw 41 font requests without the guard and none with it.
  - **#422 replaced them on 2026-12-16** with the Fontsource packages, which the preview imports and its loader waits for. Story tests had rendered in the machine's fallback font, so a story's measurement differed from machine to machine. Stories and their tests now use the same files, with no request. [Dependencies' sidecar](dependencies.meta.md#owner-approval) records the approval.
  - **#434 moved the app onto the same module on 2026-12-16,** so stories, tests and the app draw the same files.
- **The polyfills:** on 2026-12-09, the preview's loader awaited Temporal's and `<dialog closedby>`'s, as the app did before its own code. Chromium needs neither; Safari wasn't checked.

## The MCP server and Claude Code

- **Opt-in, in each person's local scope,** as the [owner chose](https://github.com/DetweilerRyan/split/pull/307#issuecomment-7562776793). A first version named it in a project `.mcp.json`; review round 1 dropped that.
- **The server's own instructions are overridden.** `@storybook/addon-mcp` 11.0.3's `buildServerInstructions` hard-codes instructions to run `npx storybook skills … --mcp`, which print Storybook's unedited skills. [Stories](stories.md#agents-and-storybook) tells agents to use the project skills instead.
- **Checked on 2026-12-09:** the server listed eight tools, `docs-list` listed every story, and `test-run` passed every story. The spike's `test-run` had failed with no Vitest project.

## The agent skills

- **Source:** the skills' text ships inside the `storybook` package, MIT licensed, and `npx storybook skills <id>` prints it. The license text comes from the `storybookjs/storybook` repository at `v11.0.3`, since the package ships none. The [`storybookjs/skills`](https://github.com/storybookjs/skills) repository's wrappers, at `v11.0.3`, only tell an agent to run that command. GitHub reported no license for that repository on 2026-12-09, so nothing was copied from it.
- **Edited copies, not the automigration:** `npx storybook automigrate skills` runs an unpinned `skills@latest`, and adds a block to `AGENTS.md`. The owner chose reviewed copies on #305.
- **What the edits change:** at `11.0.3`, `sb.mock` is the only real conflict: `write-stories` mocks modules with it, against the ban on mocking the repository's own modules. `write-stories` already forbids MSW. The copies also keep only what's specific to Storybook, and link to [Stories](stories.md) for the repository's rules, so the rules live in one place.
- **Left out:** `component-docs`, since props stayed empty under TypeScript 7 on 2026-12-09; and `setup`, which installs packages.

## Tapping in a story

- **The preview waits before each tap, so no story does.** A story behaves as the room does, where a control that has just appeared takes no tap yet. Each story's author would otherwise have to know that, and which controls it reaches. [The guard's sidecar](../../src/components/ui/tapGuard.meta.md#in-storybook) has how it waits, and the options not taken.
- **The wait is inside the step the Interactions panel records, through Storybook's own `instrument`.** Put around the step instead, it left the panel's "Go forward" disabled at each tap, in the four stories tried on 2027-01-02. Inside it, all four stepped to the end, two of which had stopped part way while each `play` waited. **(evidence)** ([#562](https://github.com/DetweilerRyan/split/issues/562))
  - **Cost:** `instrument` comes from `storybook/internal/instrumenter`, which Storybook may change in any release. `package.json` pins an exact version. The type check fails if the module goes, and a test fails if a step stops being recorded as it waits.
