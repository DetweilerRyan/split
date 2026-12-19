# property-only-mutants.ts: reasons and sources

Why [`property-only-mutants.ts`](property-only-mutants.ts) works as it does. Read this only when changing or questioning the script. Running it needs nothing from this file; [mutation testing practices](../docs/engineering/testing/mutation-testing-practices.md#without-the-property-tests) says when to run it.

Each description of the script below is as [#261](https://github.com/DetweilerRyan/split/pull/261) left it on 2026-12-08, except where a bullet gives a later date.

## Why a script

- **The owner asked for one** on [#261](https://github.com/DetweilerRyan/split/pull/261#discussion_r4844910305), on 2026-12-08: "this is a lot of steps, anyway to simply them? maybe add a new npm script or compose/decompose the existing npm scripts to make this easier". The steps it replaces had grown to eight in "Without the property tests", each found by an independent review of #261 to be needed.
- **Beside `mutation.ts`, not a flag on it:** `mutation.ts` runs oxCrap's committed config with incremental results and a shared baseline. This runs any one module, with throwaway configs and no incremental file. The two share nothing but the Stryker binary.
- **Its throwaway configs are a stopgap.** On 2026-12-11, Stryker still covered only oxCrap, until [#85](https://github.com/DetweilerRyan/split/issues/85) extends it to the app. #85 is to give a committed way to run Stryker on the example tests alone, which would replace them.

## The configs it writes

- **Copied from `stryker.config.json`,** changing only `mutate`, the Vitest config, the reports and `thresholds.break`. The second independent review of #261 ran the manual steps as first written, on 2026-12-08:
  - **A config of only `testRunner`, `mutate` and `vitest.configFile` crashed** with `ts.parseConfigFileTextToJson is not a function`. That's the tsconfig step that `tsconfigFile` skips, as [mutation testing practices' sidecar](../docs/engineering/testing/mutation-testing-practices.meta.md#decisions) says.
  - **Without `ignorePatterns`,** Stryker copies `.claude/`, every worktree included, into its sandbox.
  - **`thresholds.break` of 99 made a run exit 1** below it, after printing its report. The script sets it to `null`, since a low score is what it looks for.
- **Each Vitest config imports the config the module's tests run in,** and takes its alias, plugins and setup files: the `unit` project's for the app, and `vitest.tooling.config.ts` for `scripts/`. A config written from scratch lacked the `@` alias most app modules import, the same review found. Importing keeps them from drifting.
- **The Stop hook's modules take its mutation config instead,** from 2026-12-19, and so does `npm run test:examples`. The hook deletes old folders from the system's temporary folder, so a mutant could delete other sessions' files. That config's setup file gives each test file a temporary folder of its own ([#481](https://github.com/DetweilerRyan/split/issues/481)).
- **No `projects`:** Stryker's Vitest runner can't choose a project, as mutation testing practices' sidecar says.
- **In a folder at the root, `.property-only-mutants-*`,** which `.gitignore` lists. Stryker runs Vitest in a copy of the repository, so the configs must be among the files it copies. It leaves out `/reports`, `.stryker-tmp` and `node_modules`, as `@stryker-mutator/core` 10.1.1's `ProjectReader` shows, so the configs can't go there. The script deletes the folder when it finishes, failed or not.
  - **Ctrl-C deletes it too.** Without a handler, `SIGINT` would end the script before its `finally` ran, and leave the folder behind; the eighth review found this. The handler lets the interrupted Stryker run fail, so the folder goes, and the script exits 1, as for any failed run. It can't exit 130: Stryker catches `SIGINT` and exits 1 itself, and Node doesn't run a signal handler before a synchronous script ends. Checked on 2026-12-08 by sending `SIGINT` to the script's process group partway through a run.

- **From [#306](https://github.com/DetweilerRyan/split/pull/306), merged on 2026-12-09, every path it wrote into a config was made literal,** for `mutate` and for Vitest's `include`, both of which read globs ([#310](https://github.com/DetweilerRyan/split/issues/310), which #299's second pull request found). A module under `app/r/[room]/` read `[room]` as a character class, matched no file, and mutated nothing.
  - **Each glob character goes in a class of its own,** such as `[[]`. A backslash, the usual escape, doesn't survive: Stryker's `FileMatcher` turns every backslash into a slash before minimatch reads the pattern (`@stryker-mutator/core` 10.1.1). A mutation range doesn't help either, since Stryker still matches its path as a glob.
  - **The characters escaped are those both readers need:** `[ ] * ? ( ) { } | +`. Vitest's `include` goes to picomatch, which treats `|` and `+` as special where minimatch doesn't. Round 3's review fuzzed it and found paths such as `}+/m.ts` that picomatch missed ([comment](https://github.com/DetweilerRyan/split/pull/306#issuecomment-7563620482)). `!`, `@`, `^` and `$` stay as they are: in a class, `!` or `^` negates it, and escaping `$` and `^` broke minimatch in the fuzz. Each of the four is special only at a glob's start or before `(`, which is escaped, and a path from the root starts with `app/`, `src/` or `scripts/`.
  - **`property-only-mutants.property.test.ts` checks both readers** on generated paths: Node's `path.matchesGlob`, which vendors minimatch, and picomatch, loaded as Vitest resolves it, so the test needs no dependency of its own. A fuzz of a million paths found no disagreement before the property was written.
  - **A comma with a brace can't be escaped,** since minimatch expands braces before it reads a class, wherever the braces are, across folders included. So the script refuses a path with both, with exit status 2. On 2026-12-11, no path in the repository had one.
  - **`npm run test:examples` needed no change:** it passes test files to `vitest run` as filters, which Vitest matches as text, not as globs. `npm run test:mutation` mutates only oxCrap, whose paths hold no glob characters.

## The tests each run includes

- **The module's `<module>.test.ts(x)`, and its `<module>.property.test.ts` in the first run only.**
- **No `.real.test.ts`:** a real test usually runs programs in processes of their own, where no mutant is active. Some import their module too, as `scripts/oxcrap/functions.real.test.ts` imports `parse`. The third independent review of #261 ran Stryker on `scripts/lint/functional` with `functional.real.test.ts`, which spawns oxlint; its JSON report listed none of that file's tests. So the script leaves every real test to `npm run test:examples`, which runs them against a mutant applied by hand.
- **No `.browser.test.ts`:** whether Stryker's Vitest runner can drive Vitest's browser mode is open on #85.
- **No `.service.test.ts`:** a service test needs Docker and a local copy of its service, which only `npm run test:service` starts.
- **Only the module's own tests,** as the owner chose for the rule ([recorded](https://github.com/DetweilerRyan/split/pull/261#issuecomment-7524524793)).

## Comparing the runs

- **It compares the two JSON reports,** each written to its own file under `reports/mutation/property-only/`. A mutant is listed when the first run killed it, or timed it out, and the second didn't.
  - **The manual steps compared what each run printed instead.** Stryker's clear-text reporter, in 10.1.1, prints only survived and no-coverage mutants, and both runs wrote the same report file. The third review found this. A script can read both reports, so it does.
  - **A mutant is matched across the runs by its file, where it starts and ends, its mutator and its whole replacement.** That's the key Stryker's own incremental mode uses, in `incremental-differ.ts`. Both runs instrument the same source, so the keys agree.
    - **The first version matched on the start alone, and a replacement cut to 57 characters.** The eighth independent review of #261 found that nested `&&` chains give several mutants with one start and different ends: `scripts/oxcrap/tables.ts` had 13 such keys. A killed twin then hid a property-only mutant. The printed line still cut a long replacement short, but from then on showed the end too.
- **Exit status 0 whatever it finds.** It's a report for the next step, not a check. On 2026-12-11, nothing in CI ran it. 1 means Stryker failed, and 2 a module it can't check.

## What would reopen this

- **#85 landing,** which gives the app a committed Stryker config that can leave the property tests out.
- **Stryker's Vitest runner driving browser mode,** which would let browser tests count.
