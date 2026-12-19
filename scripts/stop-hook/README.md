# Stop hook

[`stop-hook.ts`](stop-hook.ts) is this repository's Claude Code Stop hook, set in [`.claude/settings.json`](../../.claude/settings.json). It runs each time a Claude Code session in this repository finishes a turn. It formats what the session changed since its last stop, lints and type checks the project, tests the changes, scores the changed code with oxCrap, and gives Claude what fails as advice. Claude can then fix it before you see the turn's result. The same settings run it as the SessionStart hook, where it only records the working copy.

## Goal

The hook gives an agent early, incremental, deterministic feedback while it works. It isn't a quality gate: the [definition of done](../../AGENTS.md#definition-of-done) is, running every check in full and failing on them.

Hold any change to the hook to each of these:

- **Early:** fast enough to run at every stop.
- **Incremental:** a stop runs only when something changed, and what changed decides which checks run and on which files. A check may cover the whole repository when it's fast and its rules need it, such as lint's cross-file rules and type checking ([#471](https://github.com/DetweilerRyan/split/issues/471)). A check that changes files, as formatting does, touches only the files changed since the last stop. A stop never repeats work that grows with the repository, such as the full test suite or every browser test.
- **Deterministic:** the same change gives the same advice. Nothing flaky, and nothing that depends on the time, the machine's load or the order things run in.
- **Not a gate:** it never blocks a session, always exits 0, and leaves completeness to the definition of done.

**A check belongs in a stop if it's fast and deterministic, either narrows to what changed or is cheap enough to cover the whole repository, and guards something likely to change in day-to-day work.** Otherwise it stays in the definition of done, as a check of something rarely touched does.

## What it does

Which files count as the app and which as tooling is `APP` and `TOOLING` in [`select.ts`](select.ts). A file in both counts in either.

### When a session starts

- **Records the working copy for the session,** as a git tree, with git alone, so it records even before `npm ci`. It prints nothing, even when it can't read its input or fails: its output would go into Claude's context. It says why on standard error.
- **Keeps the record a session already has.** Claude Code also starts a session on a resume, a compaction and a `/clear`.
- **Records only the checkout the session starts in.** A session that starts in the main checkout and works in a worktree has no record there, so its first stop in the worktree compares with the merge base with `main`, and later ones with that stop.

### When a session stops

1. **Stays quiet if Claude is already continuing because of a stop hook,** so it advises at most once per stop, unless the stop before ended at the gate, step 9. Then this follow-up stop runs every step once more, so the tests run in the same turn. Its own gate isn't recorded, so a turn gets at most one more round. Wrong: a follow-up stop after every failure, which can loop.
2. **Works out which files changed since this session's last stop at which lint, the type check and the tests passed,** or since its start. It builds a git tree of the working copy, new files included, and compares it with the trees it recorded then. So an edit made any way counts, through a tool, a shell command, a commit or a checkout. It builds the tree in an index of its own, and never touches the repository's index or stash. Wrong: comparing with `main` at every stop, which checks the whole branch again each time.
   - **Leaves out a file only `origin/main` changed,** as a pull, a rebase or a merge of it brings, as the owner decided on [#476](https://github.com/DetweilerRyan/split/issues/476). The record keeps the commit `HEAD` named with each tree. B0 is the merge base with `origin/main` of the commit at the last stop that passed, and B1 that of `HEAD` now. A file is left out when B0 and B1 differ in it, the tree of the last stop that passed had B0's version, and the working copy has B1's. Wrong: counting every file a pull changed, which checks pull requests that already merged again. Wrong: leaving out every file that matches `main` now, which drops the session's revert of its own change.
   - **So these still count:** uncommitted edits, the session's own commits, a file both the branch and `main` changed, and a change of the session's own that a merge replaced with `main`'s version. After a checkout of another branch, the files the two branches differ in count, but not what `main` changed between their merge bases.
   - **Nothing is left out when B1 doesn't descend from B0,** as after a checkout of a branch on an older `main`, or without a commit or `origin/main`.
   - **Only `origin/main`, never a local `main`,** which can hold commits no one else has checked. Wrong: leaving out what a local `main` brought.
   - **Any of the session's commits that reach `origin/main` before a stop passes on them are left out as `main`'s:** a push, or its pull request merged, by squash or by a merge commit, then pulled. What's in a file can't tell them from anyone else's. Lint and the type check still run, step 7, and the tests wait for the definition of done; a merged pull request has already passed it. The owner accepted this on [#480](https://github.com/DetweilerRyan/split/pull/480#issuecomment-7855324543).
3. **Without a record for the session, compares with the merge base** with `origin/main`, or `main` if there's no `origin/main`, and keeps comparing with it until a stop passes. A session with no `session_id` never has a record.
4. **Stays quiet, and runs nothing, if nothing changed since its last stop.**
5. **Keeps two trees per session,** in the repository's git folder:
   - **The working copy it last saw,** recorded before the checks run, so what they find is reported once, and again only after the next change.
   - **The working copy at its last stop at which lint, the type check and every test passed.** Only those advance it, a stop that changes nothing in the app or tooling, which runs none of them, and a stop after a pull at which lint and the type check pass, step 7. A formatting failure and oxCrap's findings don't hold it back: each is reported once. While one of them fails, it stays where it was, so the files changed since then are checked again at the next stop that changes anything, even a stop that changes only the fix. Wrong: checking at the next stop only what changed since the stop that failed, which never runs the first change's tests.
   - **A stop at which the hook itself fails moves it forward too,** for any crash, including the environment's, such as missing `node_modules`. So a crash on what changed can't repeat at every stop.
   - **So does a stop that was killed,** such as at its time limit. A stop marks the record before its checks and clears the mark when they end, however they end. A mark the next stop still finds means the stop before was killed: that stop says so once, and checks only what changed since it.
6. **Formats the files changed since the session's last stop in place, first,** with `npm run format`'s tools: oxfmt, and [`format-features.ts`](../format-features.ts) on each `.feature` file. So every later check sees formatted code. Wrong: formatting after the other checks.
   - **Only those files, any file oxfmt formats,** docs included, and nothing at a first stop with no record. Lint, the type check and the tests still cover everything changed since the last stop that passed. Wrong: formatting the whole repository, which can rewrite a file another session or a background subagent is still editing. Wrong: formatting on each edit or batch of tool calls, with a `PostToolUse` or `PostToolBatch` hook, [as the sidecar says](README.meta.md#it-formats-then-lints-and-type-checks-before-the-tests).
   - **Each path starts `./`,** since oxfmt reads one starting `!` as a pattern to leave out and one starting `-` as an option, `git add` reads each literally, since one starting `:` is otherwise pathspec magic, and **oxfmt runs in batches** a Windows command line holds. **A symlink is skipped,** since oxfmt would format what it points to.
   - **It adds its own formatting of those files to the tree it last saw,** so the next stop doesn't count it as the session's change. An edit made to another file while it ran still counts; one made to a file it formatted, while it formatted it, is taken in.
   - **It names the files it reformatted, which aren't failures,** only beside other advice.
   - **A file it can't format, such as one with a syntax error, stays as it is.** The advice gives the formatter's output, and the stop carries on.
7. **Runs nothing more if no changed file is in the app or tooling,** unless the stop left out a file only `origin/main` changed, step 2. Then it runs lint and the type check, step 8, and no tests or oxCrap, so a change on `main` that breaks the session's code still shows. The owner decided on #476. Wrong: running nothing after a pull, or every test of what it brought.
8. **Runs `npm run lint` and `npm run typecheck`,** both on the whole project, so the advice lists every error at once.
9. **Stops there if either fails.** The advice gives their errors, and says the tests and oxCrap didn't run, and run once they're fixed, at the follow-up stop in step 1. If they still fail then, they run at the session's next stop, after this turn, that changes a file. Wrong: running the tests while lint or the type check fails.
10. **Runs the tests the changed files need,** each run only when it has a file to name:

    | Changed file                                    | What runs                                                                                                                                      |
    | :---------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------- |
    | In `src/` or `app/`                             | `vitest related` in the `unit` project, with coverage, then in the `real` project, on the file and the tests beside it                         |
    | In `scripts/`, or `e2e/thisMachine`'s two files | `vitest related` with `vitest.tooling.config.ts`, with coverage, then with `vitest.tooling-real.config.ts`, on the same                        |
    | A browser or motion test, or a file beside one  | `vitest run` on that test by name, in `unit`, `browser (chromium)` and `motion (chromium)`, with coverage                                      |
    | A story, or a file beside one                   | `vitest run` on that story by name, in `storybook`                                                                                             |
    | Anywhere else, such as `package.json`           | `vitest run` on the tests beside it by name, in `unit`, `browser (chromium)` and `motion (chromium)`, and with `vitest.tooling-real.config.ts` |
    - **A test or story is beside a file when it's in the same folder and named for the same module.** A module's name is the file's name up to its first dot. `Voucher.browser.test.tsx`, `Voucher.motion.browser.test.tsx` and `Voucher.stories.tsx` are beside `Voucher.tsx` and `Voucher.testing.ts`.
    - **`vitest related` runs each test it's given, and each test that imports a module it's given,** in the Node projects only.
    - **A browser, motion or story test that imports a changed module from another folder doesn't run,** nor one beside it under another name: only those beside it by name do. The owner decided on #464 not to run them for now, and to revisit after [#467](https://github.com/DetweilerRyan/split/issues/467). Wrong: running every browser test at every stop, 60 s.
    - **A changed test helper (`*.testing.*`) runs the tests, stories and helpers that import it,** and those importing such a helper in turn, in whichever runs they belong to. It finds them with `rev-dep imported-by`, which reads new files too, and follows `tsconfig.json`'s `@/` alias.
    - **A deleted or renamed module's importers' tests don't run:** nothing is left to name to `vitest related`. Lint and the type check, in the definition of done, find what still imports it.
    - **Coverage comes from the projects `npm test` takes it from:** `unit`, and `browser` and `motion` in Chromium, or the tooling unit tests. Never from `real` tests or stories. Each run with coverage writes its report in the hook's own folder, never in `coverage/`, and the hook deletes it after oxCrap has read it.
    - **When the unit tests and a browser or motion test both ran for a changed file that oxCrap scores, the browser run runs those unit tests again,** so one report holds both. Two reports don't merge into what one run writes.
    - **It never runs WebKit, oxCrap's features, `npm test` or `npm run test:tooling`.** Wrong: running `npm test` at a stop, to give CRAP findings their full coverage.
    - **A file that can affect every test runs only the tests beside it,** such as `package.json`, a Vitest config or a file in `.storybook/`. Wrong: running the whole suite at a stop because `package.json` changed.

11. **Runs oxCrap last, on the changed files it scores, only if every test the stop ran passed,** the `real` tests and stories included, which collect no coverage. It uses the coverage of the tests it ran for them. Wrong: scoring with oxCrap while a test fails. It names only what oxCrap's configs score, reading their `files` and `ignorePatterns`: the app's code with [`.oxcraprc.json`](../../.oxcraprc.json), and oxCrap's own with [`scripts/oxcrap/.oxcraprc.json`](../oxcrap/.oxcraprc.json).

    - **It runs `node scripts/oxcrap/oxcrap.ts [-c scripts/oxcrap/.oxcraprc.json] --coverage <report> <changed files>`,** after every test run, so the report is newer than the files it scores, which oxCrap requires.
    - **Only the hook narrows oxCrap, by naming the changed files on its command line.** oxCrap knows nothing of what changed, and `npm run oxcrap` still scores everything. Wrong: making changed files oxCrap's default, through its config, its code or an npm script.
    - **It skips oxCrap when no file it scores changed,** and when a test failed. It then names the files it didn't score.
    - **It scores only the changed files a test it ran loaded,** any line of which the report shows run. A file no such test loads would score as if untested, while a browser test elsewhere may cover it. The advice names those files instead: "No test this stop ran loads `<file>`; `npm test && npm run oxcrap:app` scores it." Wrong: scoring them at 0% coverage, or dropping oxCrap from the stop because of them.
    - **A function covered only by tests the hook didn't run can still score high,** in a file another test it ran loaded. The advice says its coverage is partial, and names the full check.

12. **Doesn't run the entry imports check.** `npm run check:entry-imports` runs only in the [definition of done](../../AGENTS.md#definition-of-done), before pushing, as the owner decided on #464. A change to `tsconfig.json`, `next.config.ts` or `instrumentation-client.ts` still runs lint and any test beside it. Wrong: running the entry imports check at a stop.
13. **Sends what failed to Claude** as `hookSpecificOutput.additionalContext`. It ends by saying what the hook compared with. Its last line is "This is advice; the definition of done fails on each of these." If everything passed, it sends nothing. The advice keeps the order the checks run in.

### When it inherits git's variables

The hook passes on the `GIT_*` variables it inherits, to its own git commands and to every check it runs. It inherits them when Claude Code itself started from a git hook, for example. Its own git commands never change the `HEAD`, index, refs or config of the repository they name.

- **`GIT_INDEX_FILE` changes nothing it does:** it builds each tree in an index of its own.
- **An absolute `GIT_DIR` names the repository it uses, whatever folder the session is in:**
  - **In another repository or worktree,** it compares the session's files with the named one's commits. It keeps the session's record, and the objects of the trees it builds, in the named one too.
  - **In a subfolder of the same one,** it takes the subfolder for the root. So it checks nothing, and says nothing, when no path from there looks like the app or tooling.
- **A relative `GIT_DIR`, such as `.git`, is read from the session's folder.** In a subfolder git finds no repository there, so the hook records and prints nothing.

## What Claude sees

```text
The unit tests the changes affect fail. Run them again with `npx vitest related --run --project unit --coverage.enabled=false --passWithNoTests src/vouchers/redeem.ts`:
 FAIL  |unit| src/vouchers/redeem.test.ts > redeem > refuses a spent voucher
AssertionError: expected 'redeemed' to be 'refused'

oxCrap didn't score src/vouchers/redeem.ts, since a test this stop ran fails. It scores it at the next stop whose tests all pass.

The hook checked only what changed since this session's last stop, or its start; the definition of done runs every check.
This is advice; the definition of done fails on each of these.
```

With a type error, the stop ends before the tests:

```text
The hook formatted src/vouchers/redeem.ts in place, as `npm run format` would.

`npm run typecheck` fails. Fix it first:
src/vouchers/redeem.ts(12,7): error TS2322: Type 'string' is not assignable to type 'Voucher'.

The tests and oxCrap didn't run, since lint or the type check fails. Once you've fixed it, the hook runs them all when you stop.

The hook checked only what changed since this session's last stop, or its start; the definition of done runs every check.
This is advice; the definition of done fails on each of these.
```

With the tests passing, oxCrap's findings come instead:

```text
oxCrap reports on the changed files, with the coverage of only the tests the hook ran; `npm test && npm run oxcrap:app` scores them with every test's:
CRAP findings:
src/grade.ts:1:8: grade: CRAP 156, complexity 12, coverage 0%. Over the limits (CRAP 30, complexity 10). To leave it, add `// @crap-allow CRAP 156, complexity 12. <reason>` directly above it.

Get help: docs/engineering/testing/crap-testing-practices.md
```

The advice shows each Vitest run with coverage off, so running it again never replaces `coverage/`, the report `npm run oxcrap` reads.

## Running it by hand

Pass it the JSON a Stop hook receives. Without a `session_id`, it compares with the merge base every time, and keeps no record:

```sh
echo "{\"cwd\": \"$PWD\", \"stop_hook_active\": false}" | node scripts/stop-hook/stop-hook.ts
```

It prints the JSON it would send Claude, or nothing.

## Changing it

[`stop-hook.ts`](stop-hook.ts) only reads its input, records a session's start with [`changes.ts`](changes.ts), runs [`run.ts`](run.ts) at a stop with the real git, formatters, npm, Vitest, oxCrap and file system that [`tools.ts`](tools.ts) gathers, and prints. The modules beside it do the work, each with its own tests:

| Module                     | Holds                                                                                                                                                                               | Tested by                                                                                                               |
| :------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------- |
| [`run.ts`](run.ts)         | A stop's steps put together; git, Vitest, oxCrap and the file system are passed in                                                                                                  | [`run.test.ts`](run.test.ts), with fakes                                                                                |
| [`input.ts`](input.ts)     | The hook's JSON input                                                                                                                                                               | [`input.test.ts`](input.test.ts)                                                                                        |
| [`changes.ts`](changes.ts) | The working copy's tree, the baseline, the records, their two trees, their marks and their pruning, the changed files, the files only `origin/main` changed, and a file's importers | [`changes.real.test.ts`](changes.real.test.ts), on throwaway git repositories, and [`changes.test.ts`](changes.test.ts) |
| [`format.ts`](format.ts)   | Formatting the changed files in place with `npm run format`'s tools, and which it changed                                                                                           | [`format.test.ts`](format.test.ts), [`format.real.test.ts`](format.real.test.ts)                                        |
| [`select.ts`](select.ts)   | Which paths count as changes (`APP` and `TOOLING`), and the plan of what runs for them; it runs nothing                                                                             | [`select.test.ts`](select.test.ts)                                                                                      |
| [`vitest.ts`](vitest.ts)   | Each Vitest run's arguments, with coverage or without, and reading its JSON report                                                                                                  | [`vitest.test.ts`](vitest.test.ts), [`vitest.real.test.ts`](vitest.real.test.ts)                                        |
| [`crap.ts`](crap.ts)       | Which changed files each `.oxcraprc.json` scores, which a test loaded, and oxCrap's run                                                                                             | [`crap.test.ts`](crap.test.ts), [`crap.real.test.ts`](crap.real.test.ts)                                                |
| [`advice.ts`](advice.ts)   | The text of each section of the advice, and their order                                                                                                                             | [`advice.test.ts`](advice.test.ts)                                                                                      |
| [`command.ts`](command.ts) | Starting a program, quoting an argument, batching paths for a command line, and the hook's own temporary folders, and pruning a killed hook's                                       | [`command.test.ts`](command.test.ts), [`command.real.test.ts`](command.real.test.ts)                                    |
| [`tools.ts`](tools.ts)     | The real tools `run.ts` is given                                                                                                                                                    | [`tools.real.test.ts`](tools.real.test.ts)                                                                              |

- **Which paths count as changes, and what runs for each:** [`select.ts`](select.ts). Keep a stop to what the changed files need: the definition of done runs the rest.
- **Which files oxCrap scores:** the two `.oxcraprc.json` files themselves. The hook reads them; don't copy their rules into it.
- **Its end-to-end tests:** [`stop-hook.real.test.ts`](stop-hook.real.test.ts) runs the hook on throwaway git repositories, with fake npm scripts, a fake Vitest and a fake oxCrap, and the real rev-dep, oxfmt and `format-features.ts`. Add a case to a module's own tests for a change to its rules, and one here only for a change to how they're put together.
- **Its mutation testing:** [`stryker.config.ts`](stryker.config.ts), with [`vitest.mutation.config.ts`](vitest.mutation.config.ts) and [`mutation.setup.ts`](mutation.setup.ts). [Mutation testing practices](../../docs/engineering/testing/mutation-testing-practices.md) says when to run it.
- **Its time limit:** the Stop entry in `.claude/settings.json` gives it 180 s, where Claude Code's default is 600 s. A stop killed at the limit counts as a crash, step 5, so a stop too slow to finish can't repeat at every stop after. Its changes go unchecked until the definition of done, or until you reset the record, below.
- **Turning it off:** remove its entries from `.claude/settings.json`.
- **Resetting a session's record, so its next stop compares with the merge base and checks the whole branch again:** delete its file, which holds a tree id or two, a line for each flag (`main`, `gated`, `started`), and the commits `HEAD` named with them (`head`, `checked-head`), from the `claude-stop-hook` folder that `git rev-parse --git-path claude-stop-hook` names. Records older than 7 days are deleted on their own. The hook keeps nothing else there: its temporary index and coverage reports go in folders of its own in the system's temporary folder, deleted when it's done. Those a killed hook left are deleted after a day, at a later start or stop: only folders named `splitsmart-stop-hook-*`.

## Changing this document

The reasons for the hook's design, its measurements, and the options not taken are in [`README.meta.md`](README.meta.md). Read it only when changing or questioning the hook.
