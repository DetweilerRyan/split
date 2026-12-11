# Mutation testing practices: reasons and sources

Why [mutation testing](mutation-testing-practices.md) works the way it does here. Read this only when changing or questioning a rule there. The decisions were made on [#77](https://github.com/DetweilerRyan/split/issues/77), which holds the full research.

## Why

- **Coverage measures what tests run, not what they check,** and CRAP rewards coverage. Earlier research found this is where agents' tests most often fall short. The [Thoughtworks Technology Radar](https://www.thoughtworks.com/radar/techniques/mutation-testing) (April 2026) warns that "high coverage percentages can mask logically hollow tests or generated code that has never been meaningfully asserted". A citation of SpecBench was dropped here: it's about reward hacking, and makes no claim about coverage.
- **[agentpatterns.ai](https://agentpatterns.ai/verification/mutation-testing-quality-gate/):** "Coverage proves a line ran; mutation testing proves the suite would notice a regression."
- **It automates what this repository did by hand.** The property-test guidance says to break the code and confirm the property fails. On the first property tests' pull requests, that was done every time.

## Decisions

- **oxCrap first:** its tests are fast and run in Node, its modules are mostly pure functions, and every CRAP score depends on it.
- **Local only, for now.** The owner said: "let's hold off on adding mutation testing to CI for now and focus on using it locally". [agentpatterns.ai](https://agentpatterns.ai/verification/mutation-testing-quality-gate/) says that "without learned operator selection or incremental analysis, mutation testing belongs nightly or post-merge — not on the merge path." The changed-lines run is this repository's selective mutation.
- **Unit and property tests only.** The owner said: "no real.test should be covered by mutation tests". The feature contract can't be used anyway: it runs oxCrap as a separate process. CRAP's coverage leaves out the same tests.
- **The incremental file isn't committed.**
  - **Why:** it's rewritten on every run and keyed to file contents, so committed it would show in most diffs, conflict between branches, and describe whichever branch last ran it.
  - **Instead:** each worktree keeps its own in git's folder, seeded from a baseline in the folder all worktrees share. Reusing results from other code is safe, because incremental mode compares contents and re-tests what changed.
  - **A changed-lines run works on a scratch copy,** because Stryker writes back only the mutants a run tests. An independent review found the first version's changed run replaced the worktree's 1,429 results with its own 4.
  - **The baseline is refreshed by a full run on any branch that hasn't changed oxCrap,** not only on `main`, because agents work in worktrees and rarely on `main`. Such a branch's oxCrap is `main`'s.
  - **Checked on 10.1.1:**
    - `incrementalFile` is the option's name.
    - `--incremental` works with `--mutate`: a second run of the same lines reused all 27 of its mutants' results. Incremental mode came in the pull request [stryker-js#3609](https://github.com/stryker-mutator/stryker-js/pull/3609).
    - `--mutate` takes line ranges such as `grade.ts:20-40`.
- **The agent procedure** follows the owner's three changes, from agentpatterns.ai's evidence:
  - **Run it once, last.** [Staged evidence gates](https://agentpatterns.ai/verification/staged-evidence-gates-program-repair/) order checks cheapest first, and [execution budgeting](https://agentpatterns.ai/verification/execution-budgeting-program-repair/) suggests telling an agent a run is "expensive; use sparingly".
  - **Stop after four rounds.** MUTGEN ([arXiv 2506.02954](https://arxiv.org/abs/2506.02954)) reports that mutation scores "tend to converge after the fourth iteration". agentpatterns.ai's summary, "plateaus around four iterations", is its own wording. Further loops "start exercising equivalent mutants the filter missed".
  - **A second judge for equivalence.** The page says "raw mutation output runs at >50% survival rate on rigorous test suites", and advises "a different model, a learned classifier, or human review for equivalence". Meta's ACH ([arXiv 2501.12862](https://arxiv.org/abs/2501.12862)) raised its judge's precision from 0.79 to 0.95 with preprocessing.
- **oxCrap's entry point isn't mutated.** It only hands the rest of oxCrap the real file system and the process, so no unit test reaches it, and its mutants could only ever show as "no coverage". The feature contract checks it end to end. The owner chose "Unit-test files.ts, exclude oxcrap.ts" on [#79](https://github.com/DetweilerRyan/split/issues/79#issuecomment-7118031362): the file search's logic moved behind a search it's given, so unit tests reach it, and the entry point left `mutate`.
- **Module-level code is mutated: `ignoreStatic` is off.** [Testing static mutants](#testing-static-mutants-320) below gives the measurement and the owner's decision.
- **No TypeScript checker.** The owner approved `@stryker-mutator/typescript-checker`, but it can't run with this repository's TypeScript 7, so it's uninstalled.
  - **Why it fails:** TypeScript 7's package exposes only its version at the top level, and its compiler API under `typescript/unstable/*`.
  - **The experimental mode doesn't help:** the checker's `experimentalNativePreview` looks for `typescript/native/unstable/sync`, which TypeScript 7.0.2 doesn't publish.
  - **The same API breaks Stryker's tsconfig step,** which `tsconfigFile` in `stryker.config.json` skips by naming a file that doesn't exist. Vitest strips types itself, so nothing needs that step.
  - **What would bring it back:** [stryker-js#6110](https://github.com/stryker-mutator/stryker-js/issues/6110) and [#6111](https://github.com/stryker-mutator/stryker-js/issues/6111). Re-add the checker when they land.
- **Vitest 5 is fine as of 10.1.1.** [stryker-js#6263](https://github.com/stryker-mutator/stryker-js/issues/6263) reported every mutant surviving with no tests run under Vitest 5. It was closed as a duplicate of [#6210](https://github.com/stryker-mutator/stryker-js/issues/6210), fixed in 10.1.0, and the first run here, on 10.1.1, confirms it.
- **The config is at the root, as `stryker.config.json`,** beside the other tool configs, rather than in `scripts/oxcrap/`. Stryker copies the project from where it runs.
  - **`concurrency` is 8,** chosen by the owner in a Claude Code session on 2026-12-11. Stryker's default starts about one Vitest runner per core, and on the owner's 16-core machine it started about 15. Run beside several agents at once, that took the load average to 230. JSON holds no comments, so the reason is here.
  - **`ignorePatterns`** keeps `.claude/` (other worktrees), `coverage/`, `coverage-tooling/`, `test-results/`, `.features-gen/` and `reports/` out of its sandbox.
- **Stryker runs `vitest.tooling.config.ts`, the tooling unit config, because its Vitest runner can't choose projects.** Its options are `configFile`, `dir`, `related` and `pool`. A separate `vitest.mutation.config.ts` first kept `tooling-real` out; the owner asked for the alternative, splitting the tooling config into unit and real configs, and [#70](https://github.com/DetweilerRyan/split/issues/70#issuecomment-7111420730) did it, since oxCrap's own CRAP score needs the same split.
- **`scripts/mutation.ts`'s diff parsing has a property test.** It generates diffs from known files and hunks, including paths with spaces and files oxCrap doesn't mutate, and expects those ranges back.
  - **The first version had none.** It was judged a small parse that example tests could cover. The review then found it filed hunks under the wrong file when a path was quoted, and dropped paths with spaces, which git ends with a tab. Under the reviewing-work check, that was the wrong call.
  - **Run against the buggy version,** the property and both new example tests failed.
  - **Git is run with explicit flags,** prefixes and unquoted paths, so a user's git settings can't change what the parser reads.
- **Check for mutants only a property test kills:** a pointer to [property testing](property-testing.md#writing-one), which owns the rule. Its reasons are in [property testing's sidecar](property-testing.meta.md#where-the-rules-came-from).
  - **Step 1 allows the property-only script's runs:** it compares them, so they aren't a probe.
  - **Here, not in property testing:** the owner asked whether any documentation would move if mutation testing covered the whole app ([recorded](https://github.com/DetweilerRyan/split/pull/261#issuecomment-7523975460)). The rule stays in property testing, and how to run Stryker for it moved here.
  - **A script, not eight steps:** the owner then asked, of the steps here, "this is a lot of steps, anyway to simply them? maybe add a new npm script or compose/decompose the existing npm scripts to make this easier" ([comment](https://github.com/DetweilerRyan/split/pull/261#discussion_r4844910305)). `npm run test:mutation:property-only` and `npm run test:examples` now do them. Why each works as it does, and the review findings behind the steps, are in [`property-only-mutants.meta.md`](../../../scripts/property-only-mutants.meta.md) and [`example-tests.meta.md`](../../../scripts/example-tests.meta.md).

## The baseline

The first full run, on 2026-11-23, before any survivor was addressed, scored 60.5%: 800 mutants killed, 11 timed out, 263 survived and 267 with no coverage.

- **How it ran:** 1,429 mutants, 88 of them static and skipped by `ignoreStatic`, so 1,341 tested. That's 8 tests per mutant on average, in 78 s on 15 worker processes. The tests themselves take about 3 s.
- **Survivors are left to follow-ups:** the owner said "set up and record the baseline, survivors in follow-ups".
- **Where they were:** most mutants with no coverage were in code only real tests and the feature contract reached: the entry point and the file search. Most survivors were in the recursion check's scope handling, which no test declared names in.

## After the survivors (#79)

The owner had the survivors split into three batches, each worked by a subagent and checked by fresh reviews ([decisions](https://github.com/DetweilerRyan/split/issues/79#issuecomment-7118031362)). A full run on `main` after the last of them, on 2026-11-24, scored 99.3%: 1,579 killed, 14 timed out, 11 survived and 1 with no coverage.

- **What's left:**
  - One survivor was a confirmed equivalent, left unmarked because a disable comment would also hide a killed mutant on its line.
  - The rest were bugs, left to follow-ups, since fixing them changes scores.
- **Dead code was deleted rather than marked,** as the owner decided ("Delete dead code first"). A disable comment turns off every mutant of its mutator on its line, killed ones included, so each one kept was checked for what it hides.
- **The entry point left `mutate`,** and the file search's logic moved behind an injected glob so unit tests reach it ("Unit-test files.ts, exclude oxcrap.ts").
- **The threshold ratchets** ("Ratchet at the result"): `break` is the score reached, rounded down, and is raised as the score rises. A run on oxCrap that a change makes worse fails locally, where mutation testing runs.
  - **It stops at 99:** a full run on `main` at f3c62f7 scored 100.00% on 2026-12-08, after the equivalent survivor was marked: 1,799 killed, 12 timed out, none survived. Asked whether to raise `break` to 100, the owner chose "stay at 99", keeping it "as a floor, about 18 mutants of slack" ([decision](https://github.com/DetweilerRyan/split/pull/275#issuecomment-7528269525)).
    - **Why:** at 100, any survivor a pull request reports after its four rounds would fail the next full run on `main`. So would a new mutator from a Stryker upgrade. A failed run doesn't save the shared baseline, so every new worktree would start from a stale one.
- **A full run starts from no results.** Measuring this showed the entry point still reported as mutated after it left `mutate`. Stryker keeps a file from old incremental results, and the baseline every new worktree is seeded from still held it. A full run reuses nothing anyway, so it now deletes the worktree's file first.
- **A guard for a case that can't happen is proved away, not marked.** The owner chose "Prove it in the type, else disable" on [#127](https://github.com/DetweilerRyan/split/pull/127), extending "Delete dead code first". The case was `noUncheckedIndexedAccess`: two guards for values that were always there left equivalent mutants. Types that proved the values were there deleted both guards and their disable comments.

## Marking `allow.ts`'s survivor (#269)

On 2026-12-08, a pull request marked the equivalent survivor left after the first batches, a `>=` → `>` on a function's start bound, with a disable comment. The comment also hides the `>=` → `<` mutant on the same bound, which tests kill.

- **The owner's rule allows that:** "Use a disable comment only where the code can't be simplified, and list in the PR any killed mutants a comment hides" ([comment](https://github.com/DetweilerRyan/split/issues/79#issuecomment-7122471072), 2026-11-24). That pull request lists it.
- **No restructure removes the equivalent.** Once no function starts on the line, none can start at the statement's start, so any lower bound leaves one: `>`, a line comparison, or a bound on the function's end.
- **The start bound's `ConditionalExpression` mutants stay on and are killed,** so a test still fails if the bound goes missing.
- **Stryker's disable syntax targets mutators, not replacements** ([disabling mutants](https://stryker-mutator.io/docs/stryker-js/disable-mutants/)), so no comment can hide `>` and keep `<`. The start bound has a line of its own, so the comment leaves the end bound's mutants on.

## Testing static mutants (#320)

A static mutant is one in code that runs when its module loads, such as a module-level regex, zod schema, constant set or lookup table. Every test has to run against it, since none can be traced to it.

- **`ignoreStatic` was on until 2026-12-09.** It was chosen because oxCrap's module-level constants would each run the whole suite. Stryker reported their mutants as "Ignored (static)", so `npm run test:mutation`, `npm run test:mutation:property-only` and `npm run test:examples` passed without testing them.
- **What it hid:**
  - Nothing tested a module-level pattern's `^` anchor or escaped dot. A reviewer found it by mutating the pattern by hand, as [the entry imports check's sidecar](../../../scripts/check-entry-imports/README.meta.md) records.
  - Mutants in cached schema factories were hidden the same way, until their cache was removed.
- **The measurement,** on `main` at d100607, by a read-only research run on 2026-12-09 ([comment](https://github.com/DetweilerRyan/split/issues/320)):
  - **A full `npm run test:mutation`** took 1 min 29 s with `ignoreStatic` on and 1 min 28 s with it off. Off, it tested 81 more mutants, and 15 survived. The score fell from 100.00 to 99.21, against a `break` of 99.
  - **`npm run test:mutation:property-only`** on one app module took 11 s on and 13 s off. Off, 3 mutants survived both runs.
  - **`npm run test:mutation:changed`** took about 5 s more when module-level code changed.
- **The owner's decision,** given in a Claude Code session on 2026-12-09 and recorded on the issue: "turn `ignoreStatic` off everywhere." In the same pull request, kill the real gaps with tests, fix or move the fixture survivors, and mark the equivalent mutants with reasons and a second judge.
  - **Options not taken:** keeping it on for `scripts/oxcrap/` only, through a second config or the scripts; or keeping it, and listing hand-made mutants of static code in each pull request, as one had.
- **The 18 survivors, and what was done with each:**
  - **12 real gaps, killed by example tests:** anchors and character classes in oxCrap's patterns, a statement kind missing from a list, file endings in a list of imports, and anchors in two app patterns. Two property tests of the app patterns' dodges were added beside the examples.
  - **4 fixture survivors,** in a table of counting options that only tests use. Tests now pin its counting of a switch, a run of logical operators and a labelled jump.
    - **Why tests, not a move to a `.testing.ts` file:** the table documents the counting from before everything that branches counted, which tests can pin. A move would also need `mutate`, the changed-lines script's scope and oxCrap's own config to leave `.testing.ts` files out.
  - **2 mutants marked with disable comments,** each confirmed by a fresh-context reviewer subagent:
    - **A counting option's value made `''` is equivalent:** oxCrap only compares the field with `'enclosing'`.
    - **oxCrap's usage text made `''` isn't equivalent,** since it changes what oxCrap prints. The feature contract owns the text and checks it, but Stryker doesn't run it. The unit test builds its expected text from the same constant, so only a test restating the text, against [single source of truth](../../prose/single-source-of-truth.md), could kill it. The reviewer judged the disable comment the better call, and asked that its reason say it isn't equivalent. The owner accepted it on 2026-12-10 ([decision](https://github.com/DetweilerRyan/split/pull/323#issuecomment-7572591752)): "the mutant isn't equivalent, but the feature contract covers it."

- **Outside the measurement, in the app,** the same pull request ran `npm run test:mutation:property-only` with `ignoreStatic` off on every module under `src/` and `app/` that has a property test, 22 of them. It also ran Stryker once on the 9 modules with module-level schemas, regexes or tables, unit tests and no property test.
  - **Killed with example tests:**
    - static mutants only a property killed, in id patterns and a text limit;
    - survivors of both runs that change what a person or an agent gets: a typed amount with no digit before its point, and a purchase time's minutes written with one digit.
  - **Four more mutants listed as property-only** were killed by the example tests, checked by hand with `npm run test:examples`. Each breaks a fixture the example test file builds when it loads, which Stryker reports as a runtime error, not a kill.
  - **41 static survivors were deferred to a follow-up,** with one property-only mutant that isn't static. The owner decided this on 2026-12-10, in the same comment. Most were error texts no test asserted. The rest were a store's encoder tables and empty snapshot, and constants such as storage names that only browser or service tests reach.

## The app's static survivors (#328)

The follow-up took the deferred survivors, in alpha, where the session decides small calls itself and lists them in the pull request.

- **The measurement,** on `main` at 1d82cf1, 2026-12-10: one Stryker run over the 12 modules the follow-up named, and 2 that another pull request had changed. It ran every app unit test, with and without the property tests.
  - **37 static survivors were left,** not 41. An existing test already killed one.
  - **Three in the currency module showed as timeouts,** only when the property tests ran, so as property-only. The restructure below removed them.
  - **Afterwards** none of the 37 survived, and no mutant of those modules was killed only by a property test.
- **Texts got a rule,** in [the practices](mutation-testing-practices.md#a-surviving-mutant-of-a-text): test a text something relies on, and delete a message nothing reads, or one that tells no more than zod's default.
  - **Its own section, not under oxCrap's steps:** every survivor it was written for is in the app. The owner had a review's findings applied, among them this move and wording (relayed in a Claude Code session, 2026-12-10).
  - **A developer counts as a reader only when several checks could refuse,** as with the purchase time's two encode rules: the message says which one did. With one check, as with the participant id's pattern, zod's default says as much.
  - **Tested:** the seed's errors an agent reads, the MCP tool's descriptions, the purchase time's encode refusals, and names kept on devices or served by a route.
  - **Deleted:** the participant id's message, since callers read only whether an id parses, and its one check tells no more than zod's default; and the rate's `positive` message, which zod already takes from `z.number`'s.
  - **Why not pin every text:** a message no one reads has no requirement to take its expected value from.
- **Equivalents were removed by restructuring, not marked,** as "Delete dead code first" asks:
  - the currency code's output side checks membership of the known list, which holds only upper-case codes, in place of a regex and a refine that accepted the same strings;
  - the room path reads a parameter that isn't text as no room, in place of a fallback that did the same.
  - **A fresh-context subagent confirmed** each of these, and the two deleted messages, as unable to change what a person, an agent or stored data sees.
- **Mutants only service tests reached got unit tests:** the sync token's issuing, through a fake Liveblocks client, and the MCP guard's tool-call check, through a listing that the limit doesn't count.
- **The capped reader's `>` → `>=`** got an example test of a declared length equal to the cap.

## Where it lives

- **In `docs/engineering/testing/`, moved from `docs/engineering/`.** The session advised that `crap.md` stay in engineering, since a CRAP finding is a check on the code that is often fixed by refactoring or a `@crap-allow`, and that mutation testing was the stronger candidate, since it checks how strong the tests are and [property testing](property-testing.md) relies on it to show a property can fail. The owner said: "move mutation testing in this pr" ([recorded](https://github.com/DetweilerRyan/split/pull/154#issuecomment-7175415375)). `crap.md` later moved here too, as `crap-testing-practices.md`, which [testing conventions' sidecar](testing-conventions.meta.md#split-into-documents) records.
- **Its trigger stays in the engineering index's testing row,** since it fires when oxCrap's code changes, not only when someone sets out to test.

## What would reopen this

- **Running it in CI, or in the Stop hook,** once changed-lines runs prove fast. The first full run took 78 s.
- **The app,** after oxCrap. The receipt math and the seed codec were named first.
