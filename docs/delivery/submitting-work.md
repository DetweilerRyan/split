# Submitting work

A pull request's state is a message to the owner: **draft means "not yet"; ready means "you may merge this".** Keep both true, so the owner can tell from the pull request list alone what can be merged.

## Draft until done

1. **Review your own work first,** as [Reviewing work](reviewing-work.md) says.

2. **Open every pull request as a draft,** with the description [below](#what-the-description-carries).

   ```bash
   gh pr create --draft --title "<title>" --body-file <file>
   ```

3. **Wait for a CI run only when one runs.** [CI](../engineering/ci.md) runs on a pull request only while it has the `ci` label. You may add the label to have GitHub's runners check the change too:

   ```bash
   gh pr edit <n> --add-label ci
   ```

   While the label is on, wait for the run to finish after each push. Don't end the session while a draft waits only on that run.

   ```bash
   gh pr checks <n> --watch
   ```

   - **Give the command a timeout longer than a CI run,** about three minutes, or run it in the background. A run of every motion test and story takes longer.
   - **If it says no checks were reported, wait a few seconds and run it again.** The run hasn't started yet, so this isn't a failure.
   - **If a check fails,** follow [CI](../engineering/ci.md#when-a-run-fails), then wait again.

4. **Mark it ready only when:**
   - every check in [`AGENTS.md`'s definition of done](../../AGENTS.md#definition-of-done) passed in your local run, on the commit you pushed;
   - any [CI](../engineering/ci.md) run on that commit has passed;
     - Wrong: marking it ready while a run on that commit is still in progress.
   - any preview check its description lists has passed, or the owner has answered for one that couldn't run, as [Verifying work](verifying-work.md) says;
   - any review round has ended, as step 5 says;
   - every item under "For the owner to confirm" has been answered.

   ```bash
   gh pr ready <n>
   ```

   When a session coordinates the branch, [Coordinating work](coordinating-work.md#when-you-coordinate) says who marks it ready.

5. **Put it back to draft when the work reopens:**
   - an independent review (a [round](reviewing-work.md#review-rounds)) starts;
   - any other review, such as your own or the owner's, finds something to fix;
   - a new decision changes it;
   - a rebase conflicts;
   - a check fails, such as a CI run, or a check rerun after `main` moves, as [When `main` moves](#when-main-moves) says.

   After a round starts, keep it a draft until the round ends and its findings are fixed or answered. For the owner's feedback, follow [Revising work](revising-work.md). Wrong: starting a round on a ready pull request, and asking the owner in a message to hold the merge.

   ```bash
   gh pr ready <n> --undo
   ```

6. **Never use a message in place of the state.** If the owner should wait, the pull request is a draft.

The owner merges. A session never merges a pull request and never pushes to `main`. After the merge, follow [Cleaning up merged work](cleaning-up-merged-work.md).

## Before pushing to a branch that has had a pull request

- **Check the pull request is still open.** A push that lands after the merge is not part of it, and nothing warns you.

  ```bash
  gh pr view <n> --json state,isDraft
  ```

  If it has merged, branch from `origin/main` and open a new pull request for what remains.

- **Fetch first.** Another agent, such as GitHub Copilot, may have pushed to the same branch. Rebase your commits onto the remote branch rather than overwriting it.

  ```bash
  git fetch origin <branch>
  git log --oneline HEAD..origin/<branch>   # commits you don't have yet
  git rebase origin/<branch>
  ```

## When `main` moves

Rebase onto `origin/main`, never merge `main` in ([`AGENTS.md`](../../AGENTS.md#boundaries)), then run the definition-of-done checks again, even when the rebase is clean: a change on `main` can break a pull request's tests without touching its lines. Put a ready pull request back to draft if anything fails.

```bash
git fetch origin main
git rebase origin/main
git push --force-with-lease
```

## Deciding or asking the owner

- **Decide low-stakes product, UI and wording choices yourself.** List each under the description's "Decisions made". The owner can overrule one after the merge.
- **Ask the owner, under "For the owner to confirm", before:**
  - adding or changing a dependency, as [Choosing and adding dependencies](../engineering/dependencies.md) says;
  - losing a person's data, beyond what [Sync](../engineering/sync.md) allows;
  - a change that affects security;
  - a large redesign.
- **When an issue's instruction conflicts with a [code design principle](../engineering/code-design-principles.md), the principle wins.** Wrong: following an issue's instruction to merge two functions that only read alike, while noting that the merge breaks _earned complexity_.
  - **Leave the instruction out.**
  - **List it under "For the owner to confirm", naming the principle.**
  - **Do this whether or not the owner is around.**
  - **Treat a design the owner decided, quoted in the issue, the same way.**
- **When a rule of the repository keeps you from closing a gap, ask the owner.** A lint ban is such a rule, and so is a boundary in [`AGENTS.md`](../../AGENTS.md#boundaries).
  - **List the gap under "For the owner to confirm", with the options.** One option is an exception to the rule.
  - **Give the description no section for limits.**
  - Wrong: a "Known limits" section saying a refund's test needs a clock that lint refuses, above "For the owner to confirm: nothing".
  - Wrong: listing that test under "Decisions made", as a gap you chose to leave.
- **List a gap that no rule kept you from closing under "Decisions made", with the alternative.** It is a decision.
- **Put each question with what the owner needs to answer it:**
  - what it's about, in plain words;
  - the options, with what each costs;
  - the one you recommend.
- **Read the code or guide behind a question before you recommend an answer.** Wrong: recommending that every change to a screen follow a guide you haven't opened.
- **In a session, ask one question at a time.** Wrong: six questions in one message.

## What the description carries

The owner reads the description, not the diff, to decide what to look at.

- **What to look at:** three points at most, the ones that need the owner's eye.
- **Decisions made:** the record of every decision the issue didn't settle. The owner can overrule one here without it blocking the work.
  - **Each choice the session made,** with the alternative and a one-line reason.
  - **Each decision the owner made outside the issue,** quoting the owner's words, with where and when they were given, as [Revising work](revising-work.md) says.
- **For the owner to confirm:** only questions the repository and the issue can't settle, and each instruction left out for breaking a principle. [Deciding or asking the owner](#deciding-or-asking-the-owner) says which gaps go here too. Say "nothing" when there is nothing.
- **Changed test expectations:** each assertion the pull request changes in an existing test, with the reason, which a [review](reviewing-work.md) checks. "Nothing" when there is nothing. Adding a test is not a change; editing or deleting what one expects is.
- **Verification:** which checks you ran and their result, and what was not verified. A skipped step is said to be skipped.
- **Links:** each issue it closes or relates to (`Closes #<n>` closes the issue on merge). Give each closed issue its own `Closes #<n>`.

## Changing this document

The reasons for these rules, their sources, and the cases behind them are in [submitting-work.meta.md](submitting-work.meta.md). Read it only when changing or questioning a rule here.
