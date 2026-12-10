# Dependency direction: reasons and sources

Why [dependency direction](dependency-direction.md) works the way it does, where its rules came from, and what was rejected. Read this only when changing or questioning a rule there.

## Decisions

### oxCrap imports nothing from outside its folder

- **The owner asked for the rule** "that oxcrap must not import anything from outside it's own folder", and chose to add it to #64 ([choice](https://github.com/DetweilerRyan/split/pull/64#issuecomment-7085786799)).
- **Why:** so oxCrap can be lifted out into a project of its own ([its README](../../scripts/oxcrap/README.md)).
- **Node built-ins and npm packages stay allowed.** They aren't repository files. oxCrap needs `node:fs` and its four packages, such as `oxc-parser`.

### The `src/` layers

- **Asked for on [#94](https://github.com/DetweilerRyan/split/issues/94),** to keep the import direction one way between the layers in [code layout](code-layout.md). Why the layers are as they are, with the owner's words, is in [its sidecar](code-layout.meta.md), including why `src/sync/` isn't allowed `src/services/`.
- **`domain-imports-domain-and-utils` and `utils-imports-utils` are the names #94 gave.** The services and sync rules follow the same pattern.
- **`utils-imports-utils`** keeps domain logic from creeping back into `src/utils/` through a helper that imports it (#94).
- **The UI folders have no rule:** they may import every layer.
- **The sync layer may no longer import `src/env.ts`,** since #299's third pull request. The rule was `sync-imports-sync-domain-utils-and-env`, and is now `sync-imports-sync-domain-and-utils`.
  - **Why it was allowed:** the owner put the app's environment in `src/env.ts` on [#221](https://github.com/DetweilerRyan/split/pull/221#issuecomment-7334178620), and the sync providers read it.
  - **Why it went:** nothing in `src/sync/` has read the environment since #306. The room's root parses it, and passes the Liveblocks server in. The owner removed the unused allowance in [review round 1 of #312](https://github.com/DetweilerRyan/split/pull/312#issuecomment-7564605708).
- **Each test throwaway project holds one file per ruled folder,** because `--lint-config-rules` fails a rule whose pattern matches nothing. A test per folder checks that a missing folder fails.
- **It also holds a file in every other folder a rule's `allow` could be widened to,** such as `src/data/` and `app/`, and each boundary test asserts the config lint passed. A widened rule then fails on the import it lets through, not on a glob matching nothing. Checked in #94's review by widening the domain rule to `src/server/**/*`: only the boundary assertion for `src/server/guard.ts` failed. #240 deleted `src/server/`, so the tests no longer hold a file there.

### Only `app/api/` imports `app/api/`

- **The owner's decision on [#239](https://github.com/DetweilerRyan/split/pull/239#issuecomment-7364101050),** with the server-only exception in [code layout's sidecar](code-layout.meta.md#server-only-code-beside-its-route).
- **`restrictedDirectImportersDetection`, not a module boundary:** a boundary limits what a folder imports, and this limits who imports a folder. A boundary would need a pattern for every folder outside `app/api/`, and `app/**` overlaps it.
- **Direct imports only.** A file that imports something which in turn imports `app/api/` passes. Nothing outside `app/api/` may import it at all, so there's no chain to follow.
- **Its tests** refuse a parent path, type-only, a re-export, a dynamic `import()`, a path back up through a folder, a look-alike folder (`app/apis/`), `src/` and `scripts/`. They allow `app/api/` importing itself across its folders.

### Only Vitest tests, test helpers and stories import a test helper

- **The owner's decision on [#283](https://github.com/DetweilerRyan/split/pull/283#issuecomment-7539738634),** with the convention's reasons in [testing conventions' sidecar](testing/testing-conventions.meta.md#projects-and-file-names).
- **A second `restrictedDirectImportersDetection` entry.** rev-dep 3.3.0 takes an array of them. The importers allowed are `**/*.test.{ts,tsx}` and `**/*.testing.*`, so every kind of Vitest test, such as `.browser.test.tsx`, counts.
- **End-to-end tests are refused.** A Playwright spec or step file drives the running app, not a module, so it has no use for a module's helper.
- **`**/*.testing.*` covers every extension,** so a `.testing.mts` or `.testing.js` helper can't slip past a rule written for `.ts` and `.tsx`. Not taken: one glob per extension, since `--lint-config-rules` fails each glob that matches nothing, and no `.tsx` helper exists yet.
- **With no helper left, lint fails.** The rule's own glob then matches nothing. That is on purpose: like the other rules, it can't quietly stop applying. The fix, removing the rule until the next helper, is under "When it fails" in the rule document. Not taken: a placeholder helper kept only to match the glob.
- **Its tests** refuse a parent path, type-only, a re-export, a dynamic `import()`, the `@/` alias and a path back up through a folder. They also refuse a `.tsx` file in `app/`, and the look-alike names `.tests.ts` and `test.ts`.
  - They also refuse a helper and a file importing it in each folder of the throwaway layout: `scripts/`, `app/api/`, `src/sync/`, `src/services/`, `src/utils/` and `src/hooks/`. In `e2e/`, they refuse a `.steps.ts` and a `.spec.ts` file. They refuse a `.testing.tsx` helper under `app/`, and `.testing.mts` and `.testing.js` helpers.
  - They allow unit, property, real and browser tests, and a `.testing.tsx` helper, from other folders.
  - The throwaway project holds a helper and a test, so the glob-matches-nothing test covers this rule too. It also holds a file in `e2e/`, so a rule widened to `e2e/` fails on the import it lets through.
  - Checked by hand in #283's review. Widening the importers with any of those folders or `app/`, or narrowing the files to `src/**`, `.ts`, or `.ts` and `.tsx`, each fails a test.
- **Stories may import a helper too,** since [#305](https://github.com/DetweilerRyan/split/issues/305): a story gives the component fakes for what its composition root would pass, and builds them as tests do. The pattern is `**/*.stories.tsx`, the only story file name [Stories](stories.md) allows, so a `.stories.ts` look-alike is refused. The tests refuse it, and a file named `stories.tsx`, and allow a story under `app/`.

### Package bans per layer are oxlint's

- **rev-dep can't say which npm packages a folder uses** (see the known gap below), so #94 asked for an oxlint `no-restricted-imports` override for `src/domain/`. `src/services/` got a second one, for the "nothing UI or sync" that described the owner's choice of "New src/services/" ([decisions](https://github.com/DetweilerRyan/split/issues/94#issuecomment-7122174375)).
- **String matching is right here,** unlike for oxCrap's folder rule: a package specifier names the package, so there's no `../` for it to misjudge.
- **A `regex` per layer, not a gitignore-style `group`.** Tried on oxlint 1.91.0 on 2026-11-24:
  - **A group's `y-*` also matched the relative path `./y-axis`,** which would ban a file named that way.
  - **`y-*` and `@liveblocks/*` missed subpaths** such as `y-protocols/awareness` and `@liveblocks/client/internal`, so each needed a second `/**` pattern.
  - **The regex `^(…)(/.*)?$`** matches each package and its subpaths, and nothing relative.
- **[`oxlintrc.real.test.ts`](../../oxlintrc.real.test.ts) tests the overrides** with the real oxlint: each banned package and subpath, a type-only import, `export … from`, `export * from` and a dynamic `import()` fail, and look-alike names and relative paths pass. An override's `files` globs match paths relative to the config, so the test copies the config into its throwaway project and links `scripts/lint/` for the repository's plugin. Dropping a package or the JSX rule from the config fails it.
- **JSX is refused in `src/domain/`,** by `react/jsx-filename-extension` with no allowed extensions. JSX imports `react/jsx-runtime` with no import statement, so the package ban alone let a `.tsx` file with JSX through, as the review of #94's third pull request found. Chosen over failing on any `.tsx` file: rev-dep has no rule for a file's existence, and a check in the lint script would be one more script; the oxlint rule keys on the JSX itself.

### Which packages each override keeps out

- **`src/domain/`:** UI, Yjs, the sync providers and browser storage, which [code layout's sidecar](code-layout.meta.md#srcdomain-may-import-srcutils-and-plain-libraries) says the layer is free of.
  - **The list goes past #94's,** which named `react`, `yjs`, `y-*`, `@liveblocks/*` and `lucide-react`. `react-dom` and `next` are kept out as UI, and browser-storage packages the repository doesn't use today (`idb`, `idb-keyval`, `localforage`, `dexie`) so that one can't arrive under `src/domain/` unnoticed. They were added in #94's third pull request without the owner's input, as the reversible default: dropping a name loosens nothing else.
  - **Server packages are kept out too:** `@vercel/functions`, `mcp-handler`, `@modelcontextprotocol/*` and `dialog-closedby-polyfill` serve the MCP route or patch the browser, so they aren't plain libraries. Added in the review of #94's third pull request.
- **`src/services/`:** nothing UI or sync, as the owner's choice of `src/services/` was described ([code layout's sidecar](code-layout.meta.md#srcservices-for-code-at-the-edge)).
  - **Packages:** React, Next, `lucide-react`, Yjs, the `y-*` providers and Liveblocks are kept out of `src/services/`. Browser storage stays allowed, since `exchangeRates.ts` caches rates in IndexedDB.
  - **`next/server` is kept out with the rest of `next`.** A service is called from the browser, as `RoomViewRoot` passes `exchangeRates.ts`'s `getExchangeRate` to the room's receipt editor, and `next/server` is the framework's server runtime, so it would tie a service to Next and to the server. The rule's single `next` entry bans it without a list of Next's subpaths.

- **`app/`:** Yjs, the `y-*` providers and Liveblocks, as the owner decided on [#336](https://github.com/DetweilerRyan/split/issues/336) on 2026-12-10.
  - **Why:** a component that imports a sync library learns its states, as `RoomSnapshot`'s `connection` and `peers` had in #316. `src/sync/` translates them, as [Naming](naming.md#a-domain-states-name) says.
  - **`app/api/` is left out:** it's the server's adapter, and calls Liveblocks' REST client from `@liveblocks/node`.
  - **Tests are left out,** by `**/*.test.*`, since a component's browser test may build a `Y.Doc` for the store it renders with.
  - **The smallest rule:** one more override, as #316's work proposed, rather than a rev-dep rule, which can't see packages. UI, storage and server packages stay allowed, since `app/` is where the UI and the roots live.

### rev-dep checks the rules

- **The rule first ran as an oxlint override** in `.oxlintrc.json`, from #64: `import/no-relative-parent-imports` and a `no-restricted-imports` pattern for `@/**`.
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
  - **Dependency checks:** it's pinned exactly at 3.3.0, published 2026-10-14. It has no install scripts: its binaries are optional platform packages from the npm registry, so the kit's network policy needs no new host.
  - **Releases:** 77 since 2020.

### How it runs

- **`--list-all-issues`:** without it, rev-dep lists at most five issues per check, so a test that counts them can pass with some unlisted.
- **`--lint-config-rules orphan-file-globs,orphan-module-globs,overlapping-globs`** fails on a pattern that matches nothing. Without it, moving `scripts/oxcrap/` would leave a rule that checks no files and passes.
  - **Its fourth rule, trailing commas, is left out.** oxfmt adds trailing commas to `.jsonc` files, and rev-dep flags them as redundant, so the two tools would disagree on every format.
  - **`--list-all-issues` and `--lint-config-rules` are in `npm run lint`,** so the check the procedure describes is the one CI runs.
- **`unresolvedImportsDetection`, with `reportNonLiteralImports`:** an independent review found imports that escaped the boundary rule because rev-dep couldn't resolve them: an absolute path, a `file://` URL, an import through a symlinked folder, and `import(variable)`. They now fail.
  - **It covers the whole repository,** which had no unresolved imports when it was turned on.
  - **rev-dep resolves an npm package only when `package.json` declares it,** so an undeclared package fails too.
- **[`rev-dep.config.real.test.ts`](../../rev-dep.config.real.test.ts) runs the real rev-dep with the real config.** It replaced `oxlintrc.real.test.ts`, the oxlint override's test. The review checked it fails when the rule is removed, widened or narrowed.

## Known gaps

- **Asset imports, such as JSON.** rev-dep 3.3.0 treats assets as resolvable and doesn't check where they land, and no setting changes that.
  - **This is a regression:** the oxlint override caught `import p from '../../package.json' with { type: 'json' }`.
  - **Today it doesn't matter in practice:** oxCrap's only JSON import is its own `./configuration_schema.json`.
  - **It holds for every asset import form, re-tested on 3.3.0:** JSON with and without `with { type: 'json' }`, `require`, a dynamic `import()`, and CSS. `rev-dep debug get-tree-for-cwd` resolves them to the right file but labels them `AssetModule`, and the boundary check skips them. Its README doesn't say so. No one had reported it upstream.
  - **The owner accepted the gap:** "i accept the gap. don't report the issue" ([decision](https://github.com/DetweilerRyan/split/pull/66#issuecomment-7105283194)). Two alternatives had been offered: a narrow oxlint pattern for `../**/*.json`, which brings back string matching, or asking rev-dep upstream for asset boundaries.
- **`import.meta.resolve()`, `/// <reference path>`, and a symlink to a single file,** found by the same review. None is a normal import.
- **Browser storage through `globalThis` or `self` isn't banned in `src/domain/`.** `localStorage`, `sessionStorage` and `indexedDB` are globals, which the package ban couldn't see. Since [#116](https://github.com/DetweilerRyan/split/issues/116), `no-restricted-globals` in the domain override refuses them, with the browser's other globals and its timers, but not read as `globalThis.localStorage`. Why `globalThis` itself isn't banned is in [the code design principles' sidecar](code-design-principles.meta.md#what-the-checks-dont-catch).
  - **Closed by [#299](https://github.com/DetweilerRyan/split/issues/299),** which refuses `globalThis`, `self` and `window` themselves in `app/` and `src/`. A last `src/domain/` override keeps that ban on the domain's tests, as [the code design principles' sidecar](code-design-principles.meta.md#the-lint-rule) says.
- **A `.tsx` file in `src/domain/` without JSX passes.** It can't reach React without an import the ban refuses.
- **An npm package that's declared but isn't meant to be used.** rev-dep checks that a package resolves, not which packages a folder may use. The oxlint overrides cover this for `src/domain/` and `src/services/` only, and only for the packages they name.
- **No binary for Windows on ARM,** so `npm run lint` can't run there.

## Options not taken

- **The oxlint override,** used first. It matched strings, banned `../` within the folder, and couldn't tell where an import landed.
- **[dependency-cruiser](https://github.com/sverweij/dependency-cruiser):** the most used. It resolves imports too, but needed two rules, took 0.39 s against rev-dep's 2 ms on the same scratch project, and brings about 18 dependencies.
- **TypeScript's `rootDir`,** in a `tsconfig.json` of oxCrap's own: checked for #64. It caught the same imports, but needs a second typecheck command, and reports per imported file rather than per import.
- **[eslint-plugin-boundaries](https://github.com/javierbrea/eslint-plugin-boundaries):** it needs ESLint, which this repository doesn't use.
- **oxlint-plugin-boundaries:** third-party and young, and it matches files by path rather than resolving imports.
- **A `package.json` in `scripts/oxcrap/` with subpath imports** (`#screenplay/*`): turned down for this purpose.
- **A separate pull request for the rule,** off `main` with #64 stacked on it: `scripts/oxcrap/` existed only on #64's branch, so the rule would have enforced nothing until #64 merged.

## What would reopen this

- **A rule that must cover JSON or other assets,** or rev-dep starting to check them: revisit the gap above.
- **A layer that must ban a package rev-dep could check,** if rev-dep gains per-folder package rules: the oxlint overrides could move into `.rev-dep.config.jsonc`.
- **Server-only code a second route needs,** such as a service the cron job in #236 also calls: `app/api/` may import it across routes today, but a shared folder of its own would need a rule.
- **rev-dep stalling,** or a platform it has no binary for becoming one the repository needs: dependency-cruiser is the fallback.
