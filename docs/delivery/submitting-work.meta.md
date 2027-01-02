# Submitting work: reasons and sources

Why the rules in [submitting work](submitting-work.md) are as they are, and the cases behind them. Read this only when changing or questioning one of them. Following the procedure needs nothing from this file.

The procedure is adapted from the owner's market-research repository (`docs/engineering/pull-request-discipline.md`), trimmed for this repository. Its independent review on every pull request, statistics review and squash-before-rebase step were left out as heavier than this repository needs. The choice is recorded on [#32](https://github.com/DetweilerRyan/split/pull/32).

## Draft until done

- **A CI run still in progress hasn't passed.** On 2027-01-02 a session marked [#556](https://github.com/DetweilerRyan/split/pull/556) ready while a run on its last push was going. The run failed, on a test in another file ([#559](https://github.com/DetweilerRyan/split/issues/559)), and the owner found it on a pull request marked "you may merge this".
- **A listed preview check is a condition for ready,** since [#246](https://github.com/DetweilerRyan/split/pull/246). The owner chose preview checks by hand on #243, as [verifying-work.meta.md](verifying-work.meta.md) records. A pull request that lists one isn't done until it has passed. Since [#288](https://github.com/DetweilerRyan/split/issues/288) made a preview check an option on 2026-12-09, only a check the description lists holds a pull request back.
- **A review that starts puts the pull request back to draft.** The [owner decided](https://github.com/DetweilerRyan/split/pull/371#issuecomment-7628280947) it on [#371](https://github.com/DetweilerRyan/split/pull/371) in a Claude Code session on 2026-12-11. The owner's words: "you need to always put the pr into draft mode if a review is running".
  - **The case:** on 2026-12-11, a session started a further review of [#372](https://github.com/DetweilerRyan/split/pull/372) while it was ready. It told the owner in a message to hold the merge, instead of putting it back to draft. That broke step 6, "Never use a message in place of the state".
  - **Until the review ends and its findings are fixed or answered,** since a ready pull request under review may still change. "Answered" covers a finding left in place with a reason, and "ends" a review that finds nothing. Both reworded after #371's post-rebase review on 2026-12-11.
  - **An independent review, a [round](reviewing-work.md#review-rounds),** reworded on 2026-12-11 after the review the [owner's wrapper comment](https://github.com/DetweilerRyan/split/pull/371#issuecomment-7632557081) answers. The author's own check before pushing would otherwise count, and so would the owner's review. "Any other review finds something to fix" keeps those reopening the pull request only when they find something.
  - **The owner's "always" excludes the owner's own review.** The owner [confirmed it](https://github.com/DetweilerRyan/split/pull/371#issuecomment-7632821321) on #371 in a Claude Code session on 2026-12-11: "yes, exclude my own review from the draft rule". The author's own check before pushing doesn't trigger it either. Putting a ready pull request back to draft for either would block the owner's merge.
  - **The "wrong" example is the case above.**
- **The state carries the message because GitHub won't merge a draft.** A ready pull request with a message saying "please wait" still reads as mergeable from the pull request list. A draft can't be merged by accident.
- **Wait for CI before ending the session.** The owner asked for this in a Claude Code session on 2026-12-01, after [#211](https://github.com/DetweilerRyan/split/pull/211). A session had opened that pull request as a draft and stopped before CI ran. CI passed minutes later, but the draft sat until the owner asked why it wasn't ready. Waiting with `gh pr checks --watch` lets the session mark it ready, or fix a failure, itself.
  - **`--required`:** a pull request also reports Vercel's checks. A Vercel failure isn't a CI failure, and [CI's failure procedure](../engineering/ci.md#when-a-run-fails) doesn't cover it. On 2026-12-01, `--required` waited only for the checks the `guard on main branch` ruleset required.
  - **No checks reported:** on gh 2.105.0, `--watch` exits 1 at once when no checks have registered yet, as just after a push. That exit means the run hasn't started, not that it failed.
  - **The timeout:** a CI run took 2–2.5 minutes in December 2026, longer than Claude Code's default 120-second Bash timeout.
  - **Source:** an independent review of [#212](https://github.com/DetweilerRyan/split/pull/212) found these three; the owner [asked for the fixes](https://github.com/DetweilerRyan/split/pull/212#issuecomment-7318399392).
- **Recheck after `main` moves, even on a clean rebase.** A change on `main` can break a pull request's tests without touching its lines. market-research's procedure records the case: a pull request marked ready, then `main` marked a platform not supported, and the pull request merged without a second run. Two of its tests named that platform, so `main` failed until a fix merged.

- **CI is optional, and the local run is what makes a pull request ready,** since the owner's alpha decisions of 2026-12-10, on [#329](https://github.com/DetweilerRyan/split/issues/329). From then, CI ran on a pull request only with the `ci` label, as [ci.meta.md](../engineering/ci.meta.md#decisions) records. The wait for CI above still applies when a run happens. Agents still run every definition-of-done check locally before marking a pull request ready.
  - **`--required` was dropped** from the wait, since on 2026-12-10 the `guard on main` ruleset stopped requiring a check, so it would wait for nothing. From then, Vercel's check appeared only on a `preview/` branch's commit, as [deployment.meta.md](../engineering/deployment.meta.md#which-branches-deploy) records.
  - **The earlier reasons above still apply** to a run that happens: the session waits for it and fixes a failure itself.

- **Motion tests and stories have no condition for ready of their own,** since the definition of done [runs those a branch could affect](../engineering/testing/motion-testing.meta.md#run-only-for-a-change-that-could-affect-them).

## Deciding or asking the owner

- **A question comes with its context, its options and a recommendation, and one at a time in a session.** The owner answers from the message alone, often away from the code, and answers each as it comes.
  - **The case:** on 2027-01-02, [#536](https://github.com/DetweilerRyan/split/pull/536) had six questions open. Put one at a time, each with its options, three ended otherwise than the session had first recommended.
  - **Why the code or guide is read first:** on 2027-01-01 a session recommended sending every change to a screen through the design procedure. It then read the procedure's seven steps, and recommended the opposite ([#546](https://github.com/DetweilerRyan/split/pull/546)).
  - **Cost:** six questions take six turns.
- **The session decides low-stakes product, UI and wording choices,** and lists them under "Decisions made", since the owner's alpha decisions of 2026-12-10, on [#329](https://github.com/DetweilerRyan/split/issues/329). The owner can overrule one after the merge. Before, such choices often became questions that held a pull request as a draft.
- **Still asked:** dependencies, data loss, security and large redesigns, as #329 lists them. Data loss excludes what [Sync](../engineering/sync.md) allows, since #329 also decided stored room data may break.
- **What would reopen it:** a merged choice the owner had to undo that a question would have caught, or users other than the owner.
- **A code design principle outranks an issue's instruction,** the owner's decision on [#368](https://github.com/DetweilerRyan/split/issues/368), after a retrospective on 2026-12-11.
  - **The case:** by 2026-12-11, on [#363](https://github.com/DetweilerRyan/split/pull/363), the implementing agent saw that some merges its issue asked for had a cost. It made them anyway. The owner had three undone, as [the principles' sidecar](../engineering/code-design-principles.meta.md#earned-complexitys-duplication-test) records. Nothing said a principle outranks an issue's instruction.
  - **Left out and asked, not followed and noted,** so the code that reaches `main` keeps the principles, and the owner settles the conflict.
  - **Whether or not the owner is around:** a session that can't ask still leaves the instruction out. A question keeps the pull request a draft until it's answered, and a merged breach can't wait.
  - **A design the owner decided, quoted in an issue, gives way too.** It was added on 2026-12-11, after #371's review of fe99322, which the [owner's wrapper comment](https://github.com/DetweilerRyan/split/pull/371#issuecomment-7632557081) answers, when [planning work](planning-work.md) let an issue name such a design. The owner is asked, since the conflict is between two of the owner's own decisions.
    - **The owner confirmed it.** On [#371](https://github.com/DetweilerRyan/split/pull/371#issuecomment-7635739074), in a Claude Code session on 2026-12-11, the owner said: "Keep the rule in `submitting-work.md`: a design the owner decided, quoted in the issue, still gives way to a code design principle." The agent lists it under "For the owner to confirm". The recording comment gives the reason: "so the owner decides with the conflict in view".
  - **Not taken:** a principles step in every agent brief. It would repeat this rule and [reviewing work](reviewing-work.meta.md#what-the-issue-prescribed)'s in every brief, and drift.
  - **The "wrong" example is the case above.**

### A gap a rule kept you from closing

- **A gap that a rule of the repository kept a session from closing goes to the owner as a question, with options.** Without the rule, leaving a gap costs nothing. The retrospectives behind [#541](https://github.com/DetweilerRyan/split/issues/541) found, on 2026-12-31, a test left out because lint refused what it needed. It was written under a "Known limits" heading, with "nothing" for the owner to confirm, and the pull request was marked ready.
  - **Why a question:** only the owner can say whether a rule's reason holds in a case the rule didn't foresee. A session reads a ban as final.
  - **No section for limits.** No procedure defined one. A section that holds anything left undone lets a gap pass as told, with nobody deciding it.
  - **Gap left open: a gap that a missing permission or a missing tool caused.** The rule names only the repository's rules. Such a gap is already a question the repository can't settle.
  - **Option not taken: removing the one-line lint disable that [`AGENTS.md`](../../AGENTS.md#definition-of-done) allows.** Every ban would become a question, and the disable is used rightly elsewhere.
  - **Cost:** the pull request stays a draft until the owner answers.
  - **Reopen when:** the owner answers such questions the same way each time. The rule in question should then change instead.
  - **The first "wrong" example is the case above,** with its names made up.
  - **Only a gap that no rule kept a session from closing is a decision.** [A review](https://github.com/DetweilerRyan/split/pull/542#discussion_r5113071674) on 2026-12-31 read the rule as someone who wants to ask nothing would. Lint refused the test, the session chose not to disable the rule, so it "chose to leave" the gap. The second "wrong" example is that reading.

## What the description carries

- **"Decisions made" records the owner's decisions too,** since [#329](https://github.com/DetweilerRyan/split/issues/329). Feedback given in a session used to be posted as a separate pull request comment before acting, as [revising-work.meta.md](revising-work.meta.md) records. Each closed issue gets its own `Closes` line because small related issues now share a pull request.

## Before pushing

- **Fetch first.** On 2026-11-20, GitHub Copilot pushed a commit to the branch of [#31](https://github.com/DetweilerRyan/split/pull/31) while a Claude session had local commits on it. Rebasing onto the remote branch kept both. A plain push would have been rejected, and a force-push would have discarded Copilot's commit.
- **Check the pull request is still open.** A push after the merge lands on a branch nobody will merge, and GitHub gives no warning.

## Changed test expectations

Why a pull request must list its changed test expectations, and where the rule comes from, is in [reviewing-work.meta.md](reviewing-work.meta.md#changed-test-expectations): the description carries the list so that a review can check it.
