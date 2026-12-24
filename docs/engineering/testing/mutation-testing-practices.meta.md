# Mutation testing practices: reasons and sources

Why [mutation testing](mutation-testing-practices.md) works the way it does here. Read this only when changing or questioning a rule there. The decisions were made on [#77](https://github.com/DetweilerRyan/split/issues/77), which holds the full research.

## Why

- **Coverage measures what tests run, not what they check,** and CRAP rewards coverage. #63's research found this is where agents' tests most often fall short. The [Thoughtworks Technology Radar](https://www.thoughtworks.com/radar/techniques/mutation-testing) (April 2026) warns that "high coverage percentages can mask logically hollow tests or generated code that has never been meaningfully asserted". #162 dropped a citation of SpecBench here: it's about reward hacking, and makes no claim about coverage.
- **[agentpatterns.ai](https://agentpatterns.ai/verification/mutation-testing-quality-gate/):** "Coverage proves a line ran; mutation testing proves the suite would notice a regression."
- **It automates what this repository did by hand.** The property-test guidance says to break the code and confirm the property fails. On #71 and #75, that was done every time.

## Decisions

- **oxCrap first:** on 2026-11-23, its tests were fast and ran in Node, its modules were mostly pure functions, and every CRAP score depended on it.
- **Local only, for now.** The owner said: "let's hold off on adding mutation testing to CI for now and focus on using it locally". [agentpatterns.ai](https://agentpatterns.ai/verification/mutation-testing-quality-gate/) says that "without learned operator selection or incremental analysis, mutation testing belongs nightly or post-merge — not on the merge path." From 2026-11-23, the changed-lines run was this repository's selective mutation.
- **Unit and property tests only.** The owner said: "no real.test should be covered by mutation tests". On 2026-11-23, the feature contract couldn't be used anyway: it ran oxCrap as a separate process. From that day, CRAP's coverage left out the same tests ([#78](https://github.com/DetweilerRyan/split/pull/78)).
- **The incremental file isn't committed.**
  - **Why:** it's rewritten on every run and keyed to file contents, so committed it would show in most diffs, conflict between branches, and describe whichever branch last ran it.
  - **Instead:** on 2026-11-23, each worktree kept its own in git's folder, seeded from a baseline in the folder all worktrees share. Reusing results from other code is safe, because incremental mode compares contents and re-tests what changed.
  - **A changed-lines run works on a scratch copy,** as built on 2026-11-23, because Stryker writes back only the mutants a run tests. An independent review found the first version's changed run replaced the worktree's 1,429 results with its own 4.
  - **The baseline is refreshed by a full run on any branch that hasn't changed oxCrap,** as built on 2026-11-23, not only on `main`, because agents work in worktrees and rarely on `main`. Such a branch's oxCrap is `main`'s.
  - **Checked on 10.1.1:**
    - `incrementalFile` is the option's name.
    - `--incremental` works with `--mutate`: a second run of the same lines reused all 27 of its mutants' results. Incremental mode came in the pull request [stryker-js#3609](https://github.com/stryker-mutator/stryker-js/pull/3609).
    - `--mutate` takes line ranges such as `grade.ts:20-40`.
- **The agent procedure limits what a run costs, and who judges its survivors:**
  - **Only when someone judges it worthwhile,** for the reason in [testing conventions' sidecar](testing-conventions.meta.md#runs-made-only-by-hand).
  - **Run it once, last.** [Staged evidence gates](https://agentpatterns.ai/verification/staged-evidence-gates-program-repair/) order checks cheapest first, and [execution budgeting](https://agentpatterns.ai/verification/execution-budgeting-program-repair/) suggests telling an agent a run is "expensive; use sparingly".
  - **Stop after four rounds.** MUTGEN ([arXiv 2506.02954](https://arxiv.org/abs/2506.02954)) reports that mutation scores "tend to converge after the fourth iteration". agentpatterns.ai's summary, "plateaus around four iterations", is its own wording. Further loops "start exercising equivalent mutants the filter missed".
  - **A second judge for equivalence.** The page says "raw mutation output runs at >50% survival rate on rigorous test suites", and advises "a different model, a learned classifier, or human review for equivalence". Meta's ACH ([arXiv 2501.12862](https://arxiv.org/abs/2501.12862)) raised its judge's precision from 0.79 to 0.95 with preprocessing.
- **`oxcrap.ts` isn't mutated.** On 2026-11-24, it only gave `run.ts` and `files.ts` the real file system and the process, so no unit test reached it, and its 16 mutants could only ever show as "no coverage". The feature contract checked it end to end. The owner chose "Unit-test files.ts, exclude oxcrap.ts" on [#79](https://github.com/DetweilerRyan/split/issues/79#issuecomment-7118031362). So on 2026-11-24, `files.ts`'s logic moved behind a search it's given, so unit tests reached it, and `oxcrap.ts` left `mutate`.
- **Module-level code is mutated:** from 2026-12-10, `ignoreStatic` was off ([#320](https://github.com/DetweilerRyan/split/issues/320)). [Testing static mutants](#testing-static-mutants-320) below gives the measurement and the owner's decision.
- **No TypeScript checker.** The owner approved `@stryker-mutator/typescript-checker`, but on 2026-11-23 it couldn't run with this repository's TypeScript 7, so it was uninstalled.
  - **Why it fails:** TypeScript 7's package exposes only its version at the top level, and its compiler API under `typescript/unstable/*`.
  - **The experimental mode doesn't help:** the checker's `experimentalNativePreview` looks for `typescript/native/unstable/sync`, which TypeScript 7.0.2 doesn't publish.
  - **The same API breaks Stryker's tsconfig step.** From 2026-11-23, `tsconfigFile` in `stryker.config.json` skipped it by naming a file that doesn't exist. Vitest strips types itself, so nothing needs that step.
  - **What would bring it back:** [stryker-js#6110](https://github.com/stryker-mutator/stryker-js/issues/6110) and [#6111](https://github.com/stryker-mutator/stryker-js/issues/6111). Re-add the checker when they land.
- **Vitest 5 is fine as of 10.1.1.** [stryker-js#6263](https://github.com/stryker-mutator/stryker-js/issues/6263) reported every mutant surviving with no tests run under Vitest 5. It was closed as a duplicate of [#6210](https://github.com/stryker-mutator/stryker-js/issues/6210), fixed in 10.1.0, and the first run here, on 10.1.1 on 2026-11-23, confirmed it.
- **The config went at the root on 2026-11-23, as `stryker.config.json`,** beside the other tool configs, rather than in `scripts/oxcrap/`. Stryker copies the project from where it runs.
  - **`concurrency` became 8 on 2026-12-11,** chosen by the owner in a Claude Code session. Stryker's default starts about one Vitest runner per core, and on the owner's 16-core machine it started about 15. Run beside several agents at once, that took the load average to 230. JSON holds no comments, so the reason is here.
  - **`ignorePatterns`,** from 2026-11-23, kept `.claude/` (other worktrees), `coverage/`, `coverage-tooling/`, `test-results/`, `.features-gen/` and `reports/` out of its sandbox.
- **From 2026-11-23, Stryker ran `vitest.tooling.config.ts`, the tooling unit config, because its Vitest runner can't choose projects.** Its options are `configFile`, `dir`, `related` and `pool`. On 2026-11-23, a separate `vitest.mutation.config.ts` first kept `tooling-real` out. The owner asked for the alternative on [#70](https://github.com/DetweilerRyan/split/issues/70#issuecomment-7111420730): splitting the tooling config into unit and real configs, since oxCrap's own CRAP score needs the same split.
- **`scripts/mutation.ts`'s diff parsing got a property test on 2026-11-23.** On 2026-11-23, it generated diffs from known files and hunks, including paths with spaces and files oxCrap doesn't mutate, and expected those ranges back.
  - **The first version had none.** It was judged a small parse that example tests could cover. The review then found it filed hunks under the wrong file when a path was quoted, and dropped paths with spaces, which git ends with a tab. Under the reviewing-work check, that was the wrong call.
  - **Run against the buggy version,** the property and both new example tests failed.
  - **Git was run with explicit flags** on 2026-11-23, with prefixes and unquoted paths, so a user's git settings can't change what the parser reads.
- **Check for mutants only a property test kills:** a pointer to [property testing](property-testing.md#writing-one), which owns the rule, added on [#260](https://github.com/DetweilerRyan/split/issues/260). Its reasons are in [property testing's sidecar](property-testing.meta.md#where-the-rules-came-from).
  - **Step 1 allows the property-only script's runs:** it compares them, so they aren't a probe.
  - **Here, not in property testing:** the owner asked on #261 whether any documentation would move if mutation testing covered the whole app ([recorded](https://github.com/DetweilerRyan/split/pull/261#issuecomment-7523975460)). The rule stays in property testing, and how to run Stryker for it moved here.
  - **A script, not eight steps:** the owner then asked, of the steps here, "this is a lot of steps, anyway to simply them? maybe add a new npm script or compose/decompose the existing npm scripts to make this easier" ([comment](https://github.com/DetweilerRyan/split/pull/261#discussion_r4844910305)). From 2026-12-08, `npm run test:mutation:property-only` and `npm run test:examples` did them. Why each works as it does, and the review findings behind the steps, are in [`property-only-mutants.meta.md`](../../../scripts/property-only-mutants.meta.md) and [`example-tests.meta.md`](../../../scripts/example-tests.meta.md).

## The baseline

The first full run, on 2026-11-23, before any survivor was addressed:

| File            | Mutation score | Killed | Timed out | Survived | No coverage |
| :-------------- | -------------: | -----: | --------: | -------: | ----------: |
| `config.ts`     |          98.5% |     66 |         0 |        0 |           1 |
| `complexity.ts` |          89.2% |    149 |         0 |       17 |           1 |
| `check.ts`      |          83.9% |     47 |         0 |        4 |           5 |
| `allow.ts`      |          80.4% |    127 |         0 |       28 |           3 |
| `functions.ts`  |          79.8% |    133 |         9 |       29 |           7 |
| `coverage.ts`   |          73.9% |     82 |         0 |       28 |           1 |
| `recursion.ts`  |          52.5% |    196 |         2 |      157 |          22 |
| `files.ts`      |             0% |      0 |         0 |        0 |          36 |
| `oxcrap.ts`     |             0% |      0 |         0 |        0 |         191 |
| **All files**   |      **60.5%** |    800 |        11 |      263 |         267 |

- **How it ran:** 1,429 mutants, 88 of them static and skipped by `ignoreStatic`, so 1,341 tested. That's 8 tests per mutant on average, in 78 s on 15 worker processes. The tests themselves took about 3 s.
- **Survivors are left to follow-ups:** the owner said "set up and record the baseline, survivors in follow-ups".
- **Where they were:** `oxcrap.ts` and `files.ts` had no coverage because only real tests and the feature contract reached them. That was [#70](https://github.com/DetweilerRyan/split/issues/70)'s gap. `recursion.ts`'s survivors were most likely its scope handling for imports, `catch` parameters, `switch` cases and loops, which no test declared names in.

## After the survivors (#79)

The owner had the survivors split into three batches, each worked by a subagent and checked by fresh reviews ([decisions](https://github.com/DetweilerRyan/split/issues/79#issuecomment-7118031362)). A full run on `main` after the last of them, on 2026-11-24:

| File            | Mutation score | Killed | Timed out | Survived | No coverage |
| :-------------- | -------------: | -----: | --------: | -------: | ----------: |
| `check.ts`      |           100% |     58 |         0 |        0 |           0 |
| `complexity.ts` |           100% |    135 |         0 |        0 |           0 |
| `config.ts`     |           100% |     67 |         0 |        0 |           0 |
| `coverage.ts`   |           100% |    101 |         0 |        0 |           0 |
| `files.ts`      |           100% |     30 |         0 |        0 |           0 |
| `functions.ts`  |           100% |    140 |        10 |        0 |           0 |
| `run.ts`        |           100% |    210 |         0 |        0 |           0 |
| `allow.ts`      |          99.4% |    152 |         0 |        1 |           0 |
| `tables.ts`     |          98.9% |    452 |         0 |        4 |           1 |
| `recursion.ts`  |          97.5% |    234 |         4 |        6 |           0 |
| **All files**   |      **99.3%** |  1,579 |        14 |       11 |           1 |

- **What's left:**
  - `allow.ts`'s survivor was a confirmed equivalent, left unmarked because a disable comment would also hide a killed mutant on its line.
  - The rest were bugs, filed as [#87](https://github.com/DetweilerRyan/split/issues/87) and [#88](https://github.com/DetweilerRyan/split/issues/88). Fixing them changes scores, so #79 left them.
- **Dead code was deleted rather than marked,** as the owner decided ("Delete dead code first", [decision](https://github.com/DetweilerRyan/split/issues/79)). A disable comment turns off every mutant of its mutator on its line, killed ones included, so each one kept was checked for what it hides.
- **`oxcrap.ts` left `mutate` on 2026-11-24,** and `files.ts`'s logic moved behind an injected glob so unit tests reached it ("Unit-test files.ts, exclude oxcrap.ts").
- **The threshold ratchets** ("Ratchet at the result"): on 2026-11-24, `break` was set to the score reached, rounded down, to be raised as the score rises. On 2026-11-24, a run on oxCrap that a change made worse failed locally, where mutation testing runs.
  - **It stops at 99:** a full run on `main` at f3c62f7 scored 100.00% on 2026-12-08, after #272 marked `allow.ts`'s equivalent mutant: 1,799 killed, 12 timed out, none survived. Asked whether to raise `break` to 100, the owner chose "stay at 99", keeping it "as a floor, about 18 mutants of slack" ([decision](https://github.com/DetweilerRyan/split/pull/275#issuecomment-7528269525)).
    - **Why:** at 100, any survivor a pull request reports after its four rounds would fail the next full run on `main`. So would a new mutator from a Stryker upgrade. On 2026-12-08, a failed run didn't save the shared baseline, so every new worktree would start from a stale one.
- **From 2026-11-24, a full run started from no results.** Measuring this, on 2026-11-24, showed `oxcrap.ts` still reported as mutated after it left `mutate`. Stryker keeps a file from old incremental results, and the baseline every new worktree is seeded from still held it. A full run reuses nothing anyway, so from then on it deleted the worktree's file first.
- **A guard for a case that can't happen is proved away, not marked** (#127). The owner chose "Prove it in the type, else disable" on [#127](https://github.com/DetweilerRyan/split/pull/127), extending "Delete dead code first". The case was `noUncheckedIndexedAccess`: guards for a nested function's outer function and a JSX expression's attribute left equivalent mutants. So on 2026-11-24, `NestedFn` typed `parents` as non-empty, and the walk carried a node's parent and grandparent as a pair below the top level. That deleted both guards and their disable comments.

## Marking `allow.ts`'s survivor (#269)

On 2026-12-08, [#272](https://github.com/DetweilerRyan/split/pull/272) marked the survivor #79 left, `fn.offset.start >= statement.start` → `>` in `functionsAt`, with a disable comment. [#269](https://github.com/DetweilerRyan/split/issues/269) found it again on 2026-12-08. That day, the comment also hid the `>=` → `<` mutant on the same bound, which tests killed.

- **The owner's #79 rule allows that:** "Use a disable comment only where the code can't be simplified, and list in the PR any killed mutants a comment hides" ([comment](https://github.com/DetweilerRyan/split/issues/79#issuecomment-7122471072), 2026-11-24). #272 lists it.
- **On 2026-12-08, no restructure could remove the equivalent.** Once no function starts on the line, none can start at the statement's start, so any lower bound leaves one: `>`, a line comparison, or a bound on the function's end.
- **The start bound's `ConditionalExpression` mutants stayed on and were killed** on 2026-12-08, so a test still fails if the bound goes missing.
- **Stryker's disable syntax targets mutators, not replacements** ([disabling mutants](https://stryker-mutator.io/docs/stryker-js/disable-mutants/)), so no comment can hide `>` and keep `<`. On 2026-12-08, the start bound had a line of its own, so the comment left the end bound's mutants on.

## Testing static mutants (#320)

A static mutant is one in code that runs when its module loads, such as a module-level regex, zod schema, constant set or lookup table. Every test has to run against it, since none can be traced to it.

- **`ignoreStatic` was on until #320's pull request, #323, merged on 2026-12-10.** It was chosen on 2026-11-23 because oxCrap's module-level constants, such as `DEFAULTS` and `COUNT_ALL`, would each run the whole suite. Stryker reported their mutants as "Ignored (static)", so `npm run test:mutation`, `npm run test:mutation:property-only` and `npm run test:examples` passed without testing them.
- **What it hid:**
  - [#318](https://github.com/DetweilerRyan/split/pull/318): on 2026-12-09, nothing tested `src/env.ts`'s `THROWAWAY_DIST_DIR` pattern's `^` anchor or escaped dot. A reviewer found it by mutating the pattern by hand, as [the entry imports check's sidecar](../../../scripts/check-entry-imports/README.meta.md) records.
  - [#294](https://github.com/DetweilerRyan/split/pull/294): until it removed their cache on 2026-12-09, mutants in the per-currency schema factories were hidden the same way.
- **The measurement,** on `main` at d100607, by a read-only research run on 2026-12-09 ([comment](https://github.com/DetweilerRyan/split/issues/320)):
  - **A full `npm run test:mutation`** took 1 min 29 s with `ignoreStatic` on and 1 min 28 s with it off. Off, it tested 81 more mutants, and 15 survived. The score fell from 100.00 to 99.21, against a `break` of 99.
  - **`npm run test:mutation:property-only -- src/env.ts`** took 11 s on and 13 s off. Off, 3 mutants survived both runs.
  - **`npm run test:mutation:changed`** took about 5 s more when module-level code changed.
- **The owner's decision,** given in a Claude Code session on 2026-12-09 and recorded on #320: "turn `ignoreStatic` off everywhere." In the same pull request, kill the real gaps with tests, fix or move the fixture survivors, and mark the equivalent mutants with reasons and a second judge.
  - **Options not taken:** keeping it on for `scripts/oxcrap/` only, through a second config or the scripts; or keeping it, and listing hand-made mutants of static code in each pull request, as #318 did.
- **The 18 survivors, and what #320 did with each, on 2026-12-10:**
  - **12 real gaps, killed by example tests:**
    - `allow.ts`'s `FORMAT`: its `^` and `$` anchors, and `\d` made `\D` in a decimal score, which no test used;
    - `functions.ts`'s `'ExportNamedDeclaration'` in `SIMPLE_STATEMENTS`. A comment above `export const x = call(…)` still matches without it, since the declaration inside starts on the same line. A comment above `export` on a line of its own, with the declaration below it, would fail to match, but the formatter never writes that. So a test of `parse`'s statements kills it;
    - `run.ts`'s `IMPORT_ENDINGS`: `.tsx`, `.mts`, `.js`, `.mjs` and `/index.tsx`;
    - `src/env.ts`'s `/^https?$/` without `^` or `$`, and `/^sk_\S+$/` without `^`. Two property tests of those dodges were added beside the examples.
  - **4 fixture survivors,** in `complexity.ts`'s `COUNT_SEPARATELY`, which only tests use: the whole object, `switchCases`, `logicalOperators` and `labelledJumps`. On 2026-12-10, tests pinned its counting of a switch, a run of logical operators and a labelled jump.
    - **Why tests, not a move to `complexity.testing.ts`:** the object documented the counting before #74, which tests can pin. A move would also need `mutate`, `mutation.ts`'s scope and oxCrap's own config to leave `.testing.ts` files out.
  - **2 mutants marked with disable comments,** each confirmed by a fresh-context reviewer subagent:
    - **`COUNT_SEPARATELY`'s `nestedFunctions: 'own'` made `''` is equivalent:** oxCrap only compares the field with `'enclosing'`.
    - **`run.ts`'s `USAGE` made `''` isn't equivalent,** since it changes what oxCrap prints. The feature contract owns the text and checks it, but Stryker doesn't run it. The unit test builds its expected text from `USAGE`, so only a test restating the text, against [single source of truth](../../prose/single-source-of-truth.md), could kill it. The reviewer judged the disable comment the better call, and asked that its reason say it isn't equivalent. The owner accepted it on 2026-12-10 ([decision](https://github.com/DetweilerRyan/split/pull/323#issuecomment-7572591752)): "the mutant isn't equivalent, but the feature contract covers it."

- **Outside the measurement, in the app,** on 2026-12-10, #320 ran `npm run test:mutation:property-only` with `ignoreStatic` off on every module under `src/` and `app/` with a property test, 22 of them. It also ran Stryker once on the 9 modules with module-level schemas, regexes or tables, unit tests and no property test.
  - **Killed with example tests:**
    - static mutants only a property killed, in `roomId.ts`, `sessionUserId.ts`, `roomSnapshot.ts`'s participant id pattern and `receiptSeed.ts`'s text limit;
    - survivors of both runs that change what a person or an agent gets: `amount.ts`'s typed number with no digit before its point, and `purchasedAt.ts`'s minutes written with one digit.
  - **Four more `roomSnapshot.ts` mutants listed as property-only** were killed by the example tests, checked by hand with `npm run test:examples`. Each breaks a fixture the example test file builds when it loads, which Stryker reports as a runtime error, not a kill.
  - **41 static survivors were deferred to [#328](https://github.com/DetweilerRyan/split/issues/328),** with `readCapped.ts:7`'s property-only mutant, which isn't static. The owner decided this on 2026-12-10 ([decision](https://github.com/DetweilerRyan/split/pull/323#issuecomment-7572591752)). Most were error texts no test asserted, in `receiptSeed.ts`, `purchasedAt.ts`, `currency.ts` and `roomSnapshot.ts`. The rest were `receiptStore.ts`'s encoder tables and empty snapshot, and constants such as storage names that only browser or service tests reached.

## The app's static survivors (#328)

[#328](https://github.com/DetweilerRyan/split/issues/328) took the survivors #320 deferred, in alpha ([#329](https://github.com/DetweilerRyan/split/issues/329)), where the session decides small calls itself and lists them in the pull request.

- **The measurement,** on `main` at 1d82cf1, 2026-12-10: one Stryker run over the 12 modules #328 names, with `math.ts` and `exportText.ts`, which #330 had changed. It ran every app unit test, with and without the property tests.
  - **37 static survivors were left,** not 41. A test in `receiptStore.test.ts` already killed `roomSnapshot.ts`'s `'Friend'`.
  - **Three of `currency.ts`'s showed as timeouts,** only when the property tests ran, so as property-only. The restructure below removed them.
  - **Afterwards** none of the 37 survived, and no mutant of those modules was killed only by a property test.
- **Texts got a rule on 2026-12-10,** in [the practices](mutation-testing-practices.md#a-surviving-mutant-of-a-text): test a text something relies on, and delete a message nothing reads, or one that tells no more than zod's default.
  - **Its own section, not under oxCrap's steps:** every survivor it was written for is in the app. The owner had #333's review findings applied, among them this move and wording (relayed in a Claude Code session, 2026-12-10).
  - **A developer counts as a reader only when several checks could refuse,** as with the purchase time's two encode rules: the message says which one did. With one check, as with the participant id's pattern, zod's default says as much.
  - **Tested:** the seed's errors an agent reads, the tool's `roomUrl` description, the purchase time's encode refusals, and names kept on devices or served by a route: `splitsmart-session-user-id`, `splitsmart-rates` and its `rates` store, and `/api/liveblocks-auth`.
  - **Deleted:** the participant id's message, since callers read only whether an id parses, and its one check tells no more than zod's default; and the rate's `positive` message, which zod already takes from `z.number`'s.
  - **Why not pin every text:** a message no one reads has no requirement to take its expected value from.
- **Equivalents were removed by restructuring, not marked,** as "Delete dead code first" asks. On 2026-12-10:
  - `currency.ts`'s output side checked membership of the known list, which holds only upper-case codes, in place of a regex and a refine that accepted the same strings;
  - `roomPath.ts` read a parameter that isn't text as no room with `typeof`, in place of `.catch('')`.
  - **A fresh-context subagent confirmed** each of these, and the two deleted messages, as unable to change what a person, an agent or stored data sees.
- **Mutants only service tests reached got unit tests** on 2026-12-10: `liveblocks.ts`'s `issuedToken` through a fake Liveblocks client, and `mcpGuard.ts`'s `toolCall` through a listing that the limit doesn't count.
- **`readCapped.ts`'s `>` → `>=`** got an example test on 2026-12-10, of a declared length equal to the cap.

## The Stop hook (#481)

Asked on 2026-12-18 whether to extend Stryker to `scripts/stop-hook/`, the owner answered "Yes, permanently" ([recorded on #85](https://github.com/DetweilerRyan/split/issues/85)). [#481](https://github.com/DetweilerRyan/split/issues/481) did it on 2026-12-19. Everything below is as of that day, with Stryker 10.1.1 and Vitest 5.0.5.

- **A scope of its own, not more files in oxCrap's.** Its real tests had to run, and oxCrap's scope must not run them. A shared threshold would also let one scope's survivors hide behind the other's kills. Stryker writes back only the mutants a run tests, so one results file would lose a scope's results at the other's full run.
- **`stryker.config.ts` spreads `stryker.config.json`,** so a shared setting, such as `ignorePatterns`, is written once. JSON can't do that.
- **Both configs sit in `scripts/stop-hook/`,** which the hook's own `TOOLING` list and CI's path list already covered.
- **One flat Vitest config, with no `projects`,** since a config with `projects` can score a killed mutant as survived ([stryker-js#6213](https://github.com/stryker-mutator/stryker-js/issues/6213), open).
- **A temporary folder for each test file.** The hook deletes old folders from the system's temporary folder by their prefix. A mutant that drops the prefix or the age check deletes whatever else is there, such as another session's files, or the fixtures of a test running beside it, which would score a false kill. `GIT_CEILING_DIRECTORIES` stops git finding the checkout that Stryker's copy is inside, for a mutant that drops the folder git runs in. A folder a day old, put in `/tmp` as a canary, outlived a run over `command.ts`.
- **A working folder outside the checkout, for `npm run test:examples`.** A mutant made by hand runs in the checkout, where git finds `.git` in the working folder itself, which `GIT_CEILING_DIRECTORIES` doesn't hide. #488's review emptied `command`'s `spawnSync` options, and the tests then staged an untracked file and the mutant in the checkout's index. So the setup file moves the test process into its temporary folder. Stryker's worker threads can't move, but its copy of the repository has no `.git`.
  - **The root is a ceiling too,** for a mutant that names a folder inside the checkout, such as `import.meta.dirname`.
  - **Every inherited `GIT_*` variable is deleted.** With the `GIT_DIR` and `GIT_INDEX_FILE` a git hook gives, the tests' own git commands ran on the checkout, with no mutant at all: they moved its `HEAD`, committed, and changed its config. [#490](https://github.com/DetweilerRyan/split/issues/490) moved the deleting to `git-environment.setup.ts`, for [every tooling test](tooling-testing.meta.md#inherited-git_-variables).
- **`concurrency` 4, half oxCrap's,** since most of these tests start git: the session's choice.
- **No mutant is active in a program a test starts.** Stryker's Vitest runner sets the active mutant on the test process's global object, and a child process has its own.
  - **Checked:** with `related` off, so that `stop-hook.real.test.ts` ran, the first 16 mutants tested of `stop-hook.ts` and `tools.ts` all survived, though its 24 tests run the whole hook. The run was stopped there.
  - **With `related` on, as committed, Stryker leaves that test out,** since it imports nothing mutated.
  - **Not taken: passing the active mutant on.** The instrumented code also reads it from the environment variable `__STRYKER_ACTIVE_MUTANT__`, which a setup file could set. Coverage would have to be collected from each child too, it would rest on Stryker's internals, and each mutant would wait up to 40 s for that test.
- **`stop-hook.ts` isn't mutated,** as `oxcrap.ts` isn't: its 37 mutants could only show as "no coverage". `stop-hook.real.test.ts` checks it end to end. The session's choice, on the owner's precedent for `oxcrap.ts`.
- **What only that test had reached got real tests that import it:** `tools.ts`, `format` in `format.ts`, `vitest` in `vitest.ts`, and `scoredIn` and `oxcrap` in `crap.ts`.

| Full run on 2026-12-19             | Mutation score | Mutants | Killed | Timed out | Survived | No coverage | Time       |
| :--------------------------------- | -------------: | ------: | -----: | --------: | -------: | ----------: | :--------- |
| The first, `stop-hook.ts` included |         81.53% |   1,272 |  1,031 |         6 |      117 |         118 | 4 min 20 s |
| After the review, without it       |         99.74% |   1,155 |  1,146 |         6 |        3 |           0 | 3 min 44 s |

- **Both ran on 4 cores,** beside other agents' work.
- **The timeouts are all in `select.ts`'s walk of a test helper's importers,** where each makes it recurse without end.
- **What survives: `force: true` where the hook deletes an old record or folder,** three mutants. It matters only when another hook deletes the same one between this hook's look and its delete. They aren't equivalent. No test can time that without replacing the file system, so they stay unmarked.
- **A changed-lines run near those lines fails the threshold when it starts from no results.** Stryker then scores only the changed lines, where three survivors are more than 1% of any run under 300 mutants. With no other survivor, that failure needs no work. With results to start from, it scores the whole scope. Both on #481's own change, of 128 mutants:
  - **From no results:** 97.66%, exit status 1, in 53 s.
  - **From a full run's results:** 99.74%, exit status 0, in 11 s.
- **Guards no input can reach were deleted,** as "Delete dead code first" asks. [#488](https://github.com/DetweilerRyan/split/pull/488)'s independent review found two deletions that did change what the hook does, and both guards came back with a test:
  - **`format`'s return when no file is left to format.** Without it, a stop that only deleted files still looked for oxfmt. When oxfmt wasn't installed, the hook said it couldn't run and recorded the stop as passed, so a lint failure was never reported.
  - **`score`'s check for no files.** Without it, the hook read a coverage report it didn't need, and an unreadable one was reported as a crash.
- **One disable comment:** `'utf8'` for text `JSON.parse` reads, an argument only its type needs. The review, the second judge, agreed it's equivalent.
- **One proposed equivalent was refused:** dropping `recordedTrees`' check for no record, before an `existsSync` that says the same. Given no path, `existsSync` makes Node 26 print the deprecation warning DEP0187. `changes.real.test.ts` now fails on any warning, which kills it.

## The shared document's run

- **Its config is in the document's folder,** `src/utils/shared-document/`, as the Stop hook's is in its own: what it plants bugs in and the tests it runs are said beside the code.
- **It plants bugs in every module of the folder,** the parts a description is made of as well as what merges. A fault in a part shows wrong data as surely as one in the merge.
- **From nothing it took 80 minutes on 2026-12-23,** for 1,699 bugs against 808 tests, on the sandbox's 16 threads with 8 runners. The folder's generated tests reach nearly every line, so nearly every bug runs them.
  - **Reusing the last run's results saved little:** two runs after changes took 82 and 73 minutes on 2026-12-23 and 2026-12-24, the first retesting 414 bugs, while other work loaded the machine. A changed generated test sends nearly every bug round again.
  - **Reopen when:** the wait stops it being run. Fewer generated runs under Stryker alone would shorten it, at some cost in bugs caught, which hasn't been measured.

## Where it lives

- **In `docs/engineering/testing/`, moved from `docs/engineering/` on [#154](https://github.com/DetweilerRyan/split/pull/154).** The session advised that `crap.md` stay in engineering, since a CRAP finding is a check on the code that is often fixed by refactoring or a `@crap-allow`, and that mutation testing was the stronger candidate, since it checks how strong the tests are and [property testing](property-testing.md) relies on it to show a property can fail. The owner said: "move mutation testing in this pr" ([recorded](https://github.com/DetweilerRyan/split/pull/154#issuecomment-7175415375)). `crap.md` later moved here too, as `crap-testing-practices.md`, which [testing conventions' sidecar](testing-conventions.meta.md#split-into-documents) records.
- **The indexes send a reader here before a run, not when a scope's code changes,** since [no change calls for a run](testing-conventions.meta.md#runs-made-only-by-hand).

## What would reopen this

- **Running it in CI, or in the Stop hook,** only once [the rule that it's run by hand](testing-conventions.meta.md#runs-made-only-by-hand) is reopened, which that entry says how. A faster run isn't enough.
- **The app,** after oxCrap. On 2026-11-23, #64 named `src/utils/math.ts` and `src/store/seedCodec.ts` first. #94 later moved and split them.
