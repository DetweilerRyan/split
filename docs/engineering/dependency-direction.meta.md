# Dependency direction: reasons and sources

Why [dependency direction](dependency-direction.md) works the way it does, where its rules came from, and what was rejected. Read this only when changing or questioning a rule there.

## Decisions

### oxCrap imports nothing from outside its folder

- **The owner asked for the rule** "that oxcrap must not import anything from outside it's own folder", and chose to add it to #64, the pull request that built oxCrap ([choice](https://github.com/DetweilerRyan/split/pull/64#issuecomment-7085786799)).
- **Why:** so oxCrap can be lifted out into a project of its own ([its README](../../scripts/oxcrap/README.md)).
- **Node built-ins and npm packages stay allowed.** They aren't repository files. On 2026-11-23, oxCrap needed `node:fs` and its four packages, such as `oxc-parser`.

### Nothing outside `scripts/oxcrap/` imports it

- **The owner's decision on [#368](https://github.com/DetweilerRyan/split/issues/368),** after a retrospective on 2026-12-11. Until then, the rule above stopped oxCrap importing outward, but nothing stopped the rest of the repository importing oxCrap.
- **The case:** on 2026-12-11, on [#363](https://github.com/DetweilerRyan/split/pull/363), a merge of similar code made the app's end-to-end actor import its notes from oxCrap's test folder. The owner [had it undone](https://github.com/DetweilerRyan/split/pull/363#issuecomment-7626056386), under _earned complexity_: two similar pieces of code are cheaper than the wrong shared one.
- **Why:** oxCrap is meant to be lifted out into a project of its own, as the rule above says. An importer outside it would tie the two together, so lifting it out would break the importer.
- **`restrictedDirectImportersDetection`, not a module boundary,** for the same reason as the `app/api/` rule below: it limits who imports a folder.
- **Its tests, on 2026-12-11,** refused an importer from each of these:
  - a root file, a parent path, a path back up through a folder, and a look-alike folder (`scripts/oxcrapx/`);
  - a type-only import, a re-export and a dynamic `import()`;
  - `e2e/` with a test, `src/` and `app/`.
- **The oxCrap test above allowed oxCrap importing itself** across its folders, on 2026-12-11.
- **Checked on 2026-12-11:** the test that refuses outside importers fails against the config without the rule.
- **The "wrong" example in the document is the case above,** with its names made up.

### Only the end-to-end suite imports `e2e/`, and only suite roots import `test-environment/`

- **The owner's decision on [#431](https://github.com/DetweilerRyan/split/pull/431), on 2026-12-16:** "New root test-environment/". [Code layout's sidecar](code-layout.meta.md#no-e2e-alias-and-test-environment) records the decision, its case and its sources.
- **`restrictedDirectImportersDetection`,** as for oxCrap above: each rule limits who imports a folder.
- **The root `playwright.config.ts` is written `./playwright.config.ts`.** rev-dep 3.3.0 matches a pattern without a slash at any depth, so a bare `playwright.config.ts` let `app/x/playwright.config.ts` import `e2e/`, in a trial on 2026-12-16. `./` and `/` each anchored it to the root. A bare name also overlapped `scripts/**/*`, through `scripts/oxcrap/features/playwright.config.ts`.
- **Two side doors, closed the same day.** A review of `3d9c7f12` found production code could reach the dev server's key with lint passing, in two ways:
  - **through a global setup:** `app/probe/evil.global-setup.ts` re-exported the key, and `app/api/probe/route.ts` imported it. The root rule let a route import any setup file.
  - **through `scripts/`:** `scripts/probe-leak.ts` re-exported it, and `app/probe/p7.ts` imported it. No rule kept `app/` out of `scripts/`.
- **The owner, in a Claude Code session on 2026-12-16,** [recorded on #431](https://github.com/DetweilerRyan/split/pull/431#issuecomment-7757579431): "Close both".
  - **Only a test may import a `*.global-setup.ts`.** Nothing else did on 2026-12-16, and Vitest loads one by path. It left the root rule's entry for an entry of its own, so a global setup still may import no root.
  - **`scripts/` left `test-environment/`'s importers,** narrowing the rule approved earlier. `scripts/prepare-sandbox.sh` reads the folder in a `node -e` string, which rev-dep doesn't see.
  - **`*.setup.ts` stayed in the root rule,** the session's call. It may import neither `test-environment/` nor `e2e/`, so it isn't the same door.
- **A third door, closed under "Close both":** a review of `b390a483` found any file could import the root `playwright.config.ts`. Its default export held the dev server's key, in `webServer`'s `env`, and its URL, in `use`. A probe route importing it passed lint. Nothing imports the config, and Playwright loads it by path, so the rule refuses every importer.
  - **`./` anchors it,** as for `e2e/`'s importers above, so `scripts/oxcrap/features/playwright.config.ts` isn't covered.
  - **The global setup and config rules sit beside `test-environment/`'s,** not in the list that stops passing on our own layers, since what they keep in is `test-environment/`.
- **Files in `test-environment/` may import each other,** the owner's "Allow it" the same day, as `e2e/`, `scripts/oxcrap/` and `app/api/` may.
- **Its tests, on 2026-12-16,** refused an importer of each folder from each of these:
  - a parent path, a path back up through a folder, and a look-alike folder;
  - a type-only import, a re-export and a dynamic `import()`;
  - `app/`, `src/`, a test, a root file other than the root `playwright.config.ts`, and a `playwright.config.ts` below the root;
  - for `e2e/`, also `scripts/`, a global setup and `test-environment/`;
  - for `test-environment/`, also `e2e/` and, from "Close both", `scripts/`.
- **Each side door is a refused case** of its own, failing where production code steps through it.
- **Checked on 2026-12-16:**
  - **Both first refusing tests failed** against the config without the rules.
  - **Probe files in `app/` and `src/` of the real repository,** each importing both folders, were refused four times, then removed.
  - **The side doors' case, the narrowed refusing case and the allowed case failed** against `3d9c7f12`'s config, before "Close both" and "Allow it".
  - **The review's four probe files,** recreated in the real repository, were refused twice, at the route and at the script, then removed.
  - **The config's refusing case failed** without its rule. A probe route importing the root config was refused in the real repository, and one in `scripts/oxcrap/features/` importing its own `playwright.config.ts` passed. Both were removed.

### The `src/` layers

- **Asked for on [#94](https://github.com/DetweilerRyan/split/issues/94),** to keep the import direction one way between the layers in [code layout](code-layout.md). Why the layers are as they are, with the owner's words, is in [its sidecar](code-layout.meta.md), including why `src/sync/` isn't allowed `src/services/`.
- **`domain-imports-domain-and-utils` and `utils-imports-utils` are the names #94 gave.** On 2026-11-24, the services and sync rules followed the same pattern.
- **`utils-imports-utils`** was added on 2026-11-24 to keep domain logic from creeping back into `src/utils/` through a helper that imports it (#94).
- **On 2026-11-24, the UI folders had no rule:** they could import every layer.
- **The sync layer may not import `src/env.ts`,** since #299's third pull request, on 2026-12-09. The rule had been `sync-imports-sync-domain-utils-and-env`, and became `sync-imports-sync-domain-and-utils`.
  - **Why it was allowed:** the owner put the app's environment in `src/env.ts` on [#221](https://github.com/DetweilerRyan/split/pull/221#issuecomment-7334178620), and on 2026-12-02 the sync providers read it.
  - **Why it went:** the sync layer stopped reading the environment on #306, on 2026-12-09, once the room's root parsed it and passed the Liveblocks server in. The owner removed the unused allowance in [review round 1 of #312](https://github.com/DetweilerRyan/split/pull/312#issuecomment-7564605708).
- **On 2026-11-24, each test's throwaway project held one file per ruled folder,** because `--lint-config-rules` fails a rule whose pattern matches nothing. A test per folder checked that a missing folder fails.
- **On 2026-11-24, it also held a file in every other folder a rule's `allow` could be widened to,** such as `src/data/` and `app/`, and each boundary test asserted the config lint passed. A widened rule then fails on the import it lets through, not on a glob matching nothing. Checked in #94's review by widening the domain rule to `src/server/**/*`: only the boundary assertion for `src/server/guard.ts` failed. On 2026-12-08, [#240](https://github.com/DetweilerRyan/split/issues/240) deleted `src/server/`, so the tests no longer held a file there.

### Only `app/api/` imports `app/api/`

- **The owner's decision on [#239](https://github.com/DetweilerRyan/split/pull/239#issuecomment-7364101050),** recorded with the server-only exception in [code layout's sidecar](code-layout.meta.md#server-only-code-beside-its-route).
- **`restrictedDirectImportersDetection`, not a module boundary:** a boundary limits what a folder imports, and this limits who imports a folder. A boundary would need a pattern for every folder outside `app/api/`, and on 2026-12-08 `app/**` overlapped it.
- **Direct imports only.** On 2026-12-08, a file that imports something which in turn imports `app/api/` passed. Nothing outside `app/api/` may import it at all, so there's no chain to follow.
- **On 2026-12-08, its tests** refused a parent path, type-only, a re-export, a dynamic `import()`, a path back up through a folder, a look-alike folder (`app/apis/`), `src/` and `scripts/`. They allowed `app/api/` importing itself across its folders.

### Only Vitest tests, test helpers and stories import a test helper

- **The owner's decision on [#283](https://github.com/DetweilerRyan/split/pull/283#issuecomment-7539738634),** with the convention's reasons in [testing conventions' sidecar](testing/testing-conventions.meta.md#projects-and-file-names).
- **A second `restrictedDirectImportersDetection` entry.** rev-dep 3.3.0 takes an array of them. On 2026-12-09, the importers allowed were `**/*.test.{ts,tsx}` and `**/*.testing.*`, so every kind of Vitest test, such as `.browser.test.tsx`, counts.
- **End-to-end tests were refused, on 2026-12-09.** A Playwright spec or step file drives the running app, not a module, so it has no use for a module's helper.
- **On 2026-12-09, `**/*.testing.*` covered every extension,** so a `.testing.mts` or `.testing.js` helper couldn't slip past a rule written for `.ts` and `.tsx`. Not taken: one glob per extension, since `--lint-config-rules` fails each glob that matches nothing, and on 2026-12-09 no `.tsx` helper existed.
- **On 2026-12-09, with no helper left, lint failed.** The rule's own glob then matched nothing. That is on purpose: like the other rules, it can't quietly stop applying. The fix, removing the rule until the next helper, is under "When it fails" in the rule document. Not taken: a placeholder helper kept only to match the glob.
- **On 2026-12-09, its tests** refused a parent path, type-only, a re-export, a dynamic `import()`, the `@/` alias and a path back up through a folder. They also refused a `.tsx` file in `app/`, and the look-alike names `.tests.ts` and `test.ts`.
  - They also refused a helper and a file importing it in each folder of the throwaway layout: `scripts/`, `app/api/`, `src/sync/`, `src/services/`, `src/utils/` and `src/hooks/`. In `e2e/`, they refused a `.steps.ts` and a `.spec.ts` file. They refused a `.testing.tsx` helper under `app/`, and `.testing.mts` and `.testing.js` helpers.
  - They allowed unit, property, real and browser tests, and a `.testing.tsx` helper, from other folders.
  - The throwaway project held a helper and a test, so the glob-matches-nothing test covered this rule too. It also held a file in `e2e/`, so a rule widened to `e2e/` failed on the import it lets through.
  - Checked by hand in #283's review, on 2026-12-09. Widening the importers with any of those folders or `app/`, or narrowing the files to `src/**`, `.ts`, or `.ts` and `.tsx`, each fails a test.
- **Stories may import a helper too,** as decided on [#305](https://github.com/DetweilerRyan/split/issues/305): a story gives the component fakes for what its composition root would pass, and builds them as tests do. On 2026-12-09, the pattern was `**/*.stories.tsx`, the only story file name [Stories](stories.md) allows, so a `.stories.ts` look-alike is refused. The tests refused it, and a file named `stories.tsx`, and allowed a story under `app/`.

### Only motion tests and motion helpers import a motion helper

- **The owner's call "<module>.motion.testing.ts",** in a Claude Code session on 2026-12-18, on #467's audit of the helpers ([recorded](https://github.com/DetweilerRyan/split/pull/467#issuecomment-7847733624)): helpers that can't work on both simulated and real time go in a new kind of file that only motion tests import. Carried out on [#472](https://github.com/DetweilerRyan/split/issues/472), whose reasons for the helpers are in [testing conventions' sidecar](testing/testing-conventions.meta.md).
- **rev-dep, not oxlint,** since rev-dep holds the repository's other rules on who may import a file, and resolves each import through `@/` and `../`, as an oxlint rule over import strings wouldn't. Before #472, `motion/no-real-time` refused two motion helper modules by path in browser tests; on #472 that check went, so rev-dep is the one rule.
- **A third `restrictedDirectImportersDetection` entry, beside the test-helper one.** A motion helper's name also matches `**/*.testing.*`, so both entries apply to it: a motion test passes both, and stories, which the test-helper entry allows, fail this one. Stories aren't allowed, though they play on real time: the owner's words were "only motion tests import" them.
- **The globs end in `.ts` or `.tsx`,** from the review of [#474](https://github.com/DetweilerRyan/split/pull/474) on 2026-12-18: `**/*.motion.testing.*` also matched `Foo.motion.testing.browser.test.tsx`, a browser test of a motion helper, which could then import one. With the loose globs, the test refusing it failed.
- **The importers are `**/*.motion.browser.test.{ts,tsx}` and `**/*.motion.testing.{ts,tsx}`,** so a helper's own motion test, `<module>.testing.motion.browser.test.tsx`, counts, and a `.motion.test.ts` look-alike, which runs in `unit`, doesn't.
- **On 2026-12-18, its tests** refused a browser test of either extension, type-only too, through `@/` from another folder; a unit test; a `.motion.test.ts` look-alike; a story; and a `.testing.tsx` helper re-exporting it. Later the same day they also refused a browser test of a motion helper, `Drawer.motion.testing.browser.test.tsx`. They allowed motion tests of either extension, type-only too, a helper's motion test, and another motion helper imported by a motion test.
  - The throwaway layout gained a motion helper and a motion test, so neither entry's globs match nothing. Each also matches an older rule's glob, so the glob-matches-nothing tests for `src/keep.testing.ts` and `src/keep.test.ts` remove the motion helper and the motion test with them.
  - **Checked on 2026-12-18:** without the entry, the test refusing importers failed, as did the glob-matches-nothing tests for both new files.

### Only the setup, the preview and tests import `app/packagedFonts.ts` (#422)

- **The session's call on [#432](https://github.com/DetweilerRyan/split/pull/432), on 2026-12-16,** after its review found nothing kept the test fonts out of the app. The review added `import './packagedFonts';` to `app/layout.tsx`, and oxlint and rev-dep both passed.
- **Two rules guard the two ways in:**
  - `restrictedDirectImportersDetection` lets only `app/browser-tests.setup.ts`, `.storybook/preview.ts` and tests import `app/packagedFonts.ts`. rev-dep scans `.storybook/`: on 2026-12-16 it refused `.storybook/main.ts` importing the module.
  - `restrictedImportsDetection` refuses `@fontsource/*` in every file but `app/packagedFonts.ts`, which its `graphExclude` leaves out. Every file is an entry point, so an import through another file is refused too. It matched a CSS import from the package, though rev-dep skips asset imports in its boundary checks (see the known gaps).
- **Not an oxlint `no-restricted-imports` ban,** as the review first suggested. An oxlint override replaces an earlier one's options, so the ban would have had to be copied into each of the four overrides that set the rule. `typescript/no-restricted-imports` is the same rule in oxlint 1.93.0, so it couldn't hold the ban apart.
- **Not a rename to `.testing.ts`:** the helper rule would then have had to allow setup files and the preview, for every helper.
- **The throwaway project of [`rev-dep.config.real.test.ts`](../../rev-dep.config.real.test.ts) installs a stand-in `@fontsource/fraunces`,** and its `app/packagedFonts.ts` imports it. rev-dep fails a denied module no file imports. `app/browser-tests.setup.ts` joined the files each rule needs, and `app/keep.setup.ts` stayed in the layout, so the setup files' glob keeps a file of its own. Dropping `app/browser-tests.setup.ts` then fails on the new rule's glob alone.
- **Checked on 2026-12-16:** the tests refusing an importer of either kind failed against the config without the two rules.
- **CSS and string paths got past both rules,** as #432's second review found on 2026-12-16. rev-dep reads no CSS, so these passed: `@import '@fontsource/fraunces/600-italic.css';` in `app/index.css`, Fontsource's and Tailwind v4's documented way to add a font; a `url()` to a package's file; and a JSX `<link>` to `node_modules/@fontsource/`.
  - **The session's call was to close it, not document it,** with `scripts/check-packaged-fonts.ts` in `npm run lint`, on 2026-12-16. It fails any CSS, JavaScript or TypeScript file under `app/` and `src/`, but `app/packagedFonts.ts`, whose text names `@fontsource`. A plain text match, comments included, keeps it simple and fast, with no new dependency.
  - **A script, not a real test over the repository's files,** since [Real testing](testing/real-testing.md#test-data) bans the repository's own code as test data. Its unit and real tests run it on files they write, as `check-shared-folders.ts`'s do.
  - **Checked on 2026-12-16:** the review's three probes in `app/index.css` and `app/layout.tsx` failed the script, while rev-dep passed them. A version matching only `import '@fontsource` failed its unit and real tests.
- **The script was dropped later on 2026-12-16, as the owner decided.** The owner's review comment on it read "there must be a package that does this — or at least shouldn't we do this in oxlint". The session's research ([recorded](https://github.com/DetweilerRyan/split/pull/432#issuecomment-7775439807)) found none:
  - oxlint lints only JavaScript and TypeScript, not CSS;
  - Stylelint has no rule that matches an `@import`'s path: `at-rule-disallowed-list` can only ban `@import` outright, and `import-notation` sets only its form;
  - rev-dep already refuses JavaScript and TypeScript imports of `@fontsource/*`;
  - [#434](https://github.com/DetweilerRyan/split/issues/434) moves the app onto these packages, which ends the restriction.

  The owner chose "Drop the script". [Dependency direction](dependency-direction.md#what-it-doesnt-check) lists CSS and string paths as a gap instead.

### Only `app/packagedFonts.ts` imports a Fontsource package (#434)

- **[#434](https://github.com/DetweilerRyan/split/issues/434) ended #422's restriction on 2026-12-16,** when the app moved onto the packages and the root layout began importing `app/packagedFonts.ts`.
- **The importers rule on `app/packagedFonts.ts` went,** with its tests. So did the files the throwaway project held only for it, `app/browser-tests.setup.ts` and `.storybook/preview.ts`, and the test for the setup files' glob that its file had called for. `app/keep.setup.ts` holds that glob again, as before #432.
- **The `@fontsource/*` rule stayed, for a new reason, the session's call on 2026-12-16:** it keeps the packages behind one module of ours, as [Choosing and adding dependencies](dependencies.md#after-approval) asks. `app/packagedFonts.ts` then lists every face the app, the tests and the stories load, and the tests' faces check reads that one list. Dropping it as well was the alternative; a face imported anywhere else would then load in the app only where its importer renders, and the tests' wait for the fonts would miss it.
- **CSS and string paths still get past it,** as the known gaps below say.

### Nothing below a composition root imports our own layers (#370)

- **The owner's decisions on [#370](https://github.com/DetweilerRyan/split/issues/370),** with the rule's reasons in [composition roots' sidecar](composition-roots.meta.md#the-strict-import-rule). The issue offered two tools: rev-dep's `moduleBoundaries`, or oxlint's `no-restricted-imports`, "whichever can tell roots apart".
- **Neither could, so `restrictedDirectImportersDetection` entries check it,** with `denyImporters` and `ignoreMatches`, both in rev-dep 3.3.0's 2.2 schema. The session's call, compared from the tools' documentation on 2026-12-12:
  - **A module boundary can't exempt an importer by name.** Its `pattern` is one glob for the importing files, with no exclusion, and its `deny` filters the imported files.
  - **oxlint can exempt by name,** through an override's `excludeFiles`, but it matches import strings, as the rule first did for oxCrap. From `app/api/mcp/_mcp-route/`, a service module's `../../_request-limits/rateLimit` and a route's own folder, such as `../../liveblocks-auth/_liveblocks-auth-route/x`, look alike to a pattern: each is a `_<name>` folder reached by `../`.
  - **rev-dep resolves each import,** so each way out its tests try lands on the file it names. Not every way: an import inside a `declare module` block is invisible to it, and a type published with `declare global` or a `global` block needs no import at all. On 2026-12-12, with a `.d.ts` and a `.ts` under `app/`, TypeScript resolved such a type, and rev-dep and oxlint's built-in rules passed both. oxlint's `typescript/consistent-type-imports` refuses an `import('…')` type, and `typescript/no-namespace` a namespace named by an identifier, but neither form here.
  - **Refused by [`ambient/no-global-declarations`](../../scripts/lint/ambient.readme.md),** the owner's decision on [#377](https://github.com/DetweilerRyan/split/pull/377#issuecomment-7655667441), 2026-12-12, which closes both routes: the third review's `declare module` import in a script-style file, and the fourth review's exempt file publishing a type with `declare global`. Until then, this sidecar listed the first as a documented gap, and a ban on hand-written `.d.ts` files had been tried and dropped, as [its sidecar](../../scripts/lint/ambient.meta.md) says. The fifth review found three more no-import routes: `export as namespace`, which the rule now reports; a script-style `.d.ts`, which it reports too; and a script-style `.ts` or `.js` file, a JSDoc `@typedef` included, which `tsconfig.json`'s `"moduleDetection": "force"` makes a module. Each was the session's call, under the owner's decision to add the rule.
  - **A symlink, to a file or a directory, passes,** checked on rev-dep 3.3.0 on 2026-12-12: an import through `app/r/link` pointing at `src/sync/` landed in `app/r/`, and so did one through a link to a folder outside the project. The procedure no longer lists an import through a symlinked folder among the imports that fail to resolve, which that check contradicted.
- **It covers all of `app/` and `src/`, by one glob, `{app,src}/**/*`.** The session's call on [#377](https://github.com/DetweilerRyan/split/pull/377), after its first review, on 2026-12-12. Covering only `app/`, `src/components/` and `src/hooks/` let a barrel elsewhere pass the layers on, such as `src/lib/index.ts` with `export * from '../sync/store'`. Our own layers exempt themselves through `ignoreMatches`. The `src/domain/`, `src/utils/`, `src/sync/` and `src/services/` boundaries stay as they were, so a domain file importing `src/sync/` fails both rules.
  - **One glob, not a glob per folder:** on 2026-12-12, `src/components/` and `src/hooks/` held only a `.gitkeep`, so a glob of their own matched no file and failed the config lint.
- **The exempt names are the roots [Next.js](nextjs.md#composition-roots) lists,** with tests, stories, test helpers and a container's `*.slots.tsx`. The session's call on #377, on 2026-12-12, from the issue's scope: "Exemptions, by name only: composition roots, the slot-rendering module `react.md` allows, tests, stories and test helpers." A `.root.ts` isn't one, and on 2026-12-12 `.oxlintrc.json`'s exemptions for globals agreed.
  - **Setup files are exempt by name, `*.setup.ts` and `*.global-setup.ts`,** the owner's decision on [#377](https://github.com/DetweilerRyan/split/pull/377#issuecomment-7643881005), 2026-12-12. Next.js counts a test's setup or global setup file as a root. On 2026-12-12, two sat in `app/`: `browser-tests.setup.ts` and `service-tests.global-setup.ts`. An earlier version of this sidecar said the entry points a tool runs sat outside the covered folders, which those two didn't.
- **Our own layers exempt themselves:** `src/sync/`, `src/services/` and `app/api/_*/**/*`. The session's call on #377, on 2026-12-12, from [Composition roots](composition-roots.md#the-strict-import-rule)' rule, which reaches only code below a root: the layers aren't below one, and the older `moduleBoundaries` entries already say what each may import. A route's own folder, such as `app/api/mcp/_mcp-route/`, doesn't match `app/api/_*/`, so it is covered.
- **Three more entries stop an exempt file from passing the layers on.** Each closes a way the first review of #377 found, on 2026-12-12:
  - **Only a root, a test or a story imports a root,** the owner's decision on [#377](https://github.com/DetweilerRyan/split/pull/377#issuecomment-7643881005): "Only roots import a root". A root here is a route, page, layout or `*.root.tsx`. Without it, a component named `X.root.tsx` could re-export `src/sync/`, and a root could export a helper built on it for components to use. `app/RoomApp.tsx`, which lazy-loads `RoomView.root`, became `app/RoomApp.root.tsx`, since it's part of the wiring. Setup files are covered by the same entry, the session's call, beyond the owner's decision: only those roots, tests and stories may import one, and a setup file may import no root. Allowing setup files to import a root would have needed another exemption nothing uses.
  - **Only a root, by name, and stories import a slots module:** a route, page, layout or `*.root.tsx`. React's rule already said only a root and stories. Which roots count was the session's call on #377, after its second review, on 2026-12-12, so every document and the config say the same.
  - **Only a test or a story imports a test or a story,** the session's call on #377. A story or test may import the layers, so app code importing one could reach them. It was cheap: on 2026-12-12 nothing imported a test or a story.
- **On 2026-12-12, its tests** refused, for `src/sync/` and `src/services/`, a parent path, type-only, a re-export, a dynamic `import()`, the `@/` alias and a path back up through a folder, from `app/`, and an import from `src/components/` and `src/hooks/`.
  - For a module under `app/api/_<name>/`, they refused the same ways from a route's own folder, and from a non-root file beside `route.ts`, but not the alias, which maps only to `src/`. Outside `app/api/`, the older rule refuses those too.
  - They refused a barrel in `src/lib/`, `src/data/`, `src/polyfills/`, `src/env.ts`, `src/` itself and `app/_shared/`.
  - They refused look-alike names: `.rooted.tsx`, `root.tsx`, `.root.ts`, `pages.tsx`, `route.tsx`, `slots.tsx`, `.slots.ts`, `.tests.ts`, `stories.tsx`, `setup.ts`, `.setups.ts`, `.setup.tsx`, and a folder named `app/api_x/`. From 2026-12-12 they also refused `mypage.tsx`, `mylayout.tsx`, `myroute.ts`, and a `page.tsx`, `layout.tsx`, `route.ts`, `.root.tsx` or `.slots.tsx` in `src/`, importing our own layers, and the same root look-alikes importing a root or a slots module. After the fourth review, they also refused `Evil.test.leak.ts` and a `.js` file under `app/` importing our own layers, so widening the tests' exemption to `**/*.test.*` or narrowing the covered files to `.{ts,tsx}` fails a test, as checked by hand on 2026-12-12.
  - They allowed the roots, setup files, a slots module, tests, stories and helpers, the layers importing themselves, and `e2e/`. They allowed a page importing a root, a root lazy-loading one, a page importing a slots module, a test importing a page and a test importing a story.
  - For a root, they refused a component re-exporting a `.root.tsx` that re-exports `src/sync/`, and a hook, a slots module and a helper importing a root's helper. They also refused a page, a layout, a route and each kind of setup file imported by a file that isn't a root.
  - For the slots module, they refused the container, another slots module, `src/components/`, a test, a helper and a `.stories.ts` file. For tests and stories, they refused a component, a hook and a helper importing one.
  - They refused a component importing `app/x/page.tsx/evil.ts`. rev-dep matches a name against folders too, so a file in a folder named like a page counts as a page in every rule, which "What it doesn't check" says.
  - Checked by hand on 2026-12-12, after the third review of #377: widening the route, page, layout or `.root.tsx` name in the exemptions, the root importers or the slots importers, to any folder (`**/page.tsx`) or a prefix (`app/**/*page.tsx`, `**/*layout.tsx`), and widening the `.slots.tsx` exemption to any folder, each fails a test, 19 changes in all. Before those tests, each passed.
  - Checked by hand on 2026-12-12: narrowing the service modules' glob or the covered folders, dropping any of the three importer entries or the setup files' or the layers' exemption, widening a root's, a route's, the service modules' or the stories' name, or ignoring type imports, each fails a test.
- **The `src/components/` import in "leaves files outside the ruled folders free" moved to `e2e/`,** on 2026-12-12, since `src/components/` is now covered.

### Only its own folder imports an `internal/` file

- **A script checks it, `scripts/check-internal-folders.ts`,** from the importers `rev-dep imported-by` lists. It finds each `internal/` folder in `src/` itself, so the rule holds for a new one from its first commit.
  - **Option not taken: rev-dep's `restrictedDirectImportersDetection`,** which checks the other rules on importers. Its globs can't say "the folder this file is in", so each `internal/` folder would need an entry, and one without an entry would pass unchecked. On rev-dep 3.3.0 on 2027-01-02, one entry for `src/**/internal/**` that allowed `src/**` refused an importer in `app/`, and passed one in a sibling folder. A `$1`, a `{name}` and a `../**` in `allowImporters` each passed both.
  - **Option not taken: oxlint's `no-restricted-imports`, with a pattern.** It worked when tried on 2027-01-02. But each of the four overrides that set the rule needed a copy. A later override without one would drop it.
  - **Option not taken: a rule in `scripts/lint/`.** It would work out again where an import lands, which rev-dep already does.
  - **Cost:** it starts rev-dep once for each file, which took 0.6 s in all for eight files on 2027-01-02.
  - **Reopen when:** rev-dep's globs can name the importer's own folder.
- **It covers `src/` alone,** where the convention is.

### Package bans per layer are oxlint's

- **rev-dep can't say which npm packages a folder uses** (see the known gap below), so #94 asked for an oxlint `no-restricted-imports` override for `src/domain/`. On 2026-11-24, `src/services/` got a second one, for the "nothing UI or sync" that described the owner's choice of "New src/services/" ([decisions](https://github.com/DetweilerRyan/split/issues/94#issuecomment-7122174375)).
- **String matching is right here,** unlike for oxCrap's folder rule: a package specifier names the package, so there's no `../` for it to misjudge.
- **A `regex` per layer, not a gitignore-style `group`.** Tried on oxlint 1.91.0 on 2026-11-24:
  - **A group's `y-*` also matched the relative path `./y-axis`,** which would ban a file named that way.
  - **`y-*` and `@liveblocks/*` missed subpaths** such as `y-protocols/awareness` and `@liveblocks/client/internal`, so each needed a second `/**` pattern.
  - **The regex `^(…)(/.*)?$`** matches each package and its subpaths, and nothing relative.
- **On 2026-11-24, [`oxlintrc.real.test.ts`](../../oxlintrc.real.test.ts) tested the overrides** with the real oxlint: each banned package and subpath, a type-only import, `export … from`, `export * from` and a dynamic `import()` failed, and look-alike names and relative paths passed. An override's `files` globs match paths relative to the config, so the test copied the config into its throwaway project and linked `scripts/lint/` for the repository's plugin. Dropping a package or the JSX rule from the config failed it.
- **From 2026-11-24, JSX was refused in `src/domain/`,** by `react/jsx-filename-extension` with no allowed extensions. JSX imports `react/jsx-runtime` with no import statement, so the package ban alone let a `.tsx` file with JSX through, as the review of #94's third pull request found. Chosen over failing on any `.tsx` file: rev-dep has no rule for a file's existence, and a check in the lint script would be one more script; the oxlint rule keys on the JSX itself.

### Which packages each override keeps out

- **`src/domain/`:** from 2026-11-24, UI, Yjs, the sync providers and browser storage, which [code layout's sidecar](code-layout.meta.md#srcdomain-may-import-srcutils-and-plain-libraries) says the layer is free of. From 2026-12-14, `yjs` itself is allowed in `src/domain/room/`, for the room document's layout, as [#401 decided](code-layout.meta.md#srcdomainroom-may-import-yjs-but-no-provider); the `y-*` providers and Liveblocks stay out.
  - **The list goes past #94's,** which named `react`, `yjs`, `y-*`, `@liveblocks/*` and `lucide-react`. On 2026-11-24, `react-dom` and `next` were kept out as UI, and browser-storage packages the repository didn't use (`idb`, `idb-keyval`, `localforage`, `dexie`) so that one can't arrive under `src/domain/` unnoticed. They were added in #94's third pull request without the owner's input, as the reversible default: dropping a name loosens nothing else.
  - **Server packages were kept out too, on 2026-11-24:** `@vercel/functions`, `mcp-handler`, `@modelcontextprotocol/*` and `dialog-closedby-polyfill` serve the MCP route or patch the browser, so they aren't plain libraries. Added in the review of #94's third pull request.
    - **`dialog-closedby-polyfill` left the list on 2026-12-13,** when #393 removed the package, as the owner chose ([decision](https://github.com/DetweilerRyan/split/pull/393#issuecomment-7677287340)).
- **`src/services/`:** from 2026-11-24, nothing UI or sync, as the owner's choice of `src/services/` was described ([code layout's sidecar](code-layout.meta.md#srcservices-for-code-at-the-edge)).
  - **Packages:** on 2026-11-24, React, Next, `lucide-react`, Yjs, the `y-*` providers and Liveblocks were kept out of `src/services/`. Browser storage stayed allowed, since on 2026-11-24 `exchangeRates.ts` cached rates in IndexedDB.
  - **From 2026-11-24, `next/server` was kept out with the rest of `next`.** A service is called from the browser: on 2026-11-28, `RoomViewRoot` passed `exchangeRates.ts`'s `getExchangeRate` to the room's receipt editor. And `next/server` is the framework's server runtime, so it would tie a service to Next and to the server. The rule's single `next` entry banned it without a list of Next's subpaths.

- **`app/`:** from 2026-12-10, Yjs, the `y-*` providers and Liveblocks, as the owner decided on [#336](https://github.com/DetweilerRyan/split/issues/336).
  - **Why:** a component that imports a sync library learns its states, as `RoomSnapshot`'s `connection` and `peers` had until #316, on 2026-12-10. `src/sync/` translates them, as [Naming](naming.md#a-domain-states-name) says.
  - **`app/api/` was left out:** it's the server's adapter, and on 2026-12-10 called Liveblocks' REST client from `@liveblocks/node`.
  - **Tests were left out,** on 2026-12-10, by `**/*.test.*`, since a component's browser test may build a `Y.Doc` for the store it renders with.
  - **The smallest rule:** one more override, as #316's work proposed, rather than a rev-dep rule, which can't see packages. On 2026-12-10, UI, storage and server packages stayed allowed, since `app/` is where the UI and the roots live.

### rev-dep checks the rules

- **The rule first ran as an oxlint override** in `.oxlintrc.json`, from #64, on 2026-11-23: `import/no-relative-parent-imports` and a `no-restricted-imports` pattern for `@/**`.
  - **It matched import strings, not where an import landed,** so it banned `../` even within oxCrap's folder.
  - **That got in the way of oxCrap's features:** the owner wanted `steps/` and `screenplay/` folders, as in `e2e/`, and steps would import `../screenplay/`.
- **The owner turned down patching around that,** and asked for a purpose-built tool ([feedback](https://github.com/DetweilerRyan/split/pull/66#issuecomment-7104488494)): "i think there's probably a purpose built dependency direction tool that will be easy to configure and quick to run."
  - **Turned down:** widening the oxlint override to allow `../` only to a certain depth.
  - **Turned down:** a `package.json` in `scripts/oxcrap/` with subpath imports. The owner liked a package file there, "but not for this reason".
- **Three tools were tried on 2026-11-23,** in a scratch folder outside the repository, against the same three violations: an import of `src/`, an import of another script, and the `@/` alias.

  |                           | rev-dep 3.3.0                                          | dependency-cruiser 18.9.0                                                    | fallow 3.47.0                                           |
  | :------------------------ | :----------------------------------------------------- | :--------------------------------------------------------------------------- | :------------------------------------------------------ |
  | Caught all three          | Yes, each import listed                                | Yes, but an aliased and a relative import of the same file are reported once | Not tried: its README documents no boundary rule syntax |
  | Rule needed               | One allowlist entry                                    | Two: the boundary, and one against unresolvable imports                      |                                                         |
  | Time                      | 2 ms on the scratch project, 5 ms on this repository   | 0.39 s on the scratch project                                                |                                                         |
  | Installs                  | One Go binary per platform, no JavaScript dependencies | About 18 dependencies                                                        | One Rust binary                                         |
  | npm downloads, last month | 571 thousand                                           | 36 million                                                                   | 10.5 million                                            |

- **The owner approved rev-dep:** "approved, add rev-dep on #66 with the steps layout" ([#66](https://github.com/DetweilerRyan/split/pull/66)).
  - **Dependency checks:** on 2026-11-23, it was pinned exactly at 3.3.0, published 2026-10-14. It has no install scripts: its binaries are optional platform packages from the npm registry, so the kit's network policy needs no new host.
  - **Releases:** 77 since 2020, counted on 2026-11-23.

### How it runs

- **`--list-all-issues`:** without it, rev-dep 3.3.0 lists at most five issues per check, so a test that counts them can pass with some unlisted.
- **`--lint-config-rules orphan-file-globs,orphan-module-globs,overlapping-globs`,** added on 2026-11-23, fails on a pattern that matches nothing. Without it, moving `scripts/oxcrap/` would have left a rule that checked no files and passed.
  - **Its fourth rule, trailing commas, was left out on 2026-11-23.** oxfmt adds trailing commas to `.jsonc` files, and rev-dep flags them as redundant, so the two tools would disagree on every format.
  - **On 2026-11-23, `--list-all-issues` and `--lint-config-rules` were in `npm run lint`,** so the check the procedure describes is the one CI runs.
- **`unresolvedImportsDetection`, with `reportNonLiteralImports`:** an independent review found imports that escaped the boundary rule because rev-dep couldn't resolve them: an absolute path, a `file://` URL, an import through a symlinked folder, and `import(variable)`. From 2026-11-23, they failed.
  - **On 2026-11-23, it covered the whole repository,** which had no unresolved imports when it was turned on.
  - **rev-dep 3.3.0 resolves an npm package only when `package.json` declares it,** so an undeclared package fails too.
- **On 2026-11-23, [`rev-dep.config.real.test.ts`](../../rev-dep.config.real.test.ts) ran the real rev-dep with the real config.** It replaced `oxlintrc.real.test.ts`, the oxlint override's test. The review checked it fails when the rule is removed, widened or narrowed.

## Known gaps

- **Asset imports, such as JSON.** rev-dep 3.3.0 treats assets as resolvable and doesn't check where they land, and no setting changes that.
  - **This is a regression:** on 2026-11-23, the oxlint override caught `import p from '../../package.json' with { type: 'json' }`.
  - **It hasn't mattered in practice.** Checked in the code on 2026-12-11: oxCrap's only JSON import was its own `./configuration_schema.json`.
  - **It holds for every asset import form, re-tested on 3.3.0:** JSON with and without `with { type: 'json' }`, `require`, a dynamic `import()`, and CSS. `rev-dep debug get-tree-for-cwd` resolves them to the right file but labels them `AssetModule`, and the boundary check skips them. Its README doesn't say so. No one had reported it upstream.
  - **The owner accepted the gap:** "i accept the gap. don't report the issue" ([decision](https://github.com/DetweilerRyan/split/pull/66#issuecomment-7105283194)). Two alternatives had been offered: a narrow oxlint pattern for `../**/*.json`, which brings back string matching, or asking rev-dep upstream for asset boundaries.
- **`import.meta.resolve()`, `/// <reference path>`, and a symlink to a single file,** found by the same review. None is a normal import.
- **Browser storage through `globalThis` or `self` in `src/domain/`, closed on 2026-12-09.** `localStorage`, `sessionStorage` and `indexedDB` are globals, which the package ban couldn't see. From [#116](https://github.com/DetweilerRyan/split/issues/116), on 2026-11-24, `no-restricted-globals` in the domain override refused them, with the browser's other globals and its timers.
  - **`globalThis`, `self` and `window` were refused themselves** in `app/` and `src/` from [#299](https://github.com/DetweilerRyan/split/issues/299), on 2026-12-09. A last `src/domain/` override kept that ban on the domain's tests, as [the code design principles' sidecar](code-design-principles.meta.md#the-lint-rule) says.
- **On 2026-11-24, a `.tsx` file in `src/domain/` without JSX passed.** It can't reach React without an import the ban refuses.
- **An npm package that's declared but isn't meant to be used.** rev-dep checks that a package resolves, not which packages a folder may use. On 2026-11-24, the oxlint overrides covered this for `src/domain/` and `src/services/` only, and only for the packages they name. From 2026-12-16, rev-dep's `restrictedImportsDetection` covered the Fontsource packages everywhere.
- **Our own layers passed on through a file outside `app/` and `src/`,** such as a module under `scripts/` or `e2e/` that re-exports `src/sync/`, found on 2026-12-12. The rules check direct imports only, and cover only `app/` and `src/`. A root that re-exported the layers to code below it was closed the same day by the rule that only roots import a root. React's rule that a root is its container's only caller isn't checked: another root may import it.
- **rev-dep 3.3.0 has no binary for Windows on ARM,** so on 2026-12-11 `npm run lint` couldn't run there.

## Options not taken

- **The oxlint override,** used first. It matched strings, banned `../` within the folder, and couldn't tell where an import landed.
- **[dependency-cruiser](https://github.com/sverweij/dependency-cruiser):** the most used. It resolves imports too, but needed two rules, took 0.39 s against rev-dep's 2 ms on the same scratch project, and brings about 18 dependencies.
- **TypeScript's `rootDir`,** in a `tsconfig.json` of oxCrap's own: checked for #64, when the rule was first added. It caught the same imports, but needs a second typecheck command, and reports per imported file rather than per import.
- **[eslint-plugin-boundaries](https://github.com/javierbrea/eslint-plugin-boundaries):** it needs ESLint, which this repository didn't use on 2026-11-23.
- **oxlint-plugin-boundaries:** third-party and young, and it matches files by path rather than resolving imports.
- **A `package.json` in `scripts/oxcrap/` with subpath imports** (`#screenplay/*`): turned down for this purpose.
- **A separate pull request for the rule,** off `main` with #64 stacked on it: `scripts/oxcrap/` existed only on #64's branch, so the rule would have enforced nothing until #64 merged.

## What would reopen this

- **A rule that must cover JSON or other assets,** or rev-dep starting to check them: revisit the gap above.
- **A layer that must ban a package rev-dep could check,** if rev-dep gains per-folder package rules: the oxlint overrides could move into `.rev-dep.config.jsonc`.
- **Server-only code a second route needs,** such as a service the scheduled job in #236 also calls: `app/api/` may import it across routes, but a shared folder of its own would need a rule.
- **rev-dep stalling,** or a platform it has no binary for becoming one the repository needs: dependency-cruiser is the fallback.
