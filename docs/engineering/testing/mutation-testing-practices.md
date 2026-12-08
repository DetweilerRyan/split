# Mutation testing practices

## What mutation testing is

Mutation testing makes small changes to code, such as flipping `<` to `<=` or deleting a statement, and runs the tests against each one. A change no test fails on is a _surviving mutant_. It marks code the tests run but don't check. Here, [Stryker](https://stryker-mutator.io/docs/stryker-js/introduction/) runs it for oxCrap (`scripts/oxcrap/`) only, apart from the throwaway runs in [Without the property tests](#without-the-property-tests). Stryker runs only locally: it's in neither CI nor the Stop hook.

## What it runs

- **The code:** oxCrap's, as [`stryker.config.json`](../../../stryker.config.json)'s `mutate` sets.
- **The tests:** the tooling unit and property tests, from [`vitest.tooling.config.ts`](../../../vitest.tooling.config.ts); per mutant, Stryker runs only those that reach it. No `.real.test.ts`, no `.real.property.test.ts` and no feature contract runs, so code only those reach shows as "no coverage", not as surviving.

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

- **A run scoring below `thresholds.break`** in [`stryker.config.json`](../../../stryker.config.json) exits non-zero. When a full run on `main`'s oxCrap scores higher, raise `break` to that score rounded down, in the pull request that raised it. Lower it only with the owner's approval.
- **The report** is in `reports/mutation/mutation.html`, and Stryker's working copy is in `.stryker-tmp/`. Both are gitignored. Leave `.stryker-tmp/` out of any Vitest config.

### Without the property tests

To find the mutants [property testing's rule on property-only mutants](property-testing.md#writing-one) asks about, run Stryker twice on the module, with and without its property tests. Each run needs throwaway configs:

1. **Write a Vitest config for each run,** with no `projects`.
   - **For the run with the property tests,** include the module's example and property tests.
   - **For the run without them,** include only its example tests.
   - **Leave out its `.real.test.ts` files from both.**
2. **Take each config's alias, plugins and `setupFiles` from the config the module's tests run in:** `vitest.config.ts`'s `unit` project for the app, or `vitest.tooling.config.ts` for `scripts/`.
3. **Copy `stryker.config.json` for each run.** Set its `mutate` to the module, and its `vitest.configFile` to that run's Vitest config.
4. **Set `thresholds.break` to `null` in each copy.** Otherwise a run scoring below it exits 1, after its report.
5. **Run each copy** with `npx stryker run <copy>`.
6. **Compare the survived and no-coverage mutants each run prints.** Take each mutant that only the run without the property tests lists.
7. **Check each of those mutants by hand before adding an example test:**
   - **Make its change in the source by hand.**
   - **Run the [hand-mutant command](property-testing.md#writing-one),** which also runs `.real.test.ts`.
   - **Put the code back.**
   - **If a test failed, add no example test for it.** Otherwise, apply [property testing's rule on property-only mutants](property-testing.md#writing-one).
8. **Commit none of the configs.**

## When oxCrap's code changes

1. **Run it once, after the [definition of done](../../../AGENTS.md#definition-of-done) passes.** It's expensive. Don't run it in the middle of a change, or to probe. Step 4's two runs, with and without the property tests, are the one exception.
2. **Take each survivor in turn:**
   - **Add a test with an assertion that fails on that mutant,** as [testing conventions](testing-conventions.md) and [tooling testing](tooling-testing.md) say. Make it a [property test](property-testing.md#when-to-write-one) where property testing says one is called for.
   - **If it's in a guard for a case that can't happen, delete the guard:** restructure so the type proves the value is there. Keep the guard only when a library's type forces it.
   - **Or propose it as equivalent:** a change that can't alter what the code does. Mark it with `// Stryker disable next-line <mutator>: <reason>`, saying why no test could fail on it.

   Never weaken, edit away or delete an existing test to kill a mutant.

3. **Stop after four rounds** of adding tests and running the changed lines again. Report what still survives in the pull request, rather than keep going.
4. **Then apply [property testing's rule on property-only mutants](property-testing.md#writing-one).**
5. **A second judge confirms each proposed equivalent mutant:** a fresh-context reviewer subagent, as in [reviewing work](../workflow/reviewing-work.md), or the owner. The author of the tests mustn't be the only judge. List each one in the pull request; a disable comment stays only if the reviewer agrees.

## Changing this document

The reasons for these rules, the measurements and the research behind them are in [mutation-testing-practices.meta.md](mutation-testing-practices.meta.md). Read it only when changing or questioning a rule here.
