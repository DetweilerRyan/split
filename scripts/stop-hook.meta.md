# Stop hook: reasons and sources

Why [`stop-hook.ts`](stop-hook.ts) works the way [its README](stop-hook.readme.md) describes. Read this only when changing or questioning the hook.

The hook came with the CRAP check, which the owner decided on [#63](https://github.com/DetweilerRyan/split/issues/63) and built on [#64](https://github.com/DetweilerRyan/split/pull/64). The owner asked in [review](https://github.com/DetweilerRyan/split/pull/64#discussion_r4660361387) for this sidecar and its README: "lets give the stop hook an md sidecar, effectively it's readme". The reasons below moved here from [`oxcrap/oxcrap.meta.md`](oxcrap/oxcrap.meta.md).

## Decisions

Each description of the hook below was checked against `stop-hook.ts` on 2026-12-11, except where a bullet gives its own date.

- **The hook is the project's own script, not a mode of oxCrap.** It's where this project's choices live: which folders count as changes, and what runs in which order. On 2026-11-23, #64 had it run `npm run lint`, `npm test` and `npm run oxcrap`, in that order. oxCrap stays independent of them, and of Claude Code. It began as oxCrap's `--hook` mode, and moved here when oxCrap stopped running the tests ([feedback](https://github.com/DetweilerRyan/split/pull/64#issuecomment-7085342018)).
- **It advises and never blocks.** #63 chose advice inside the session and a gate in CI, following research that recommended both ([Stop hooks](https://fbakkensen.github.io/ai/devtools/development/2026/03/27/quality-gates-for-coding-agents-how-stop-hooks-make-validation-mandatory.html)).
  - **It sends findings through `hookSpecificOutput.additionalContext`,** which the [hooks reference](https://code.claude.com/docs/en/hooks) describes as "non-error feedback for Claude". Plain output from a Stop hook never reaches Claude.
  - **Exit code 2 and `"decision": "block"` would block instead.**
- **It advises once per stop:** it stays quiet when `stop_hook_active` is true, which means Claude is already continuing because of a stop hook. Claude Code also caps continuations in a row at 8 (`CLAUDE_CODE_STOP_HOOK_BLOCK_CAP`).
- **It runs nothing when neither the app nor tooling has changed,** so a session that only touches docs isn't slowed by a test run.
- **It watches tooling too, and runs only what a change needs.** When the tooling tests left `npm test` ([#65](https://github.com/DetweilerRyan/split/issues/65)), a session editing `scripts/` would otherwise have had no advice. The owner said "Yes, watch scripts/ too" ([decisions](https://github.com/DetweilerRyan/split/issues/65#issuecomment-7091028227)).
  - **An app change** runs `npm test` and oxCrap.
  - **A tooling change** runs `npm run test:tooling`, then oxCrap's own score.
  - **Lint runs once** for either.
  - **Beyond `src/`, `app/` and `scripts/`,** the session on #65 added, with [#66](https://github.com/DetweilerRyan/split/pull/66) on 2026-11-23, the root files each suite depended on: `vitest.config.ts`, `vitest.config.browser.test.ts` and `.oxcraprc.json` for the app; `vitest.tooling.config.ts`, `.oxlintrc.json`, and `.rev-dep.config.jsonc` with its test, for tooling; and `package.json` for both, since scripts and dependencies live there. Later changes added more. The owner had said an app change is `src/` or `app/`, "as now", so the pull request lists these under "Decisions made".
- **It stays quiet when nothing it watches changed since the session's last stop,** by comparing a fingerprint of the work.
  - **Why:** an [independent review](https://github.com/DetweilerRyan/split/pull/64#issuecomment-7087852542) noted that, comparing only with the merge base, every stop on a branch with changes ran lint and the whole suite, Q&A turns included, and repeated any failure left from earlier. After research, the owner said "add the fingerprint and fix the review findings".
  - **What the research found:** Claude Code's Stop input has no "changed this turn" field, and its docs suggest a Stop hook that scans the working tree ([hooks reference](https://code.claude.com/docs/en/hooks)). Its `FileChanged` event can't watch folders, since its matcher takes literal file names. The common community pattern, a `PostToolUse` hook marking Edit and Write as dirty, misses edits made through Bash ([one test](https://pub.towardsai.net/does-your-claude-code-hook-see-every-edit-an-edit-write-matcher-saw-3-of-7-5ca1defab37e) saw 3 of 7 edits).
  - **What the fingerprint hashes:** the commit, `git diff HEAD` for the watched folders, and untracked files' names and contents. So it changes however an edit was made.
  - **Where it's kept:** one file per `session_id`, in `git rev-parse --git-path claude-stop-hook`. That keeps it out of the working tree, uncommitted and per worktree. It's saved before the checks run, so a failure is reported once, and again after the next change. Files older than 7 days are deleted.
  - **It also guards against a reported bug,** where `stop_hook_active` stays false on repeated fires ([issue #54360](https://github.com/anthropics/claude-code/issues/54360), closed without a fix): unchanged work stays quiet whatever that flag says.
- **On Windows, npm runs through a shell,** because it's `npm.cmd` there, which Node won't start without one.
- **It runs lint first and the tests second, and oxCrap only when the tests pass,** since a failing test run writes no coverage report.
- **It runs the entry imports check on app changes,** as the owner decided on #297 ([decisions](https://github.com/DetweilerRyan/split/pull/297#issuecomment-7558854857)). The check ran inside `npm run lint` until #297 moved it to a script of its own on 2026-12-09, since it needs a Turbopack compile.
  - **`instrumentation-client.ts`, `next.config.ts` and `tsconfig.json` count as app changes,** since the check reads Next's graph, which they shape: `tsconfig.json`'s `paths` alias decides how imports resolve.
  - **It runs whether the tests pass or not,** since it doesn't read the coverage report. It adds about 3 s, measured on 2026-12-09.
- **It runs the app's tests without the motion tests,** as the owner decided on [#409](https://github.com/DetweilerRyan/split/pull/409#issuecomment-7723672703), on 2026-12-15: "run them alone but let's not run them everytime we stop". The motion project took 32 to 33 seconds on 2026-12-15, and `npm test` without it 76 seconds, against 103 with it. The definition of done still runs them.
  - **WebKit is left out too, as the session's call on #405, on 2026-12-15, following the owner's #409 decision.** #405 added WebKit to the browser and motion projects, which put about 49 seconds on every stop, while oxCrap reads no coverage from WebKit's runs. Measured on 2026-12-15 in the sandbox (16 cores, other agents mostly idle): `npm test` took 154 s in full and 75 s with `SPLITSMART_QUICK_TESTS=1`. The full run after an oxCrap finding still includes WebKit. The variable was `SPLITSMART_SKIP_MOTION` until then, renamed for what it now leaves out.
  - **How:** the hook sets `SPLITSMART_QUICK_TESTS=1`, and `vitest.config.ts` then excludes every file from the `motion` project and lists only the Chromium instance of each browser project. `npm test`'s filter for a WebKit instance then matches nothing, which Vitest allows while other projects match. So `npm test` stays the one command both run, and the hook names no project list of its own.
  - **Why oxCrap's advice stays true,** the session's call on #409: leaving tests out can only lower a function's coverage, so its score can only go up. A run without findings would have none with the motion tests either. When the partial run has a finding, the hook runs `npm test` again in full, with the variable set empty so one it inherited can't skip motion there, and reports oxCrap on that, so no advice rests on the partial report. The one case it misses is a `@crap-allow` comment whose numbers match the partial run's score but not the full run's; comments are written from the full run, as the definition of done's `npm run oxcrap` is, so that would take a comment written by hand from a partial run.
  - **Measured on 2026-12-15,** without the motion tests' coverage: 22 functions' scores changed, and none crossed the limits, so `npm run oxcrap:app` found nothing either way. Three were left exactly at the CRAP limit of 30 with no coverage: `settleScrolls` in `usePeopleInPlace.ts`, and `playedOf` and `animationsWithin` in `usePeopleInPlace.testing.ts`. One more branch in any of them would make the partial run find it, and the hook would then pay for the full run.
  - **Options not taken:** scoring the partial report with a note, which would give advice the definition of done doesn't; skipping oxCrap on a stop, which would drop the advice the hook was built for; and the hook running Vitest's projects itself, which would copy `npm test`'s command into the hook.
- **It doesn't add its own pointer to the CRAP procedure.** oxCrap already ends its findings with `Get help:`, from `helpUrl` in [`.oxcraprc.json`](../.oxcraprc.json) and [`oxcrap/.oxcraprc.json`](oxcrap/.oxcraprc.json).
- **No skill.** A hook defined in a skill runs only after the skill is invoked, a hook can't invoke a skill, and [`AGENTS.md`](../AGENTS.md) sends every agent to `docs/engineering/` for procedures.

## What would reopen this

- **The suite grows slow enough that the hook delays sessions noticeably:** run only the tests related to the change in the hook, and keep the full run in CI. A partial run's coverage report then needs oxCrap to know which functions it covers, so revisit its stale-report rule too.

## Options not taken

- **Running on every stop while the branch has changes,** as the hook first did: every stop ran the whole suite, and repeated old failures.
- **A `PostToolUse` hook marking edits as dirty:** it misses edits made through Bash, and it adds a second hook.
- **`FileChanged`:** it can't watch a folder.
- **Reading the turn's tool calls from the transcript:** it depends on the transcript's format, and misses Bash edits too.

## The advice's last line

- **From 2026-12-10, the advice ended "the definition of done fails on each of these",** not "CI fails on each of these", since [#329](https://github.com/DetweilerRyan/split/issues/329) made CI optional on a pull request. Found by the review round on [#332](https://github.com/DetweilerRyan/split/pull/332).
