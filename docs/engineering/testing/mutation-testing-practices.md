# Mutation testing practices

## What mutation testing is

Mutation testing makes small changes to code, such as flipping `<` to `<=` or deleting a statement, and runs the tests against each one. A change no test fails on is a _surviving mutant_. It marks code the tests run but don't check. Here, [Stryker](https://stryker-mutator.io/docs/stryker-js/introduction/) runs it for oxCrap (`scripts/oxcrap/`) and [the shared document](#the-shared-document) only, apart from `npm run test:mutation:property-only`, in [Without the property tests](#without-the-property-tests). Stryker runs only locally: it's in neither CI nor the Stop hook.

## What it runs

- **The code:** oxCrap's, as [`stryker.config.json`](../../../stryker.config.json)'s `mutate` sets.
- **The tests:** the tooling unit and property tests, from [`vitest.tooling.config.ts`](../../../vitest.tooling.config.ts); per mutant, Stryker runs only those that reach it. A mutant in module-level code, which runs when its module loads, runs every test. No `.real.test.ts`, no `.real.property.test.ts` and no feature contract runs, so code only those reach shows as "no coverage", not as surviving.

## Running it

| Command                         | What it does                                                                                                                      |
| :------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------- |
| `npm run test:mutation:changed` | Mutates only the lines of `scripts/oxcrap/` changed since the merge base with `origin/main`, and lists survivors.                 |
| `npm run test:mutation`         | Mutates all of oxCrap again. When oxCrap hasn't changed on the branch, it also refreshes the baseline other worktrees start from. |

- **Each worktree keeps an incremental results file,** in git's folder (`git rev-parse --git-path stryker/incremental.json`). It's never committed.
  - **A full run** starts from no results, tests every mutant, and writes the file.
  - **A changed-lines run** reuses its results for mutants whose code and tests haven't changed, and doesn't write it back.
- **A worktree without one starts its changed-lines runs from the baseline:** `stryker/baseline.json` in the folder `git rev-parse --git-common-dir` names, which every worktree shares. A full run writes it when oxCrap hasn't changed on the branch, so it describes `main`'s oxCrap.
- **Run a full run on a branch that hasn't changed oxCrap** at any of these times:
  - after a pull request that changed oxCrap merges;
  - after `npm install`;
  - when a change to a shared helper or a dependency should be retested.

  Incremental mode only notices changes to mutated files and test files.

- **A run scoring below `thresholds.break`** in [`stryker.config.json`](../../../stryker.config.json) exits non-zero.
  - **When a full run on `main`'s oxCrap scores higher,** raise `break` to that score rounded down, in the pull request that raised it.
  - **Raise it no higher than 99,** even when a run scores 100.
  - **Lower it only with the owner's approval.**
- **The report** is in `reports/mutation/mutation.html`, and Stryker's working copy is in `.stryker-tmp/`. Both are gitignored. Leave `.stryker-tmp/` out of any Vitest config.

### The shared document

Run `npm run test:mutation:merge` after changing [`sharedDocument.ts`](../../../src/utils/sharedDocument.readme.md), its private parts or its test kit. It mutates the module and its parts, and runs only their own tests, as [`stryker.merge.config.json`](../../../stryker.merge.config.json) sets. It takes about 5 minutes, and exits non-zero below that file's `thresholds.break`.

- **List the survivors** from its output, which shows each one's change.
- **Add a test for each survivor that changes what the module does.** Leave the others.

## Without the property tests

To find the mutants [property testing's rule on property-only mutants](property-testing.md#writing-one) asks about:

1. **Run `npm run test:mutation:property-only -- <module path>`.** It runs Stryker on the module with and without its property tests, and lists the mutants only the first run killed.
2. **Check each listed mutant by hand,** since Stryker leaves out `.real.test.ts` files:
   - **Make its change in the source.**
   - **Run `npm run test:examples -- <module path>`.**
   - **Put the code back.**
3. **If that check exits 1, add no [example test](testing-conventions.md#which-project-a-test-belongs-in) for the mutant.** Otherwise, apply [property testing's rule on property-only mutants](property-testing.md#writing-one).

## When oxCrap's code changes

1. **Run it once, after the [definition of done](../../../AGENTS.md#definition-of-done) passes.** It's expensive. Don't run it in the middle of a change, or to probe. The runs of `npm run test:mutation:property-only` that step 4 can call for are the one exception.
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
