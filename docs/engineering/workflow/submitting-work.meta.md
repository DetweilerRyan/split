# Submitting work: reasons and sources

Why the rules in [submitting work](submitting-work.md) are as they are, and the cases behind them. Read this only when changing or questioning one of them. Following the procedure needs nothing from this file.

The procedure is adapted from the owner's market-research repository (`docs/engineering/pull-request-discipline.md`), trimmed for this repository. Its independent review on every pull request, statistics review and squash-before-rebase step were left out as heavier than this repository needs. The choice is recorded on [#32](https://github.com/DetweilerRyan/split/pull/32).

## Draft until done

- **A listed preview check is a condition for ready,** since [#246](https://github.com/DetweilerRyan/split/pull/246). The owner chose preview checks by hand on #243, as [verifying-work.meta.md](verifying-work.meta.md) records. A pull request that lists one isn't done until it has passed. Since [#288](https://github.com/DetweilerRyan/split/issues/288), a preview check is an option, so only a check the description lists holds a pull request back.
- **The state carries the message because GitHub won't merge a draft.** A ready pull request with a message saying "please wait" still reads as mergeable from the pull request list. A draft can't be merged by accident.
- **Wait for CI before ending the session.** The owner asked for this in a Claude Code session on 2026-12-01, after [#211](https://github.com/DetweilerRyan/split/pull/211). A session opened that pull request as a draft and stopped before CI ran. CI passed minutes later, but the draft sat until the owner asked why it wasn't ready. Waiting with `gh pr checks --watch` lets the session mark it ready, or fix a failure, itself.
  - **`--required`:** a pull request also reports Vercel's checks. A Vercel failure isn't a CI failure, and [CI's failure procedure](../ci.md#when-a-run-fails) doesn't cover it. `--required` waits only for the checks the `guard on main branch` ruleset requires.
  - **No checks reported:** on gh 2.105.0, `--watch` exits 1 at once when no checks have registered yet, as just after a push. That exit means the run hasn't started, not that it failed.
  - **The timeout:** a CI run took 2–2.5 minutes in December 2026, longer than Claude Code's default 120-second Bash timeout.
  - **Source:** an independent review of [#212](https://github.com/DetweilerRyan/split/pull/212) found these three; the owner [asked for the fixes](https://github.com/DetweilerRyan/split/pull/212#issuecomment-7318399392).
- **Recheck after `main` moves, even on a clean rebase.** A change on `main` can break a pull request's tests without touching its lines. market-research's procedure records the case: a pull request marked ready, then `main` marked a platform not supported, and the pull request merged without a second run. Two of its tests named that platform, so `main` failed until a fix merged.

## Before pushing

- **Fetch first.** On 2026-11-20, GitHub Copilot pushed `8e5f8cc` to the branch of [#31](https://github.com/DetweilerRyan/split/pull/31) while a Claude session had local commits on it. Rebasing onto the remote branch kept both. A plain push would have been rejected, and a force-push would have discarded Copilot's commit.
- **Check the pull request is still open.** A push after the merge lands on a branch nobody will merge, and GitHub gives no warning.

## Changed test expectations

Why a pull request must list its changed test expectations, and where the rule comes from, is in [reviewing-work.meta.md](reviewing-work.meta.md#changed-test-expectations): the description carries the list so that a review can check it.
