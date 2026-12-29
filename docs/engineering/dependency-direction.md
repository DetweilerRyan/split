# Dependency direction

Some code in this repository may import only from certain places. [rev-dep](https://github.com/jayu/rev-dep) checks those rules, from [`.rev-dep.config.jsonc`](../../.rev-dep.config.jsonc). It resolves each import, through `../`, `.ts` extensions and tsconfig aliases such as `@/`, and checks the file it lands on.

## The rules

| Rule                                         | Files               | May import                                                                                                   |
| :------------------------------------------- | :------------------ | :----------------------------------------------------------------------------------------------------------- |
| `oxcrap-self-contained`                      | `scripts/oxcrap/**` | `scripts/oxcrap/**`, Node built-ins, and npm packages declared in `package.json`                             |
| `domain-imports-domain-and-utils`            | `src/domain/**`     | `src/domain/**`, `src/utils/**`, and npm packages except those `.oxlintrc.json` keeps out                    |
| `utils-imports-utils`                        | `src/utils/**`      | `src/utils/**` and npm packages                                                                              |
| `services-imports-services-domain-and-utils` | `src/services/**`   | `src/services/**`, `src/domain/**`, `src/utils/**`, and npm packages except those `.oxlintrc.json` keeps out |
| `sync-imports-sync-domain-and-utils`         | `src/sync/**`       | `src/sync/**`, `src/domain/**`, `src/utils/**`, and npm packages                                             |
| `convex-imports-convex-domain-and-utils`     | `convex/**`         | `convex/**`, `src/domain/**`, `src/utils/**`, and npm packages                                               |

**Only `app/api/` may import a file under `app/api/`,** so [server-only code](code-layout.md#where-a-module-goes) can't reach a browser bundle. rev-dep's `restrictedDirectImportersDetection` checks it, and reports a breach under `Restricted Direct Importers Issues`.

**Only `scripts/oxcrap/` may import a file under `scripts/oxcrap/`,** so oxCrap stays a tool of its own, sharing no code with the rest of the repository. The same detection checks it. Wrong: a test outside oxCrap imports a helper from oxCrap's tests, because the two helpers read alike.

**Only Vitest tests (`.test.` files), [stories](stories.md) (`.stories.tsx` files) and other `.testing` files may import a [test helper](testing/testing-conventions.md#which-project-a-test-belongs-in),** a file whose name holds `.testing.`, so test-only code can't reach the app. The same detection checks it.

**Only motion tests (`.motion.browser.test.` files) and other `.motion.testing` files may import a [motion helper](testing/testing-conventions.md#which-project-a-test-belongs-in),** a file whose name ends in `.motion.testing.ts` or `.motion.testing.tsx`, since it only works on real motion or real time, which only a motion test has. A motion helper is a test helper too, so both rules hold. The same detection checks it. Wrong: a browser test imports a drawer's `drawerScrollEnds()` from `Drawer.motion.testing.ts`, and waits out a smooth scroll on real time, which a browser test on simulated time doesn't have.

**Only `e2e/` and the root `playwright.config.ts` may import a file under `e2e/`,** so the end-to-end suite stays its own, as [Code layout](code-layout.md#imports) says. The same detection checks it. Wrong: a service test imports the dev server's key from `e2e/`.

**Only the root `playwright.config.ts`, a `*.global-setup.ts` and another file in `test-environment/` may import a file under `test-environment/`,** the services the test suites run against. A suite's root hands its tests what they need, as [Code layout](code-layout.md#imports) says. The same detection checks it. `scripts/prepare-sandbox.sh` reads it in a `node -e` string, which rev-dep doesn't see. Wrong: a script re-exports the dev server's key, and app code imports the script.

Two more rules stop a suite's root passing `test-environment/` on, each checked by the same detection:

- **Only a test may import a `*.global-setup.ts`.** Vitest loads it by path. Wrong: a route imports the dev server's key, which a global setup re-exports.
- **Nothing may import the root `playwright.config.ts`,** whose config holds the addresses the tests' servers run at. Playwright loads it by path. A `playwright.config.ts` below the root isn't covered. Wrong: a route imports `playwright.config.ts` to read the data service's address from `webServer`'s `env`.

**Below a composition root, nothing may import our own layers,** types included, as [Composition roots](composition-roots.md#the-strict-import-rule) says. They are `src/sync/`, `src/services/` and every module under `app/api/_<name>/`. The same detection checks every file in `app/` and `src/`, with `denyImporters`, so no other folder there can pass them on. It exempts files by name alone:

- [the app's roots](composition-roots.md#the-strict-import-rule), by their names under `app/`;
- a setup file, `*.setup.ts` or `*.global-setup.ts`, which [Next.js](nextjs.md#composition-roots) also counts as a root;
- a container's `*.slots.tsx` under `app/`;
- Vitest tests, stories and test helpers;
- the files of our own layers themselves.

Three more rules stop an exempt file from passing our own layers on, each checked by the same detection:

- **Only one of the app's roots, a test or a story may import one of the app's roots or a `*.setup.ts`.** A setup file may import neither.
- **Only one of the app's roots or a story may import a `*.slots.tsx`,** as [React](react.md#containers) says.
- **Only a test or a story may import a test or a story.** A test helper's rule is above.

**No file but `app/packagedFonts.ts` may import a Fontsource package (`@fontsource/*`),** directly or through another file, so the app's fonts stay behind one module, as [Choosing and adding dependencies](dependencies.md#after-approval) asks. rev-dep's `restrictedImportsDetection` checks JavaScript and TypeScript imports only, and reports a breach under `Restricted Imports Issues`. [What it doesn't check](#what-it-doesnt-check) names the gap. Wrong: a component imports a Fontsource weight of its own, so no one list holds the faces the app loads.

**Only the folder that holds an `internal/` folder in `src/` may import a file in it,** so a module's [private files](code-layout.md#where-a-module-goes) stay its own. That folder's tests, and whatever is in its subfolders, may too. [`scripts/check-internal-folders.ts`](../../scripts/check-internal-folders.ts) checks it, from the importers rev-dep finds, and covers a new `internal/` folder with no entry to add. Wrong: a `Drawer` in `src/components/ui/drawer/` imports `@/components/ui/date-picker/internal/monthGrid`.

The `src/` rules are the layers in [Code layout](code-layout.md). For `src/domain/` and `src/services/`, an override in [`.oxlintrc.json`](../../.oxlintrc.json) keeps out the npm packages those layers may not use, which rev-dep can't check. For `src/domain/` that includes the data service's packages, `convex` and `@convex-dev/*`: the app may import them, since that's where the code generated in `convex/_generated/` is used. A rule over every folder keeps its React client, `convex/react`, and its components, `@convex-dev/<name>`, to composition roots, tests and `convex/`, as [Convex](convex.md#calling-a-function-from-the-app) says. Another keeps Yjs and Liveblocks out of `app/`, except `app/api/` and tests. Only an adapter may name them, as [Composition roots](composition-roots.md#our-own-layers-and-libraries) says. A `src/` override refuses a `../` import, as [Code layout](code-layout.md#imports) says, with oxlint's `import/no-relative-parent-imports`. The `src/domain/` override also refuses JSX, since JSX imports React without an import statement. oxlint reports a breach as `eslint(no-restricted-imports)`, `import(no-relative-parent-imports)` or `react(jsx-filename-extension)`. A last `src/domain/` override refuses every global only a composition root may name, in its tests and test helpers too, for [_core and shell_](code-design-principles.md#1-core-and-shell-keep-essential-logic-apart-from-the-machinery-around-it). Each error says what to do instead, except `import(no-relative-parent-imports)`, whose own help doesn't apply; [When it fails](#when-it-fails) says what to do.

Every import in the repository must also resolve. An import rev-dep can't resolve fails, because no rule could check it. That includes an absolute path, a `file://` URL, `import(variable)`, and an npm package `package.json` doesn't declare.

## Running it

`npm run lint` runs it, as a [definition-of-done check](../../AGENTS.md#definition-of-done). To run only this check:

```bash
npx rev-dep config run --list-all-issues --lint-config-rules orphan-file-globs,orphan-module-globs,overlapping-globs
```

- **`--list-all-issues`** lists every issue, not only the first five.
- **`--lint-config-rules`** fails the run when a rule's pattern matches no files or overlaps another. It names only the pattern rules, not rev-dep's trailing-comma rule.

## When it fails

- **`Restricted Direct Importers Issues`:** a file outside `app/api/` imports one inside it. Move the code both need out of `app/api/`, into the layer [Code layout](code-layout.md) gives it.
- **`Restricted Direct Importers Issues` naming a file in `scripts/oxcrap/`:** a file outside oxCrap imports it. Write what the code needs beside it, as [_earned complexity_](code-design-principles.md#4-earned-complexity-pay-for-complexity-only-when-a-use-needs-it) allows.
- **`Restricted Direct Importers Issues` naming a `.testing` file:** a file that isn't a Vitest test, a story or another helper imports a test helper. Move what the code needs into the module, or into a module of its own.
- **`Restricted Direct Importers Issues` naming a `.motion.testing` file:** a file that isn't a motion test or another motion helper imports a motion helper. Move the test to its module's motion file, as [motion testing](testing/motion-testing.md#when-to-write-one) says, or wait for what the page does on simulated time instead.
- **`Restricted Direct Importers Issues` naming a file in `src/sync/`, `src/services/` or `app/api/_<name>/`:** code below a composition root imports one of our own layers. Declare what it needs in its own terms, and have the root pass it in, as [Composition roots](composition-roots.md#the-strict-import-rule) says. Never add the file to the rule's exemptions.
- **`Restricted Direct Importers Issues` naming a file in `e2e/`:** a file outside the end-to-end suite imports it. Move what both need to `test-environment/`, if it's about a service the tests run against.
- **`Restricted Direct Importers Issues` naming a file in `test-environment/`:** a test or other module imports it. Have the suite's root pass the test what it needs, as [Code layout](code-layout.md#imports) says.
- **`Restricted Direct Importers Issues` naming a `*.global-setup.ts`:** a file that isn't a test imports it. Take what the code needs from elsewhere: a global setup is for Vitest alone.
- **`Restricted Direct Importers Issues` naming `playwright.config.ts`:** a file imports the end-to-end suite's root. Have the config pass what the code needs through `use`, as [Code layout](code-layout.md#imports) says.
- **`Restricted Direct Importers Issues` naming a root or a setup file,** such as a `.root.tsx` or a `page.tsx`: a file that isn't one of the app's roots, a test or a story imports it. Have the root pass the code what it needs instead.
- **`Restricted Direct Importers Issues` naming a `.slots.tsx` file:** a file other than one of the app's roots or a story imports it. Take what the code needs from the root instead.
- **`Restricted Direct Importers Issues` naming a test or a story:** a file that isn't one imports it. Move what both need into a module of its own, or a test helper.
- **`Restricted Imports Issues` naming an `@fontsource/` package:** a file other than `app/packagedFonts.ts` imports it. Add the face to `app/packagedFonts.ts` instead.
- **`is private to`, naming a file in an `internal/` folder:** a file outside the folder that holds it imports it. Import that folder's entry module instead. If the entry module doesn't give what the code needs, decide whether it should.
- **`Module Boundary Issues` with `(NOT ALLOWED)`:** a file imports from outside what its rule allows. Change the import: move the code it needs inside the folder, or pass it in as a parameter. Changing what the rule allows changes the rule, so follow [Adding or changing a rule](#adding-or-changing-a-rule).
- **`import(no-relative-parent-imports)` in `src/`:** the file imports from a parent folder. Import the module through `@/`, such as `@/domain/<subject>/<module>`, as [Code layout](code-layout.md#imports) says. The rule's own help, to move the file or make a package, doesn't apply.
- **`eslint(no-restricted-imports)` in `src/domain/` or `src/services/`:** the file imports a package its layer keeps out. Move the code that needs the package to a layer that may use it, as [Code layout](code-layout.md) says.
- **`eslint(no-restricted-imports)` in `app/`:** the file imports Yjs or Liveblocks, or, below a composition root, the data service's React client or one of its components. Below a composition root, the root passes in what it needs, as [Composition roots](composition-roots.md) says. The root takes it from `src/sync/`, in the domain's words, as [Naming](naming.md#a-domain-states-name) says. Add to `src/sync/` when it has nothing to give.
- **`react(jsx-filename-extension)` in `src/domain/`:** the file holds JSX, which is UI. Move it beside the component that renders it.
- **`Unresolved Imports`:** fix the import so it resolves. Use a relative path or a declared package, not an absolute path or a computed `import()`.
- **`Config lint` errors:** a rule's pattern matches no files, usually after a folder moved. Update the pattern in `.rev-dep.config.jsonc`.
- **`Config lint` errors after the last `.testing` file goes:** the test-helper rule's pattern matches nothing. Remove that rule from `.rev-dep.config.jsonc`, with its tests, and add it back with the next helper. Also update the sentences that describe it, here and in [testing conventions](testing/testing-conventions.md#which-project-a-test-belongs-in). Do the same for the motion-helper rule after the last `.motion.testing` file or the last motion test goes.

## What it doesn't check

- **A JSON or other asset import.** rev-dep doesn't check where an asset import lands, so `import p from '../../package.json' with { type: 'json' }` passes a rule it breaks. A stylesheet or a JSON file in an `internal/` folder isn't checked either.
- **An import in a shell string,** such as the `import()` `scripts/prepare-sandbox.sh` passes to `node -e`.
- **A file read with `new URL('../…', import.meta.url)`,** `import.meta.resolve()` or a `/// <reference path>`, none of which is an import it follows.
- **A symlink to a file or a directory,** which counts as inside the folder it sits in.
- **A `../` path in `src/` passed as a string,** such as `vi.mock('../x')`. It isn't an import, so `import/no-relative-parent-imports` doesn't see it.
- **A `src/` import that reaches a parent folder after its first segment,** such as `./x/../../b` or `@/../x`, which `import/no-relative-parent-imports` passes.
- **Our own layers passed on through a file outside `app/` and `src/`,** such as a module under `scripts/` or `e2e/` that re-exports `src/sync/` for code below a root to import. The rules check only who imports a file directly, and cover only `app/` and `src/`.
- **A file in a folder named like an exempt file,** such as `app/x/page.tsx/evil.ts`. rev-dep matches each name against folders too, so the file counts as a page in every rule: it may import our own layers, and only what may import a page may import it.
- **That a root is its container's only caller,** as [React](react.md#containers) asks. The rules check who imports a root, not who renders the container.
- **Which npm packages a folder uses,** as long as `package.json` declares them. The `.oxlintrc.json` overrides above check that for `src/domain/`, `src/services/` and `app/`. rev-dep's `@fontsource/*` rule checks one family of packages in every file.
- **A Fontsource file named anywhere but a JavaScript or TypeScript import,** such as a CSS `@import` or `url()`, a `<link>`, or any other string path. rev-dep reads no CSS and no strings.

A type handed on with no import would get past these rules too. [`ambient/no-global-declarations`](../../scripts/lint/ambient.readme.md) and `tsconfig.json`'s `"moduleDetection": "force"` close each such route; the rule's README says which closes what, and what neither checks.

## Adding or changing a rule

1. **Add or change a `moduleBoundaries` entry** in `.rev-dep.config.jsonc`: a `name`, the files it covers as `pattern`, and what they may import as `allow`, with `deny` for exceptions.
2. **Test it in [`rev-dep.config.real.test.ts`](../../rev-dep.config.real.test.ts).** Add one import the rule must refuse for each way out: a parent folder, type-only, re-export, dynamic `import()`, an alias, and a path that goes back up through a folder. Then add one import it must allow. That file runs the real rev-dep with the real config on throwaway files.
3. **Add the rule to the table above,** and its reasons to the sidecar.
4. **Run `npm run lint`** on the repository, so the rule's pattern matches real files.

To change which packages `src/domain/`, `src/services/` or `app/` keeps out, edit that folder's `regex` in `.oxlintrc.json`'s `overrides`. Add each package to the lists in [`oxlintrc.real.test.ts`](../../oxlintrc.real.test.ts), which runs the real oxlint with the real config on throwaway files, and a look-alike name it must still allow when the pattern could catch one.

## Changing this document

The reasons for these rules, the tools compared, and the options not taken are in [dependency-direction.meta.md](dependency-direction.meta.md). Read it only when changing or questioning a rule here.
