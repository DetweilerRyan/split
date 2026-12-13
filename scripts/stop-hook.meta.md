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
