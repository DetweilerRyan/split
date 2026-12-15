# Stop hook

[`stop-hook.ts`](stop-hook.ts) is this repository's Claude Code Stop hook, set in [`.claude/settings.json`](../.claude/settings.json). It runs each time a Claude Code session in this repository finishes a turn. It checks the session's changes, and gives Claude what fails as advice, so Claude can fix it before you see the turn's result.

It never blocks a session and always exits 0. The [definition of done](../AGENTS.md#definition-of-done) runs the same checks and fails on them, so the hook only gets findings to Claude sooner.

## What it does

The app is `src/`, `app/`, `instrumentation-client.ts`, `next.config.ts`, `tsconfig.json`, `vitest.config.ts`, `vitest.config.browser.test.ts`, `.storybook/`, `.oxcraprc.json` and `package.json`. Tooling is `scripts/`, `vitest.tooling.config.ts`, `.oxlintrc.json`, `.rev-dep.config.jsonc`, `rev-dep.config.real.test.ts`, `stryker.config.json`, `vitest.tooling-real.config.ts`, `package.json`, `e2e/thisMachine.ts` and `e2e/thisMachine.test.ts`. Changes count in either.

1. **Stays quiet if Claude is already continuing because of a stop hook,** so it advises at most once per stop.
2. **Stays quiet, and runs nothing, if neither the app nor tooling has changed** since the merge base with `origin/main`, or `main` if there's no `origin/main`. New, untracked files count as changes.
3. **Stays quiet if neither has changed since this session's last stop.** It compares a fingerprint: the commit, every change git sees there, and new files' contents, so an edit made any way counts, through a tool, a shell command or a commit. The fingerprint is saved per session in the repository's git folder before the checks run, so what they find is reported once, and again only after the next change.

4. **Runs `npm run lint`.** Failures come first in the advice.
5. **If the app changed, runs `npm test` without the motion tests or WebKit,** with `SPLITSMART_QUICK_TESTS=1`, which `vitest.config.ts` reads. That skips about 80 seconds a stop. Wrong: running the motion tests and WebKit at every stop, as the definition of done does. It writes the coverage report. If a test fails, it says so and skips oxCrap: a failing run writes no report, so there's nothing to score.
6. **Runs `npm run oxcrap:app`** if those tests passed. If it reports anything, it runs `npm test` again in full, with the motion tests and WebKit, setting the variable empty, then oxCrap again, and passes on that run's findings, or a test that fails. They end with oxCrap's `Get help:` line. Without the motion tests' coverage, a score can only come out higher, so a run that finds nothing needs no second one. WebKit's runs write no coverage.
7. **If the app changed, runs `npm run check:entry-imports`,** whether or not the tests passed, since it reads Next's module graph, not the coverage report.
8. **If tooling changed, runs `npm run test:tooling`,** then, if it passed, **`npm run oxcrap:tooling`**, which scores oxCrap's own code.
9. **Sends what failed to Claude** as `hookSpecificOutput.additionalContext`, ending with "This is advice; the definition of done fails on each of these." If everything passed, it sends nothing.

## What Claude sees

```text
`npm run oxcrap:app` reports:
CRAP findings:
src/rate.ts:1:1: rate: CRAP 182, complexity 13, coverage 0%, but its @crap-allow comment says CRAP 156, complexity 12. Update the comment to `// @crap-allow CRAP 182, complexity 13.`, and check its reason still holds.

Get help: docs/engineering/testing/crap-testing-practices.md

This is advice; the definition of done fails on each of these.
```

## Running it by hand

Pass it the JSON a Stop hook receives. Without a `session_id`, it checks every time, with no fingerprint:

```sh
echo "{\"cwd\": \"$PWD\", \"stop_hook_active\": false}" | node scripts/stop-hook.ts
```

It prints the JSON it would send Claude, or nothing.

## Changing it

- **Which paths count as changes:** `APP` and `TOOLING` at the top of `stop-hook.ts`.
- **What it runs:** the `npm run lint`, `npm test` (in `appCrap`), `npm run oxcrap:app`, `npm run check:entry-imports`, `npm run test:tooling` and `npm run oxcrap:tooling` calls in `advice`. Each is a [definition-of-done check](../AGENTS.md#definition-of-done), so the hook and CI stay in step.
- **Its tests:** [`stop-hook.real.test.ts`](stop-hook.real.test.ts) runs it on throwaway git repositories, with fake npm scripts. Add a case there for any change.
- **Turning it off:** remove its entry from `.claude/settings.json`.
- **Starting a session's fingerprint afresh:** delete its file from the `claude-stop-hook` folder that `git rev-parse --git-path claude-stop-hook` names. Fingerprints older than 7 days are deleted on their own.

## Changing this document

The reasons for the hook's design, and the options not taken, are in [`stop-hook.meta.md`](stop-hook.meta.md). Read it only when changing or questioning the hook.
