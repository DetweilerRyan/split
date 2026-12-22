# Stop hook: reasons and sources

Why the Stop hook, [`stop-hook.ts`](stop-hook.ts) and the modules beside it, works the way [its README](README.md) describes. Read this only when changing or questioning the hook.

The hook came with the CRAP check, which the owner decided on [#63](https://github.com/DetweilerRyan/split/issues/63) and built on [#64](https://github.com/DetweilerRyan/split/pull/64). The owner asked in [review](https://github.com/DetweilerRyan/split/pull/64#discussion_r4660361387) for this sidecar and its README: "lets give the stop hook an md sidecar, effectively it's readme". The reasons below moved here from [`oxcrap/oxcrap.meta.md`](../oxcrap/oxcrap.meta.md).

## Its goal

The owner gave the hook its goal on #464 on 2026-12-18 ([comment](https://github.com/DetweilerRyan/split/pull/464#issuecomment-7847018412)): "make sure we document the goal of the stop hook so that you're enabled to make judgment calls and recommendations for how it continues to improve. the stop hook is meant to provide early incremental and deterministic feedback to agents while they work - not to be a full quality gate like the DoD gate is."

The owner then corrected the first wording of "incremental", which was "only what changed since the last stop", on #464 on 2026-12-18 ([comment](https://github.com/DetweilerRyan/split/pull/464#issuecomment-7847106181)): "your incremental rule, only what changed since the last stop, is a bit too strong becuase it would contradict the inclusion of the lint check". So a stop runs only when something changed, and what changed decides which checks run and on which files; a fast check whose rules need the whole repository, such as lint, may cover it; and a stop never repeats work that grows with the repository.

[The README's "Goal"](README.md#goal) states it, with a test for each property, and is the one place that does: other documents point to it.

- **Wrong: a check that is slow, or repeats work that grows with the repository,** such as `npm test` or every browser test.
- **Wrong: running the entry imports check at a stop.** The owner, on #464 on 2026-12-18 ([comment](https://github.com/DetweilerRyan/split/pull/464#issuecomment-7847149518)): "entry imports stays out because what it checks if very unlinkely to change with day to day tasks". It runs before pushing, in the definition of done.
- **Wrong: a flaky check,** such as WebKit, or motion on real time under load.
- **Wrong: treating the hook as a gate,** by blocking a session, exiting non-zero, or running everything so a quiet stop means the work is done.

How the decisions below follow from it, written after them:

- **Incremental:** a stop compares with the session's last stop, not `main`, [below](#it-checks-only-what-changed-since-the-sessions-last-stop), runs nothing when nothing changed, and runs only the tests the changed files need; oxCrap scores only the changed files. Lint covers the whole repository, since it's fast and its cross-file rules need it.
- **Early:** `npm test` and `npm run test:tooling` left the stop, and only the browser tests beside a change run, with the motion tests until #514.
- **Removed, the owner's call:** what the entry imports check guards is very unlikely to change in day-to-day work, so it runs only before pushing, [below](#decisions).
- **Not deterministic, so never run:** WebKit, whose failures came under load. From #514, motion tests don't run either.
- **Kept, since each is fast and deterministic:** lint, and from [#471](https://github.com/DetweilerRyan/split/issues/471) formatting and the type check, [below](#it-formats-then-lints-and-type-checks-before-the-tests). Formatting changes files, so it touches only the files changed since the last stop; lint and the type check cover the whole project, since they're fast and their rules cross files.
- **Not a gate:** the hook has always given advice, never blocked.

## Decisions

Each description of the hook below was checked against the modules in this folder on 2026-12-18, except where a bullet gives its own date. Until then the hook was one file, `scripts/stop-hook.ts`, with this sidecar as `scripts/stop-hook.meta.md`; [It's split into modules](#its-split-into-modules) says why it moved.

- **The hook is the project's own script, not a mode of oxCrap.** It's where this project's choices live: which folders count as changes, and what runs in which order. On 2026-11-23, #64 had it run `npm run lint`, `npm test` and `npm run oxcrap`, in that order. oxCrap stays independent of them, and of Claude Code. It began as oxCrap's `--hook` mode, and moved here when oxCrap stopped running the tests ([feedback](https://github.com/DetweilerRyan/split/pull/64#issuecomment-7085342018)).
- **It advises and never blocks.** #63 chose advice inside the session and a gate in CI, following research that recommended both ([Stop hooks](https://fbakkensen.github.io/ai/devtools/development/2026/03/27/quality-gates-for-coding-agents-how-stop-hooks-make-validation-mandatory.html)).
  - **It sends findings through `hookSpecificOutput.additionalContext`,** which the [hooks reference](https://code.claude.com/docs/en/hooks) describes as "non-error feedback for Claude". Plain output from a Stop hook never reaches Claude.
  - **Exit code 2 and `"decision": "block"` would block instead.**
- **It advises once per stop:** it stays quiet when `stop_hook_active` is true, which means Claude is already continuing because of a stop hook, except once after the gate, [below](#it-formats-then-lints-and-type-checks-before-the-tests). That guard is the real bound on how often it makes Claude continue: Claude Code's cap of 8 continuations in a row (`CLAUDE_CODE_STOP_HOOK_BLOCK_CAP`) resets on every tool call, so a continuation that calls a tool never reaches it, as the review of #473 found in the hooks reference on 2026-12-18.
- **It runs nothing when neither the app nor tooling has changed,** so a session that only touches docs isn't slowed by a test run.
- **It watches tooling too.** When the tooling tests left `npm test` ([#65](https://github.com/DetweilerRyan/split/issues/65)), a session editing `scripts/` would otherwise have had no advice. The owner said "Yes, watch scripts/ too" ([decisions](https://github.com/DetweilerRyan/split/issues/65#issuecomment-7091028227)).
  - **Lint runs once** for either.
  - **Beyond `src/`, `app/` and `scripts/`,** the session on #65 added, with [#66](https://github.com/DetweilerRyan/split/pull/66) on 2026-11-23, the root files each suite depended on: `vitest.config.ts`, `vitest.config.browser.test.ts` and `.oxcraprc.json` for the app; `vitest.tooling.config.ts`, `.oxlintrc.json`, and `.rev-dep.config.jsonc` with its test, for tooling; and `package.json` for both, since scripts and dependencies live there. Later changes added more. The owner had said an app change is `src/` or `app/`, "as now", so the pull request lists these under "Decisions made". `.oxcraprc.json` left the list on 2026-12-18: the hook scores only changed files, so a change to the config alone gives it nothing to score.
- **On Windows, npm runs through a shell,** because it's `npm.cmd` there, which Node won't start without one. From 2026-12-18 the hook passes arguments with spaces and brackets, such as `browser (chromium)` and `app/r/[room]/`, so it wraps each such argument in double quotes for that shell. No test covers this: the tests run on Linux.
- **It doesn't run the entry imports check.** The owner decided on #464 on 2026-12-18 ([comment](https://github.com/DetweilerRyan/split/pull/464#issuecomment-7846921956)): "let's remove the entry-imports check from the stop hook. leave it to only run in the definition of done check before pushing". It stays one of the definition of done's twelve checks. [Its goal](#its-goal) gives the reason, and the wrong example.
  - **Until then it ran on every app change,** as the owner decided on #297 ([decisions](https://github.com/DetweilerRyan/split/pull/297#issuecomment-7558854857)), whether the tests passed or not: 4 to 5 s a stop, measured on 2026-12-18. The check ran inside `npm run lint` until #297 moved it to a script of its own on 2026-12-09, since it needs a Turbopack compile.
  - **`instrumentation-client.ts`, `next.config.ts` and `tsconfig.json` still count as app changes,** the session's call: they joined for the check, which reads Next's graph they shape, and they still run lint, which reads `tsconfig.json` for its type-aware rules, and any test beside them. Not taken: dropping them, which would leave a change to them unlinted until the definition of done.
- **It runs no story,** changed, beside a change or importing a changed helper. The owner decided on [#518](https://github.com/DetweilerRyan/split/issues/518), on 2026-12-22, that stories are "given the same treatment as the motion tests", and that treatment included the hook. Stories run on real time, so they can fail on a busy machine. [Stories' sidecar](../../docs/engineering/stories.meta.md#run-only-for-a-change-that-could-affect-them) has the rest.
  - **Option not taken: the stories beside a change,** which the hook ran until then. One story file took 5 to 6 s, and a helper 12 of them import took a stop over a minute.
  - **Cost:** a component change can break its story, or add an axe violation, unnoticed until the definition of done.
- **It runs no motion test,** from [#514](https://github.com/DetweilerRyan/split/issues/514), on 2026-12-22. The owner, in a Claude Code session that day, on taking them out of `npm test` and the definition of done: "yes, file it and start, including the stop hook." [Motion testing's sidecar](../../docs/engineering/testing/motion-testing.meta.md#run-only-for-a-change-that-could-affect-them) has the rest of their words. A stop's oxCrap then scores a changed file without the coverage only a motion test gave, as `npm run oxcrap` does. Wrong: running the motion test beside a changed component at a stop, or those that import a changed helper.
- **Until then it ran the motion tests beside a change,** never all of them. The owner decided on [#409](https://github.com/DetweilerRyan/split/pull/409#issuecomment-7723672703), on 2026-12-15: "run them alone but let's not run them everytime we stop". On 2026-12-18, on #464, the owner decided a stop runs a changed file's "own browser and motion tests", for oxCrap's coverage, [below](#it-scores-the-changed-files-with-oxcrap). Until #514, they ran one file at a time, after the others, in the `motion` project's own order, and the definition of done ran them all. WebKit is left out, as the session's call on #405, on 2026-12-15, following the first decision.
- **No skill.** A hook defined in a skill runs only after the skill is invoked, a hook can't invoke a skill, and [`AGENTS.md`](../../AGENTS.md) sends every agent to `docs/engineering/` for procedures.

## It checks only what changed since the session's last stop

The owner asked for this in a Claude Code session on 2026-12-17 and 2026-12-18:

- "while the reivews are running go ahead and investigate whey the stop hook is taking so long to run. ideally it should be well under a minute"
- The session recommended: "check only what changed since the last stop: lint, imports, the unit tests it affects, and the browser tests beside it. ... The full tests and complexity check would still run before a pull request is done, but you'd hear about those problems later." The owner answered: "yes, change the stop hook".

### Why the hook was slow

Measured on 2026-12-17 in the sandbox (16 cores), on a branch with app and tooling changes: each of about 15 stops in one session took 260 to 330 s.

- **It ran `npm test` twice at every stop.** The first run left out the motion tests, so oxCrap scored `animationsWithin`, in `animations.testing.ts`, with no coverage: CRAP 56. Only the motion tests cover it. The hook then ran `npm test` again in full, 150 to 176 s, as it did for any finding on the partial report. The full run's oxCrap found nothing. The file was the same on `main`, so every app stop on every branch paid for both runs.
- **It ran `npm run test:tooling`, 39 s, at every stop,** since it compared with the merge base with `main`, and the branch had changed tooling.
- **The browser project takes about 60 s however many workers it has,** since one file, `Sheet.browser.test.tsx`, took 60 s alone on 2026-12-18: 46 tests of more than a second each. Every other browser test file took about 2 s.
- **`vitest related` doesn't narrow a browser project:** given two sync modules on 2026-12-18, it ran all 54 browser test files.
- **The rest was quick,** on 2026-12-18 with the machine idle: lint 3 s, the entry imports check 4 to 5 s, the whole `unit` project 4 s without coverage and 6 s with, all the tooling unit tests 4 s, the tooling real tests 31 s, oxCrap's features 5 s, every story 14 s.

### Decisions

- **It compares git trees of the working copy.** Each stop builds one with `git add --all` and `git write-tree`, in an index of its own (`GIT_INDEX_FILE`), and `git diff --name-only` gives the files that differ from the last one. A tree takes in every file git doesn't ignore, so an edit counts however it was made, and a new or deleted file does too. It took 0.15 s on 2026-12-18.
  - **It replaced the fingerprint,** a hash of the commit, `git diff HEAD` and untracked files, which said that something had changed but not what.
  - **A commit of what the last stop saw changes no file,** so it no longer makes the hook check again. A commit, checkout or rebase that changes files does.
  - **The tree and its new files' contents stay in the repository as objects nothing refers to,** until git's own garbage collection removes them, after two weeks by default. A record whose tree is gone counts as no record.
  - **Where it's kept:** one file per `session_id`, in `git rev-parse --git-path claude-stop-hook`. That keeps it out of the working tree, uncommitted and per worktree. It's saved before the checks run, so a failure is reported once, and again after the next change. Files older than 7 days are deleted. From #471 it holds a second tree while a stop's checks fail, [below](#it-formats-then-lints-and-type-checks-before-the-tests).
  - **It also guards against a reported bug,** where `stop_hook_active` stays false on repeated fires ([issue #54360](https://github.com/anthropics/claude-code/issues/54360), closed without a fix): unchanged work stays quiet whatever that flag says.
  - **Why not compare with `main`:** an [independent review](https://github.com/DetweilerRyan/split/pull/64#issuecomment-7087852542) of #64 noted that every stop on a branch with changes then ran the whole suite, Q&A turns included. The fingerprint, which the owner asked for then ("add the fingerprint and fix the review findings"), kept unchanged stops quiet. A changed stop still checked the whole branch.
- **A SessionStart hook records the first tree,** so a session's first stop checks what the session changed, not the whole branch.
  - **What the [hooks reference](https://code.claude.com/docs/en/hooks) said on 2026-12-18:** SessionStart fires "when a session begins or resumes", with `source` one of `startup`, `resume`, `clear`, `compact` and `fork`. Its input has `session_id`, `cwd` and `hook_event_name`, as a Stop hook's has. It can't block, and Claude Code adds its plain standard output to Claude's context.
  - **It never replaces a record,** since a resume and a compaction also fire it, and what the session changed before them is still unchecked. The reference doesn't say whether `session_id` survives a resume or a `/clear`. If it doesn't, the session records the working copy as it is then, which is right for a session that has changed nothing yet.
  - **It's the same script,** which reads `hook_event_name` from its input, so both hooks share how a tree is built and where it's kept.
  - **It prints nothing, even when it fails,** since its output would go into Claude's context. It writes why on standard error.
  - **Without a record, a stop falls back to the merge base with `main`,** as a session has none when it started before the SessionStart hook existed, or when the hook is run by hand.
- **It runs `vitest related` for files in `src/`, `app/`, `scripts/` and `e2e/`,** which runs each test it's given and each test that imports a module it's given. A change to a module many others import still runs many tests: `amount.ts` ran 35 unit test files, in 4 s.
- **It names the tests beside each changed file too.** A real test runs its module as a program, without importing it, and `vitest related` doesn't narrow a browser project. So a file's name is the only tie: a test in the same folder, named for the same module up to the first dot.
- **A file that can affect every test runs only the tests beside it,** such as `package.json`, a Vitest config, `tsconfig.json` or a file in `.storybook/`. All it could rightly run is everything, which is what the owner asked the hook to stop doing. The definition of done runs everything before a pull request is done.
  - **Such a file is never given to `vitest related`.** Vitest's `forceRerunTriggers` default, `**/package.json` and `**/{vitest,vite}.config.*`, makes `related` run every test when given a matching file. `vitest.config.real.test.ts` matches it too: given that one test, `related` ran all 27 tooling real test files. So a test outside the source folders is named to `vitest run`.
- **It runs Vitest through `npm exec`,** not `node node_modules/vitest/vitest.mjs`. Run without npm on 2026-12-18, 68 of the tooling real tests failed: each starts oxlint, which said "Failed to find type-aware linter executable".
- **It doesn't run `npm test` or `npm run test:tooling`.** The definition of done runs both.
  - **`SPLITSMART_QUICK_TESTS` went with them.** It existed so the hook's `npm test` could leave out the motion tests and WebKit, and `vitest.config.ts` read it. Nothing else set it.
  - **oxCrap's features don't run either:** they're `test:tooling`'s Playwright run, not Vitest's, and nothing ties a changed file to a scenario.
- **The advice says what the hook compared with,** so Claude doesn't read a quiet stop as the whole definition of done passing.

## It scores the changed files with oxCrap

The session first took oxCrap out of the stop, since a partial run's coverage had given a false finding. The owner answered, on #464 on 2026-12-18: "i don't like taking oxcrap out of the stop hook". Asked what made the false finding, the session found two things:

- **The hook's first run on `main` left out the motion tests** (`*.motion.browser.test.tsx`).
- **The finding was in a test helper only those tests use:** `animationsWithin`, in `app/r/[room]/_room-view/animations.testing.ts`, CRAP 56. oxCrap and coverage left out `*.test.*` and `*.stories.*`, but not the `*.testing.ts(x)` helpers.

The owner decided ([comment](https://github.com/DetweilerRyan/split/pull/464)):

1. **"Yes, changed files only".** The Stop hook keeps oxCrap. At each stop it scores only the app or tooling files changed since the last stop, using coverage from the tests the hook ran for them: the ones that import the change, plus its own browser and motion tests. So the hook's Vitest runs write coverage. The twelve checks still score everything. Wrong: dropping oxCrap from the stop because a partial run's coverage can make a function look less covered than it is.
2. **"Leave them out".** `*.testing.*` joined `.oxcraprc.json`'s `ignorePatterns` and `vitest.config.ts`'s `coverage.exclude`, like `*.test.*` and stories, since they're test support code. That removed the false finding at its root. `scripts/oxcrap/.oxcraprc.json` was left as it was: oxCrap has no test helper.

Later the same day the owner added, on #464: "make sure that scoping oxcrap to changed files is a commandline arg and not it's default behavior". So oxCrap's defaults don't change: `npm run oxcrap`, `oxcrap:app` and `oxcrap:tooling` score everything their config's `files` match. The hook works out what changed, and names those files as oxCrap's existing `<path>...` arguments. Wrong: a changed-files mode, a git lookup or an environment variable inside oxCrap, or a `files` in `.oxcraprc.json` or an npm script narrowed to changed files.

### Decisions

- **The hook names oxCrap only the changed files its config scores.** oxCrap scores every file named on its command line, whatever `ignorePatterns` says. oxCrap can't be imported from outside `scripts/oxcrap/` ([dependency direction](../../docs/engineering/dependency-direction.md)), so the hook can't ask it. From 2026-12-18 it reads the two configs' `files` and `ignorePatterns` itself, [below](#packages), where it had copied their rules into two functions, `scoredInApp` and `scoredInOxCrap`.
- **Coverage comes from the projects `npm test` takes it from:** `unit` and `browser (chromium)`, `motion (chromium)` too until #514, and for oxCrap itself the tooling unit tests. So the `real` project runs in a `vitest related` of its own with coverage off, which took 1.3 s on 2026-12-18 with no test to run. [CRAP testing practices](../../docs/engineering/testing/crap-testing-practices.md#where-findings-come-from) forbids adding their coverage.
- **One report for oxCrap, from one Vitest run.** When a changed file has both unit tests that import it and browser or motion tests beside it, the browser run runs those unit tests again, named from the first run's JSON report. A unit test file took 0.5 to 1 s on 2026-12-18.
  - **Not taken: merging two runs' reports.** Vitest's `--merge-reports` merged them, but each run's report holds every file in `coverage.include`, and one no test loaded is mapped coarsely: merging it with a run that loaded the file lowered `InviteCard`'s coverage from 94% to 85%, measured on 2026-12-18. Merging by hand would need the hook to read istanbul's format.
  - **Not taken: one oxCrap run per report,** which would score a file both kinds of test cover as if half of them ran.
- **Each run writes its report in a folder of the hook's own,** made with `mkdtempSync` in the system's temporary folder, never in `coverage/` or `coverage-tooling/`, which `npm run oxcrap` reads: a partial report there would give the definition of done false findings. The hook deletes the reports after oxCrap has read them, and the advice shows each Vitest run with coverage off, so Claude running one again doesn't replace `coverage/` either.
- **oxCrap runs after every test run, and from #471 only when every test the stop ran passed,** [below](#it-formats-then-lints-and-type-checks-before-the-tests). Until then it ran when the runs with coverage passed. oxCrap refuses a report older than a file it scores, and a run that fails writes no report. The advice then says oxCrap didn't score the files, and why.
- **The advice says oxCrap's coverage is partial, and names the full check.** A function covered only by a test that neither imports the changed file nor sits beside it scores higher at a stop than in the definition of done.
- **A browser test of a changed file that sits elsewhere doesn't run,** since `vitest related` doesn't narrow a browser project.
- **oxCrap scores only the changed files a test the hook ran loaded,** any line of which the report shows run. The independent review on 2026-12-18 appended `// probe` to `app/r/[room]/_room-view/usePeopleInPlace.ts`: with no test beside it, and the browser and motion tests that cover it importing it from elsewhere, the report was unit-only and oxCrap gave 7 findings at 0% coverage, CRAP 56 to 72. That's the false finding the owner rejected. The advice names such files and the full check instead. A file nothing imports yet is named the same way, so a new untested module still shows in the advice.
- **A changed test helper runs the tests and helpers that import it,** found with `rev-dep imported-by`, and on through helpers that import it. Until the split it used `git grep --untracked` for the helper's name and a regular expression over each match's imports. Lint lets only tests, stories and helpers import a helper. The review made `animationsWithin` wait 0 ms: `RoomBar.motion.browser.test.tsx` failed, and the stop said nothing, since `vitest related` follows imports only in the Node projects, and the record, written before the checks, keeps that stop from reporting it later.
  - **The owner decided to run all of them,** on #464 on 2026-12-18 ([comment](https://github.com/DetweilerRyan/split/pull/464#issuecomment-7829941328)): "Run all its importers". A widely used helper makes a slow stop: `viewerLocale.testing.tsx`, imported by 15 browser tests, 2 motion tests and 12 stories, took 78 s once, with the load average at 17. Helpers change rarely, and #438 should make browser tests much faster. Since #514 and #518, that leaves out motion tests and stories. Wrong: capping the importers to keep a stop under a minute.
- **A deleted or renamed module's importers' tests don't run:** nothing is left to name to `vitest related`. Lint and the type check, in the definition of done, report what still imports it.
- **Its temporary index and coverage reports go in folders `mkdtempSync` makes in the system's temporary folder,** not in the records folder under names built from the process id. The Windows host and the sandbox share the checkout, so two processes there can have the same id. The prune touches only records, named with no dot, and skips one another hook deleted first: the review saw `ENOENT` in 8 of 240 SessionStarts run at once before.
- **A killed hook's temporary folders are deleted after a day,** at any later start or stop, since a hook deletes its own only when it finishes. The review of the split found them left behind. Only names starting `splitsmart-stop-hook-` are touched; the system's temporary folder holds other programs' folders. A day is far longer than any stop takes, so a running hook's folder is never deleted.
- **Input it can't read goes to standard error only,** as a SessionStart failure does: it may be a SessionStart's, whose output goes into Claude's context.
- **A session that starts in the main checkout and works in a worktree has no record in the worktree,** so its first stop there compares with the merge base. Not taken: falling back to the main checkout's record for the same `session_id`, which is a tree of another working copy, often another branch, so comparing with it would name every file the branches differ in.

## It leaves out what `origin/main` changed

On 2026-12-18 a coordinating session pulled `main` after #473 and #474 merged. Its next stop checked both pull requests' changes, ran past the 180 s time limit and was killed ([#476](https://github.com/DetweilerRyan/split/issues/476)). The record counted every change to the working copy as the session's, a pull's included.

The owner decided on #476, in a Claude Code session on 2026-12-18, after web research on how tools choose the baseline for "what changed" ([comment](https://github.com/DetweilerRyan/split/issues/476#issuecomment-7853540720)):

1. **"(c) Per file".** A stop checks every file that differs from `checked`, except a file that only `main` changed. H0 is the `HEAD` commit when `checked` was taken, now recorded with it, and H1 the `HEAD` now; B0 = `merge-base(H0, origin/main)` and B1 = `merge-base(H1, origin/main)`. "A file is left out when `diff(B0, B1)` changed it, `checked` still had B0's version of it, and the working copy has B1's version." "If B1 doesn't descend from B0, use the plain `checked` diff. A first stop with no record keeps using the merge base." "Use `origin/main` only, never a local `main`."
2. **"Accept, document it"** ([comment](https://github.com/DetweilerRyan/split/pull/480#issuecomment-7855324543)), on #480 on 2026-12-18, on the review's finding that the rule leaves out a session's own unchecked change once it reaches `origin/main` by any route: a push, or its pull request merged by squash or by a merge commit, then pulled. "Lint and the type check still run, and a merged pull request has already passed all twelve checks." So the README states the general case, not only a push to `main`.
3. **"Yes, lint and types only".** After a pull that brings no change of the session's own, the stop "still runs lint and the type check, to catch upstream changes that break the session's code. Tests and oxCrap don't run." This replaced the issue's "A stop right after a fast-forward pull of `main`, with no other change, runs nothing."

The research, read 2026-12-18: [Nx affected](https://nx.dev/ci/features/affected) and [nx-set-shas](https://github.com/nrwl/nx-set-shas), [Turborepo run](https://turborepo.dev/docs/reference/run), [Jest CLI](https://jestjs.io/docs/cli) (`--changedSince`), [Vitest changed](https://vitest.dev/config/changed), [lint-staged](https://github.com/lint-staged/lint-staged), [pre-commit](https://pre-commit.com/) and [git diff --merge-base](https://git-scm.com/docs/git-diff). Every tool there leaves out upstream through the merge base. Only nx-set-shas keeps a last-passing baseline, and only on `main`. None combines the two, as the hook does.

### No library

The owner asked for a formal evaluation of libraries for the rule, "have an agent formally evaluate our options not just limited ot the ones you've listed here", and decided on #476 on 2026-12-18 ([comment](https://github.com/DetweilerRyan/split/issues/476#issuecomment-7853954541)): "go with the recommendation". So the hook builds the rule with the git commands `changes.ts` already runs, and no dependency was added. The [evaluation](https://github.com/DetweilerRyan/split/issues/476#issuecomment-7853690628), following [Choosing and adding dependencies](../../docs/engineering/dependencies.md), measured the rule's core on this repository, the median of 10 runs:

- **Plain git: 60 ms,** with about 15 more lines and no concern.
- **es-git 0.7.0: 209 ms.** No ancestry check and no index of its own, an asynchronous API, a 9.5 MB native binary per platform, and one npm publisher.
- **isomorphic-git 1.45.14: 746 ms.** It can't write a tree of the working copy, hashed a file with CRLF line endings differently from git, failed on the sandbox's git alternates, and had 3 high advisories in November 2026.
- **simple-git 4.3.0:** the same `git` commands, asynchronously, with 10 command-execution advisories since 2022.

The trial gave the same files with all three on a repository with a rebase, CRLF line endings, a symlink and a mode change. The evaluation dropped others before the shortlist, each for a reason it gives: among them nodegit, which compiles at install, dugite, which downloads git, and Nx's and Turborepo's affected commands, which are whole build systems.

### Decisions

- **The rule works on `checked`, so catch-up holds.** A failing check from before a pull still runs at the stop after it, since its files still differ from `checked`; the pull's files don't join it. `recent`, what the hook formats, leaves out the same files, so it never formats `main`'s.
- **A file the session changed still counts when `main` changed it too,** since `checked` didn't have B0's version or the working copy doesn't have B1's: a rebase or merge that combines both, a conflict the session resolved, and a change of the session's own that a merge replaced with `main`'s version.
- **The record keeps a `head` line, the commit at `seen`, and a `checked-head` line when the commit at `checked` differs.** `checked` moves to `seen` with its commit, so both are kept. A record with a `checked` from an older hook, which recorded no commit, or with a commit git doesn't know, leaves nothing out, as when B1 doesn't descend from B0, at every stop until one passes. Its first stop writes `checked-head none`, which the hook reads as no commit and never gives to git, where a branch could have that name, so the commit at `seen` is never taken for `checked`'s: the review of #480 found that it was, which left out files on a later pull that `checked` never had at B0's version.
- **The stop marks itself `started` when it runs lint and the type check after a pull,** as for any stop with something to check, so a kill there counts as a crash.
- **Cost:** every stop reads `HEAD` with one `git rev-parse`. A stop with a change whose `HEAD` moved since `checked` also reads `origin/main` and runs `git merge-base` twice, and only when the merge base moved, `git merge-base --is-ancestor` and three `git diff --name-only`. A stop whose `HEAD` didn't move asks git nothing more, since B0 is B1: the review of #480 measured 8 git commands at an ordinary stop growing to 12, 20 to 35 ms, without this.
- **Not taken: checking a file the session put back to B0's version against B1.** After a pull, such a file matches `checked` again, so it doesn't count, though it now undoes what `main` changed. Catching it would mean comparing the working copy with B1 too, which counts every file the branch changed. The review of #480 noted it; the definition of done runs every check.
- **Not taken, the session's options before the owner's decision:**
  - **Leaving out what differs from the merge base now** (`diff(seen, tree)` ∩ `diff(B1, tree)`): a session that reverts its own change, or deletes a file it made, back to `main`'s version would change nothing the stop checks, so lint wouldn't run on what the revert broke.
  - **Moving the record's trees onto the new merge base,** rebuilding each with the files the session hadn't changed taken from B1: the same files in the end, but it rebuilt trees at a stop, and the owner's rule compares paths alone.
  - **Only a fast-forward on `main`** (the issue's first example, the new `HEAD` an ancestor of `origin/main`): it misses a rebase, and a merge of `main` into a branch.
  - **A local `main` as well as `origin/main`:** a local `main` can hold commits nothing has checked, such as the session's own.

## It formats, then lints and type checks, before the tests

The owner decided the order on [#471](https://github.com/DetweilerRyan/split/issues/471), in a Claude Code session on 2026-12-18 ([comment](https://github.com/DetweilerRyan/split/issues/471#issuecomment-7846809709)): "fix them in place, only changed files. then run lint and typecheck. if there are lint errors or typecheck failures then the hook should stop and report to the agent to fix the errors and failures. only run the tests if lint and typecheck passes."

And, the same day ([comment](https://github.com/DetweilerRyan/split/issues/471#issuecomment-7846866987)): "so, oxcrap runs last after the tests all pass and only if they pass".

The owner then decided the scope of formatting twice more on [#473](https://github.com/DetweilerRyan/split/pull/473), the same day:

1. "only changed files", the first decision above.
2. "oxfmt is fast. should we jsut format everything just as we lint everything", then "Format everything" ([comment](https://github.com/DetweilerRyan/split/pull/473#issuecomment-7850062836)), which ran `npm run format` on the whole repository.
3. "Back to changed files" ([comment](https://github.com/DetweilerRyan/split/pull/473#issuecomment-7850346360)), after research found no published hook that formats the whole repository: every example formats the file just edited. It also found that a background subagent can still be editing in the same checkout when the main session's Stop hook fires.

So a stop runs, in order: formatting of the files changed since the session's last stop; `npm run lint` and `npm run typecheck`; the tests, only if both pass; oxCrap, only if every test passed. Until #471 a lint failure came first in the advice, but the tests still ran, and oxCrap was skipped only when a run with coverage failed.

- **Wrong: formatting after the other checks.** Lint and the type check would then report what formatting fixes, and the tests would run code that's about to change.
- **Wrong: formatting the whole repository,** or any file the session didn't change since its last stop. No published hook does, and it can rewrite a file a background subagent, or another person in a shared checkout, is still editing.
- **Wrong: formatting on each edit, or each batch of tool calls,** with a `PostToolUse` or `PostToolBatch` hook, instead of at a stop. It misses edits made through the shell, it adds a second hook, and it rewrites files between Claude's own edits.
- **Wrong: running the tests while lint or the type check fails.** The owner's words: "only run the tests if lint and typecheck passes."
- **Wrong: scoring with oxCrap while a test fails,** a `real` test included, though it writes no coverage. The owner's words: "only if they pass".

### Decisions

- **It formats the files changed since the session's last stop, `seen`, not since `checked`,** the session's call from the review of #473, which the owner's "Back to changed files" kept. A file the session changed earlier and the hook already saw is left as it is, such as one the owner edits in an editor meanwhile. **A first stop with no record formats nothing,** since everything since the merge base would include uncommitted work from before the session.
- **Path handling, from the review of #473:**
  - **oxfmt runs in batches of at most 24,000 characters of paths,** and `git add` too when the hook records its formatting, under the 32,767 Windows allows a program started without a shell. Measured on 2026-12-18, a first stop on a long branch could pass more.
  - **Each path starts `./`.** oxfmt read a path starting `!` as a pattern to leave out, which formatted the whole folder, and one starting `-` as an option.
  - **`git add` reads each path literally,** with `GIT_LITERAL_PATHSPECS=1`, when the hook records its formatting: otherwise a path starting `:` is pathspec magic. The re-check of #473 found it.
  - **A symlink is skipped,** checked with `lstat`: oxfmt formatted the file it points to, and one to a folder threw `EISDIR`.
  - **oxfmt is never run with no file,** since then it formats the whole repository.
- **oxfmt runs from its own `bin/oxfmt` on the Node running the hook,** found beside the hook as rev-dep is, in 0.1 s, not through `npm exec`, which took 0.5 s on 2026-12-18. `--no-error-on-unmatched-pattern` skips a file it doesn't format, such as a shell script, or one its config ignores, such as `package-lock.json`.
- **`format-features.ts` runs once for each changed `.feature` file,** since it stops at the first file it can't parse.
- **A file the formatter can't parse is reported, and the stop carries on.** oxfmt formats the other files it's given and exits 2, measured on 2026-12-18. Lint and the type check report the syntax error too.
- **The hook's own formatting goes into `seen`, for the files it reformatted only,** built from `seen` with those files added, in an index of its own. So the next stop doesn't count it as the session's change, and an edit made to another file while the hook ran, such as by a background command, still counts. An edit made to a file the hook reformatted, in the moment between its formatting and the record, is taken in with the formatting and isn't checked. Not taken: recording the whole working copy again, which would take in such an edit to any file.
- **It names the files it reformatted only beside other advice.** The owner, on #473 ([comment](https://github.com/DetweilerRyan/split/pull/473#issuecomment-7849691400)): "Stay quiet". They're no failure, advice makes Claude continue its turn, and Claude Code already tells Claude when a file it read changes.
- **The record keeps two trees from #471: `seen`, what the last stop saw, and `checked`, what the last stop at which lint, the type check and every test passed saw.** The session's call, which the owner confirmed on #473 ([comment](https://github.com/DetweilerRyan/split/pull/473#issuecomment-7849691400)): "Yes, catch up". With one tree, a stop after the gate would check only what changed since it: a session that fixes a type error in another file would never run the tests of the file it first changed. So `checked` stays put while one of those fails, and a stop checks what changed since it. `seen` still moves at every stop, so a stop at which nothing changed stays quiet, and a failure is reported once until the next change.
  - **What moves `checked`:** lint, the type check and every test passing, and a stop whose changes are all outside the app and tooling, which runs none of them. A formatting failure and oxCrap's findings don't hold it back, so each is reported once; a formatting failure in code fails lint or the type check too.
  - **A stop at which the hook itself throws moves `checked` too,** the session's call from the review of #473, which the owner's decision recorded, so a crash on what changed can't repeat at every stop. It does for any crash, the environment's included, such as missing `node_modules`, as the re-check of #473 noted. The trade-off: what changed before such a crash goes unchecked until the definition of done, even when the crash had nothing to do with it. Telling a crash the changes cause from the environment's isn't reliable, and a crash that repeats at every stop costs more.
  - **A stop killed before it finishes moves `checked` too,** from the re-check of #473: a kill, such as at the time limit, runs no code, so without this a session that never passes would rerun a growing set at every stop, and could be killed again each time. So a stop with something to check marks the record `started`, and clears the mark when its checks end, however they end. The next stop that still finds the mark treats the stop before as a crash, and says so once. A stop with nothing to check marks nothing, so it's never taken for a killed one.
  - **A stop with no change does nothing,** not even mark its checks as passed: otherwise a quiet stop would drop what's still to check.
  - **A first stop with no record keeps comparing with the merge base until a stop passes,** marked `main` in the record, so the advice still says "since the branch left main". The review of #473 found it said "or its start".
  - **The gate's line after a follow-up says the tests run "at your next stop after this turn that changes a file",** not "at the next stop", since the next stop in that turn is a quiet follow-up. The re-check of #473 found it.
  - **The record is one tree id when the trees are the same and nothing's marked,** as an older hook writes it. Otherwise it's `seen`, `checked`, then a line for each mark. From #476 a `head` line follows, and a `checked-head` line, [above](#it-leaves-out-what-originmain-changed).
  - **Not taken: not advancing the record at all while the gate fails.** Every stop would then lint and type check again, and repeat the same advice, while nothing changed, such as on a question-and-answer turn.
- **A follow-up stop runs once more after the gate.** The owner, on #473 ([comment](https://github.com/DetweilerRyan/split/pull/473#issuecomment-7850025697)): "Run once more after a gate". The review found that after the gate Claude fixes the error, and its next stop, with `stop_hook_active` true, was quiet, so the tests never ran in that turn. Now the record marks a stop that ended at the gate, and a follow-up stop runs every step once. Its own gate isn't marked, so a turn gets at most one more round, and a second follow-up is quiet, however many tools Claude called in between. Wrong: a follow-up after every failure, which can loop, since Claude Code's own cap resets on every tool call.
- **A time limit of 180 s,** the session's call on #473 ([comment](https://github.com/DetweilerRyan/split/pull/473#issuecomment-7850346360)), in `.claude/settings.json`. Claude Code's default is 600 s, and the slowest stop measured took 78 s. A stop killed at the limit counts as a crash, above. The README says how to reset the record to check the whole branch again.
- **Lint and the type check both run before the gate,** so the advice lists every error at once, as the issue asks.
- **The gate's line comes last before the advice's usual two lines,** not after them: the advice's last line stays "This is advice; the definition of done fails on each of these."
- **The type check is the whole project's `tsc --noEmit`,** 1.3 s on 2026-12-18.
  - **It doesn't reuse TypeScript's cache,** since `tsconfig.json` turns `incremental` off from 2026-12-21, as [`tsconfig.meta.md`](../../tsconfig.meta.md) says. That adds about 0.1 s to a stop, which always follows a change.

## It's split into modules

The owner asked on #464 on 2026-12-18 ([comment](https://github.com/DetweilerRyan/split/pull/464#issuecomment-7830423079)): "the stop hook script is getting large in 646, it should be split apart so that it's constituent parts may be tested on their own. also, are there any npm packages we can add as a dev dependency that would make it's implementation easier" ("646" read as #464). On the branch, `scripts/stop-hook.ts` was 711 lines, against 256 on `main`, and its real test 895.

The owner decided ([comment](https://github.com/DetweilerRyan/split/pull/464#issuecomment-7831142745)): "Approve the split". `scripts/stop-hook/` follows `scripts/check-entry-imports/`:

- **A thin entry point, `stop-hook.ts`,** which reads its input, runs `run.ts` with the real git, Vitest, oxCrap and file system, and prints.
- **`run.ts` puts the steps together, with what runs a program or reads a file passed in,** so its tests pass fakes and run in the tooling unit project.
- **`input.ts`, `changes.ts`, `select.ts`, `vitest.ts`, `crap.ts` and `advice.ts`,** each with its own tests. `select.ts` returns a plan and runs nothing. `changes.ts` is tested on throwaway git repositories, since it's git.
- **`command.ts` is the session's addition,** holding starting a program, quoting an argument and the hook's temporary folder: `changes.ts`, `vitest.ts` and `crap.ts` start programs, and `advice.ts` quotes as the shell does. Not taken: a copy in each, or putting them in `run.ts`, which would make every module depend on it.
- **`tools.ts`, also the session's, gathers the real tools,** and the entry point imports it and `run.ts` only once it has read its input, and only at a stop. A start imports `changes.ts` alone, which needs only git, and finds rev-dep only when it runs it, so a start records the working copy even when `node_modules` is missing, as in a checkout before `npm ci`. A missing package at a stop is reported as any other failure, as advice with exit code 0, and the advice says to run `npm ci`. Imported at the top, it crashed the hook with exit code 1, since the hook now imports `jsonc-parser` and `ignore`, where before it imported only Node's own modules; and the review of the split found a start then recorded nothing. Not taken: building the tools in the entry point, which then couldn't import them late without importing each module by hand.
- **The real test went from 38 cases to 13,** each running the whole hook. The rest moved to the modules' tests. The split was checked by running the 38 old cases against the new modules before cutting them, which all passed, and by breaking each module by hand, [below](#measurements).

### Packages

The owner decided ([comment](https://github.com/DetweilerRyan/split/pull/464#issuecomment-7831142745)): "Approve". No package was added; the hook uses three it already had.

- **`rev-dep imported-by` finds a changed test helper's importers,** in place of `git grep` and an import regular expression. rev-dep 3.3.0 was already a direct dependency, run by `npm run lint`. It follows `tsconfig.json`'s `paths`, so `@/` imports too, and reads files git doesn't track yet, but not those `.gitignore` lists, as `git grep --untracked` did. It took 0.25 s a helper on 2026-12-18. The hook runs its `bin.js` on the Node running the hook, resolved from the hook's own folder, so no `npm exec` is needed.
- **`jsonc-parser` and `ignore` read the two `.oxcraprc.json` files,** as oxCrap itself reads them, in place of `scoredInApp` and `scoredInOxCrap`, which copied their rules. Both were already direct dependencies. `files` is matched with Node's `path.matchesGlob`, which shares the glob syntax of the `fs.globSync` oxCrap searches with. A config that doesn't set `files` or `ignorePatterns` gets oxCrap's defaults, which `crap.ts` copies, since neither config leaves them out.
- **Considered and rejected:**
  - **`istanbul-lib-coverage`,** to read the coverage report: not installed, and the hook only asks whether any statement of a file ran, which is a few lines over the report's JSON.
  - **`tinyexec` and `execa`,** to run programs: both run them asynchronously, and the hook runs one thing at a time with `spawnSync`. `tinyexec` is installed only through other packages, so using it would still mean adding it.
  - **`tinyglobby` and `picomatch`,** to match `files`: Node's own `path.matchesGlob` matches as oxCrap's search does, and another matcher could disagree with it on an edge case.
  - **`simple-git`,** for the git commands: it wraps the same eight commands, and the temporary index needs `GIT_INDEX_FILE` passed in either way.

### Not now: browser and motion tests that import a change from elsewhere

From #514, this is about browser tests only, since [the hook runs no motion test](#decisions).

The owner decided ([comment](https://github.com/DetweilerRyan/split/pull/464#issuecomment-7831142745)): "Not now". A stop doesn't run the browser and motion tests that import a changed module from another folder, only those beside it by name. `vitest related` doesn't narrow a browser project, so finding them would need rev-dep followed through every module, and running them would make many stops slow until [#467](https://github.com/DetweilerRyan/split/issues/467), which runs browser tests on simulated time, is done. Revisit after it.

### It drops the `GIT_*` variables that name a repository

Since [#496](https://github.com/DetweilerRyan/split/issues/496), on 2026-12-19. [#490](https://github.com/DetweilerRyan/split/issues/490) had first asked what the hook does with an inherited `GIT_DIR` or `GIT_INDEX_FILE`, and left it alone.

- **What it did before,** checked that day with git 2.47.3 in throwaway repositories:
  - With `GIT_DIR` naming the session's own repository and the session in `src/`, a stop after an edit that fails lint printed nothing. So did one with a relative `GIT_DIR`, and one in a linked worktree's `src/` given that worktree's own `GIT_DIR`, as git gives hooks there.
  - With `GIT_DIR` naming another repository, the record and six objects went into that one. Its `HEAD`, index, refs and config stayed as they were.
- **The checks lose the variables too,** the session's choice. `command` starts every program, so one line covers them all, and a check that runs git then looks at the session's repository. Not taken: dropping them only for git, which leaves such a check on the other repository.
- **It keeps settings.** On that day the sandbox set `GIT_CONFIG_COUNT` to include a config file. `git rev-parse --local-env-vars` lists that one and `GIT_CONFIG_PARAMETERS` beside those that name a repository, so the list leaves both out.
- **The list is written out,** not read from git at each run, which would add a git command to every stop. A test compares it with what git lists.
- **The hook's own `GIT_INDEX_FILE` still reaches git,** since `command` puts it over what's left of the environment.

## Measurements

Measured on 2026-12-18 in the sandbox (16 cores), one stop each, with one line added to the file named. "Before" is the hook on `main`, comparing with the merge base. "Without oxCrap" is this hook before the owner kept oxCrap at a stop. "With oxCrap" is the hook once it ran oxCrap, with coverage and the motion tests beside the change, with the load average at 4 to 13. "After the review" is the hook after the independent review's fixes, with the load average at 13 to 30, since other agents shared the machine. "After the split" is the hook as it is, split into modules, measured on 2026-12-18 with the machine nearly idle, the load average at 0.05 to 1.5, two runs each. A stop follows a recorded start, and a range is two or three runs.

| Changed file                                                                    | Before | Without oxCrap | With oxCrap | After the review | After the split |
| :------------------------------------------------------------------------------ | :----- | :------------- | :---------- | :--------------- | :-------------- |
| `src/sync/rememberedName.ts`, a small sync module                               | 265 s  | 8 to 13 s      | 12 to 18 s  | 17 s             | 11 s            |
| `RoomLink.tsx`, a component with a browser test                                 | 272 s  | 11 to 16 s     | 16 to 23 s  | 21 to 35 s       |                 |
| `InviteCard.tsx`, with a browser test, a motion test and a story                |        | 14 to 20 s     | 22 to 23 s  | 31 to 51 s       |                 |
| `usePeopleInPlace.ts`, which no test beside it covers                           |        |                |             | 14 s             |                 |
| `scripts/check-shared-folders.ts`, a tooling script                             | 42 s   | 4 to 7 s       | 6 s         | 8 s              | 5 s             |
| `scripts/oxcrap/check.ts`, oxCrap's own code                                    |        |                | 5 to 9 s    | 7 s              |                 |
| `src/domain/money/amount.ts`, which 35 unit test files import                   |        | 11 to 16 s     | 14 to 17 s  | 21 s             |                 |
| `.oxlintrc.json`, with its 63 real tests beside it                              |        | 18 to 25 s     | 19 to 25 s  | 25 s             |                 |
| `package.json`, which ran lint and the entry imports check                      |        | 7 s            | 8 s         | 10 s             |                 |
| `animations.testing.ts`, a helper 3 motion tests import                         |        |                |             | 55 s             | 47 s            |
| `viewerLocale.testing.tsx`, a helper 15 browser, 2 motion and 12 stories import |        |                |             | 78 to 82 s       |                 |
| `src/components/ui/Sheet.tsx`                                                   | 283 s  | 72 to 77 s     | 79 to 85 s  | 87 s             | 78 s            |
| `src/utils/sharedDocument.ts`, on `spike/convex-trial`                          |        | 50 s           |             |                  |                 |

- **Without the entry imports check, an ordinary stop took 6.2 to 6.3 s:** `src/sync/rememberedName.ts`, two runs on 2026-12-18 with the load average at 1.7 to 2.0, against 11 s with it. The check, which compiles the app with Turbopack, was about half of an ordinary stop.
- **The split changes no stop's time:** it runs the same programs, plus one `rev-dep imported-by` of about 0.25 s for each changed test helper. The times after it are lower than after the review because the machine was idle.
- **The review's fixes add no step to an ordinary stop:** the "After the review" times are higher with the machine two to three times as busy.
- **oxCrap and coverage add 1 to 8 s to an app stop.** The `real` project's own `vitest related` is about 1.3 s of it, and a motion test beside the change the rest for `InviteCard.tsx`.
- **A change to `Sheet.tsx` doesn't get under a minute.** Its browser test takes 60 s alone, and it's the one test the change most needs; its motion test now runs too. [#465](https://github.com/DetweilerRyan/split/issues/465) is about the browser test.
- **`sharedDocument.ts` took 50 s without oxCrap,** under a minute but not well under: its 7 related test files took 35 s, most of it property tests. It isn't on `main`, so it wasn't measured again. That branch's own hook stopped at 134 s, since a unit test failed in its first run.
- **Recording a session's start took 0.15 s.**
- **The real hook found a real finding:** a function of complexity 6 that no test runs, added to `amount.ts` and to oxCrap's `check.ts`, gave CRAP 42 at the stop, with the full check named. Without it, neither file gave a finding.

### With formatting and the gate

Measured on 2026-12-18 in the sandbox (16 cores), two runs each, with other agents' tests running: the load average was 5 to 9. "Before" is the hook on `main` after #464; "after" is this hook. Each stop follows a recorded start, with one line added to `src/sync/rememberedName.ts`.

| The line added                                 | Before       | After        |
| :--------------------------------------------- | :----------- | :----------- |
| A comment, already formatted: an ordinary stop | 7.6 s        | 8.4 to 8.6 s |
| A type error                                   | 7.8 to 8.1 s | 4.4 to 4.5 s |
| An unformatted line, which the hook formats    | 7.6 to 7.8 s | 8.5 to 8.6 s |

- **An ordinary stop takes about 1 s more:** the type check, 1.3 s on an idle machine, and oxfmt on the changed files, 0.1 s.
- **A stop with a type error is faster than before,** since the gate skips the tests and oxCrap.
- **Formatting a file costs no more than checking it:** the hook adds one git tree of about 0.15 s to its record.

## What would reopen this

- **A stop takes more than a minute for an ordinary change:** find the slow test first. A browser test file that takes a minute alone, or property tests that take half a minute, slows the definition of done too.
- **Sessions finish with failures the hook didn't report,** such as a test that imports nothing the session changed: weigh running more at a stop against the wait.
- **oxCrap at a stop gives a finding the definition of done doesn't,** because a test the hook didn't run covers the function: find what ties that test to the file, such as a browser test elsewhere that renders it, before running more.
- **A third `.oxcraprc.json`, or an option beyond `files` and `ignorePatterns` that changes what oxCrap scores:** add it to `CONFIGS` or `scores` in [`crap.ts`](crap.ts). A change to either config's `files` or `ignorePatterns` needs no change to the hook.
- **[#467](https://github.com/DetweilerRyan/split/issues/467) is done,** running browser tests on simulated time: revisit running the browser tests that import a changed module from another folder, [above](#not-now-browser-and-motion-tests-that-import-a-change-from-elsewhere).
- **A stop names more files than Windows' command line holds,** 8,191 characters in `cmd`, which runs `npm` there. Each Vitest run passes all its files in one command. The first stop on a long branch can, and so can an ordinary stop whose browser run names every unit test the change affects again: `amount.ts`'s 35 unit test files are about 1,500 characters. Linux and macOS run npm without a shell, and hold far more. Not done: splitting a run, which would split its coverage report.
- **Vitest learns to narrow a browser project by imports:** drop the tests named by file name for it.

- **Sessions' own commits often reach `origin/main` before a stop passes on them:** any of them that do, by a push or a merged pull request, count as `main`'s at the next stop, so their tests wait for the definition of done. Weigh recording what the session committed.

## Future considerations

- **Skipping the hook while an agent prototypes,** recorded 2026-12-18. The owner, on #464 ([comment](https://github.com/DetweilerRyan/split/pull/464#issuecomment-7847238236)): "also, add a future consideration for when an agent is prototyping that we may figureout how to skip running the stop hook altogether. this stop hook is for delivery not discovery. we don't need to solve this now but i just want it recorded in a meta file so that we can get to it at some point."
  - **The hook serves delivery, not discovery.** While an agent is prototyping or exploring, early feedback on unfinished code is noise.
  - **A way to skip it then is still to be worked out.** Open questions: how a session signals that it's prototyping, and when the hook resumes.
- **`vitest related` ignores a dynamic `import()`,** recorded 2026-12-18 from the research on #473 ([comment](https://github.com/DetweilerRyan/split/pull/473#issuecomment-7850346360)). A test that loads a changed module that way doesn't run at a stop; the definition of done runs it.
- **`asyncRewake` for the slow stops,** recorded the same day. A stop that runs a widely used helper's importers takes 47 to 78 s, [above](#measurements). Claude Code can run a hook in the background and wake Claude when it finishes, so such a stop wouldn't hold the turn.
- **Advice costs a turn, by design,** recorded the same day. Each piece of advice makes Claude continue, which is what the hook is for; it's why reformatting alone sends none, and why a turn gets at most one round after the gate.

## Options not taken

- **Running on every stop while the branch has changes,** as the hook first did: every stop ran the whole suite, and repeated old failures.
- **A `PostToolUse` hook marking edits as dirty:** it misses edits made through Bash, and it adds a second hook ([one test](https://pub.towardsai.net/does-your-claude-code-hook-see-every-edit-an-edit-write-matcher-saw-3-of-7-5ca1defab37e) saw 3 of 7 edits).
- **`FileChanged`:** it can't watch a folder, since its matcher takes literal file names.
- **Reading the turn's tool calls from the transcript:** it depends on the transcript's format, and misses Bash edits too.
- **Dropping oxCrap from the stop,** as this pull request first did: the owner refused it, [above](#it-scores-the-changed-files-with-oxcrap).
- **Keeping the partial `npm test` and fixing the one false finding,** by covering `animationsWithin` outside the motion tests: the next function only they cover would double every stop again, and each stop would still take 100 s.
- **Scoring only the functions a partial run covers:** oxCrap would need to know which those are.
- **`git stash create` for the tree:** it leaves out untracked files, and it reads the repository's index.
- **Running the checks at once, not one after another:** an ordinary stop is already 6 to 25 s, so it would save a few seconds for more code.
- **Running every browser test when a module without one beside it changes:** 60 s a stop.

## Until 2026-12-18

What the hook did before it checked only what changed, kept for the decisions it records.

- **An app change ran `npm test` and oxCrap, and a tooling change `npm run test:tooling` and oxCrap's own score.** It ran lint first and the tests second, and oxCrap only when the tests passed, since a failing test run writes no coverage report.
- **It ran the app's tests without the motion tests and WebKit** by setting `SPLITSMART_QUICK_TESTS=1`, called `SPLITSMART_SKIP_MOTION` until #405. Measured on 2026-12-15: `npm test` took 154 s in full and 75 s with it.
- **When the partial run had a CRAP finding, it ran `npm test` again in full,** the session's call on #409, so that no advice rested on the partial report. Measured on 2026-12-15, no function crossed the limits without the motion tests' coverage, and three sat exactly at the CRAP limit of 30 with none. By 2026-12-17 one had crossed it.
- **It didn't add its own pointer to the CRAP procedure,** since oxCrap ends its findings with `Get help:`.

## The advice's last line

- **From 2026-12-10, the advice ended "the definition of done fails on each of these",** not "CI fails on each of these", since [#329](https://github.com/DetweilerRyan/split/issues/329) made CI optional on a pull request. Found by the review round on [#332](https://github.com/DetweilerRyan/split/pull/332).
