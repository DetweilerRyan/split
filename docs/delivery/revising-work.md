# Revising work

When the owner gives feedback on submitted work, record it on the pull request and act on it. Feedback can come as a GitHub review or in a session's conversation. Either way the pull request is the record: a session's context doesn't outlast it, and [resuming work](resuming-work.md) reads the pull request, not an earlier conversation.

**Any request in the session that changes an open pull request is feedback,** draft or ready, even when it reads as a new task. That includes:

- approving a dependency or a recommendation;
- choosing between options the session offered;
- asking for something to be added, moved or renamed.

If the change will land on the branch of a pull request that is open, follow the steps below.

## Steps

Replace `<n>` with the pull request number.

When a session coordinates the branch, [Coordinating work](coordinating-work.md#after-the-owners-feedback) says who does each step, and who makes the change.

1. **Reopen.** Put the pull request back to draft, as [Draft until done](submitting-work.md#draft-until-done) says.

2. **Record feedback given in the session under the description's "Decisions made".** Quote the owner's words, and say where and when they were given, for example "Claude Code session, 2026-11-21". Update the description before you push the change. Feedback given as a GitHub review is already recorded; skip this step for it.

   ```bash
   gh pr edit <n> --body-file <file>
   ```

3. **Make the change.**
   - **Give a rule that records an owner's decision a "wrong" example** of what the owner rejected, in the document, beside the rule.
   - **Check the rule's wording rules that example out.** A wording that lets the rejected option through records a different decision. Wrong: the owner rejects props built from a child's props, and the rule reads "list each prop", which `Pick<ChildProps, 'a' | 'b'>` still does.

4. **Keep the description current.** Update the sections in [What the description carries](submitting-work.md#what-the-description-carries) so they describe the pull request as it is now. Keep each piece of feedback given in the session in "Decisions made" until the pull request merges, and say when a later one replaces it. Leave feedback given on GitHub where it was given, with its reply there, and don't copy it into the description.

5. **Give the reason for a decision a later session could undo or argue again** in the changed file's sidecar, as [Meta sidecars](../prose/meta-sidecars.md#when-a-decision-gets-an-entry) says.

6. **Review your own work again** before pushing, as [Reviewing work](reviewing-work.md) says. Read the whole branch diff, not only the revision: a change made for one comment can break something elsewhere on the branch.

7. **Push and reply.** Run the [definition-of-done checks](../../AGENTS.md#definition-of-done) and push.
   - **For feedback given on GitHub, reply to say what changed and in which commits.** Reply to an inline review comment in its thread. A pull request comment has no thread, so post a new comment that links to the one it answers.
   - **For feedback given in the session, say what changed in its "Decisions made" entry.**
   - **In either case, say which option was taken where the owner was given options,** and why where the feedback was declined or changed.
   - **Say what the self-review found,** in the reply or the entry.

8. **Mark it ready** as [Draft until done](submitting-work.md#draft-until-done) says.

## Changing this document

The reasons for these rules and the decisions behind them are in [revising-work.meta.md](revising-work.meta.md). Read it only when changing or questioning a rule here.
