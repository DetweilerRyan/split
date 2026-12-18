# Stop hook

[`stop-hook.ts`](stop-hook.ts) is this repository's Claude Code Stop hook, set in [`.claude/settings.json`](../.claude/settings.json). It runs each time a Claude Code session in this repository finishes a turn. It checks what the session changed since its last stop, and gives Claude what fails as advice. Claude can then fix it before you see the turn's result. The same settings run it as the SessionStart hook, where it only records the working copy.

It never blocks a session and always exits 0. The [definition of done](../AGENTS.md#definition-of-done) runs every check in full and fails on them, so the hook only gets findings to Claude sooner.

## What it does

The app is `src/`, `app/`, `instrumentation-client.ts`, `next.config.ts`, `tsconfig.json`, `vitest.config.ts`, `vitest.config.browser.test.ts`, `.storybook/` and `package.json`. Tooling is `scripts/`, `vitest.tooling.config.ts`, `.oxlintrc.json`, `.rev-dep.config.jsonc`, `rev-dep.config.real.test.ts`, `stryker.config.json`, `vitest.tooling-real.config.ts`, `vitest.config.real.test.ts`, `package.json`, `e2e/thisMachine.ts` and `e2e/thisMachine.test.ts`. Changes count in either.

### When a session starts

- **Records the working copy for the session,** as a git tree, and prints nothing.
- **Keeps the record a session already has.** Claude Code also starts a session on a resume, a compaction and a `/clear`.

### When a session stops

1. **Stays quiet if Claude is already continuing because of a stop hook,** so it advises at most once per stop.
2. **Works out which files changed since this session's last stop,** or since its start at its first stop. It builds a git tree of the working copy, new files included, and compares it with the tree it recorded then. So an edit made any way counts, through a tool, a shell command, a commit or a checkout. It builds the tree in an index of its own, and never touches the repository's index or stash. Wrong: comparing with `main` at every stop, which checks the whole branch again each time.
3. **Without a record for the session, compares with the merge base** with `origin/main`, or `main` if there's no `origin/main`. A session with no `session_id` never has one.
4. **Records the new tree before the checks run,** per session in the repository's git folder. So what the checks find is reported once, and again only after the next change.
5. **Stays quiet, and runs nothing, if no changed file is in the app or tooling.**
6. **Runs `npm run lint`,** all of it. Failures come first in the advice.
7. **Runs the tests the changed files need,** with coverage off, each run only when it has a file to name:

   | Changed file                                    | What runs                                                                                                         |
   | :---------------------------------------------- | :---------------------------------------------------------------------------------------------------------------- |
   | In `src/` or `app/`                             | `vitest related` in the `unit` and `real` projects, on the file and the tests beside it                           |
   | In `scripts/`, or `e2e/thisMachine`'s two files | `vitest related` with `vitest.tooling.config.ts`, then with `vitest.tooling-real.config.ts`, on the same          |
   | A browser test or a story, or a file beside one | `vitest run` on that browser test or story by name, in `browser (chromium)` and `storybook`                       |
   | Anywhere else, such as `package.json`           | `vitest run` on the tests beside it by name, in the app's projects above and with `vitest.tooling-real.config.ts` |
   - **A test or story is beside a file when it's in the same folder and named for the same module.** A module's name is the file's name up to its first dot. `Voucher.browser.test.tsx` and `Voucher.stories.tsx` are beside `Voucher.tsx` and `Voucher.testing.ts`.
   - **`vitest related` runs each test it's given, and each test that imports a module it's given.**
   - **It never runs a motion test, WebKit, oxCrap's features, `npm test`, `npm run test:tooling` or oxCrap.** Wrong: running `npm test` and `npm run oxcrap:app` at a stop, to give CRAP findings sooner.
   - **A file that can affect every test runs only the tests beside it,** such as `package.json`, a Vitest config or a file in `.storybook/`. Wrong: running the whole suite at a stop because `package.json` changed.

8. **If the app changed, runs `npm run check:entry-imports`,** whether or not the tests passed.
9. **Sends what failed to Claude** as `hookSpecificOutput.additionalContext`. It ends by saying what the hook compared with. Its last line is "This is advice; the definition of done fails on each of these." If everything passed, it sends nothing.

## What Claude sees

```text
The unit tests the changes affect fail. Run them again with `npx vitest related --run --project unit --project real --coverage.enabled=false --passWithNoTests src/vouchers/redeem.ts`:
 FAIL  |unit| src/vouchers/redeem.test.ts > redeem > refuses a spent voucher
AssertionError: expected 'redeemed' to be 'refused'

The hook checked only what changed since this session's last stop, or its start; the definition of done runs every check.
This is advice; the definition of done fails on each of these.
```

## Running it by hand

Pass it the JSON a Stop hook receives. Without a `session_id`, it compares with the merge base every time, and keeps no record:

```sh
echo "{\"cwd\": \"$PWD\", \"stop_hook_active\": false}" | node scripts/stop-hook.ts
```

It prints the JSON it would send Claude, or nothing.

## Changing it

- **Which paths count as changes:** `APP` and `TOOLING` at the top of `stop-hook.ts`.
- **What it runs:** the `npm run lint` and `npm run check:entry-imports` calls in `advice`, and the Vitest runs in `failingTests`. Keep a stop to what the changed files need: the definition of done runs the rest.
- **Its tests:** [`stop-hook.real.test.ts`](stop-hook.real.test.ts) runs it on throwaway git repositories, with fake npm scripts and a fake Vitest. Add a case there for any change.
- **Turning it off:** remove its entries from `.claude/settings.json`.
- **Making a session's next stop compare with the merge base:** delete its file from the `claude-stop-hook` folder that `git rev-parse --git-path claude-stop-hook` names. Records older than 7 days are deleted on their own.

## Changing this document

The reasons for the hook's design, its measurements, and the options not taken are in [`stop-hook.meta.md`](stop-hook.meta.md). Read it only when changing or questioning the hook.
