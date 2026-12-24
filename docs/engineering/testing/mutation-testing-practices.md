# Mutation testing practices

## What mutation testing is

Mutation testing makes small changes to code, such as flipping `<` to `<=` or deleting a statement, and runs the tests against each one. A change no test fails on is a _surviving mutant_. It marks code the tests run but don't check. Here, [Stryker](https://stryker-mutator.io/docs/stryker-js/introduction/) runs it for the scopes [below](#what-it-runs) and [the shared document](#the-shared-document) only, apart from `npm run test:mutation:property-only`, in [Without the property tests](#without-the-property-tests). Stryker runs only locally, and only when someone [chooses to run it](testing-conventions.md#runs-to-make-only-by-hand).

## What it runs

Each **scope** has its own Stryker config, threshold, report and results:

| Scope         | Code and threshold: the config's `mutate` and `thresholds.break`                      | Tests it runs                                                                                                               | Report, in `reports/mutation/` | Results, in git's folder |
| :------------ | :------------------------------------------------------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------- | :----------------------------- | :----------------------- |
| oxCrap        | [`stryker.config.json`](../../../stryker.config.json)                                 | The tooling unit and property tests, from [`vitest.tooling.config.ts`](../../../vitest.tooling.config.ts)                   | `mutation.html`                | `stryker/`               |
| The Stop hook | [`scripts/stop-hook/stryker.config.ts`](../../../scripts/stop-hook/stryker.config.ts) | Its unit and real tests, from [`vitest.mutation.config.ts`](../../../scripts/stop-hook/vitest.mutation.config.ts) beside it | `stop-hook/mutation.html`      | `stryker/stop-hook/`     |

- **Per mutant, Stryker runs only the tests that reach it.** A mutant in module-level code, which runs when its module loads, runs every test.
- **Code only other tests reach shows as "no coverage",** not as surviving. For oxCrap, those are its `.real.test.ts` and `.real.property.test.ts` files and its feature contract.
- **A mutant is active only in the test's own process,** never in a program the test starts. A test that only starts a program reaches no mutant, so test a module by importing it. Never count a mutant only such a test could catch as killed, or as equivalent.

## Running it

| Command                           | What it does                                                                                                |
| :-------------------------------- | :---------------------------------------------------------------------------------------------------------- |
| `npm run test:mutation:changed`   | Mutates only the lines of every scope changed since the merge base with `origin/main`, and lists survivors. |
| `npm run test:mutation`           | Mutates all of oxCrap again.                                                                                |
| `npm run test:mutation:stop-hook` | Mutates all of the Stop hook again.                                                                         |

- **Each worktree keeps an incremental results file for each scope,** `incremental.json` in [the scope's results folder](#what-it-runs), which `git rev-parse --git-path <folder>` names. It's never committed.
  - **A full run** starts from no results, tests every mutant, and writes the file.
  - **A changed-lines run** reuses its results for mutants whose code and tests haven't changed, and doesn't write it back.
- **A worktree without one starts its changed-lines runs from the baseline:** `baseline.json` in the same folder under the one `git rev-parse --git-common-dir` names, which every worktree shares. A full run writes it when the scope hasn't changed on the branch, so it describes `main`'s code.
- **Expect the baseline to be missing or stale,** since nothing refreshes it routinely. With neither file, a changed-lines run tests every mutant on the changed lines, which only takes longer.
- **Before you trust reused results, consider what they can't show.** Incremental mode only notices changes to mutated files and test files. So make the scope's full run first when either of these has changed since the file was written:
  - an installed package;
  - a helper the scope's tests or code share with other code.
- **To refresh the baseline, make a scope's full run on a branch that hasn't changed the scope.**

- **A run scoring below the scope's `thresholds.break`** exits non-zero.
  - **When a full run on `main`'s code scores higher,** raise `break` to that score rounded down, in the pull request that raised it.
  - **Raise it no higher than 99,** even when a run scores 100.
  - **Lower it only with the owner's approval.**
- **Run a mutant of the Stop hook, even one made by hand, only through the commands in this document.** The hook deletes old folders from the system's temporary folder, and runs git, so a mutant could delete anything there, or change the checkout's index. These commands run its tests with a setup file that keeps both in a temporary folder of each test file's own.
- **The reports** and Stryker's working copy, `.stryker-tmp/`, are gitignored. Leave `.stryker-tmp/` out of any Vitest config.

### The shared document

`npm run test:mutation:merge` mutates every module of [the shared document](../../../src/utils/shared-document/sharedDocument.readme.md)'s folder, and runs only that folder's tests, as [`stryker.config.json`](../../../src/utils/shared-document/stryker.config.json) in its folder sets, with the tests [`vitest.mutation.config.ts`](../../../src/utils/shared-document/vitest.mutation.config.ts) beside it names. It takes about 80 minutes from nothing, and exits non-zero below that file's `thresholds.break`.

- **Run it again with `-- --incremental --incrementalFile <a copy of the last run's reports/mutation/merge.json>`** after a small change. It tests only the bugs that the change, or a changed test, could affect, which is most of them when a generated test changed.

- **List the survivors** from its output, which shows each one's change.
- **Add a test for each survivor that changes what the module does.** Leave the others.

## Without the property tests

To find the mutants [property testing's rule on property-only mutants](property-testing.md#writing-one) asks about:

1. **Run `npm run test:mutation:property-only -- <module path>`.** It runs Stryker on the module with and without its property tests, and lists the mutants only the first run killed.
2. **Check each listed mutant by hand,** since the script leaves out `.real.test.ts` files:
   - **Make its change in the source.**
   - **Run `npm run test:examples -- <module path>`.**
   - **Put the code back.**
3. **If that check exits 1, add no [example test](testing-conventions.md#which-project-a-test-belongs-in) for the mutant.** Otherwise, apply [property testing's rule on property-only mutants](property-testing.md#writing-one).

## When you make a run

1. **Run it once, on finished code.** It's expensive. The runs of `npm run test:mutation:property-only` that step 4 can call for are the one exception.
2. **Take each survivor in turn:**
   - **Add a test with an assertion that fails on that mutant,** as [testing conventions](testing-conventions.md) and [tooling testing](tooling-testing.md) say. Make it a [property test](property-testing.md#when-to-write-one) where property testing says one is called for.
   - **If it's in a guard for a case that can't happen, delete the guard:** restructure so the type proves the value is there. Keep the guard only when a library's type forces it.
   - **Or propose it as equivalent:** a change that can't alter what the code does. Mark it with `// Stryker disable next-line <mutator>: <reason>`, saying why no test could fail on it.

   Never weaken, edit away or delete an existing test to kill a mutant.

3. **Stop after four rounds** of adding tests and running the changed lines again. Report what still survives in the pull request, rather than keep going.
4. **Then apply [property testing's rule on property-only mutants](property-testing.md#writing-one).**
5. **A second judge confirms each proposed equivalent mutant:** a fresh-context reviewer subagent, as in [reviewing work](../../delivery/reviewing-work.md), or the owner. The author of the tests mustn't be the only judge. List each one in the pull request; a disable comment stays only if the reviewer agrees.

## A surviving mutant of a text

This applies to a survivor anywhere in the repository: a mutant of a message, a description, a path or a storage key.

- **Test the text when something relies on it,** such as:
  - a person;
  - an agent calling the MCP tool;
  - data a device stored under it;
  - a developer told which of several checks refused.
- **Delete a message nothing reads,** or one that tells no more than zod's default.

## Changing this document

The reasons for these rules, the measurements and the research behind them are in [mutation-testing-practices.meta.md](mutation-testing-practices.meta.md). Read it only when changing or questioning a rule here.
