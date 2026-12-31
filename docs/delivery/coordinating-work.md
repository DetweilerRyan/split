# Coordinating work

When a session has more than one branch to deliver, this procedure says who does each part of the work. The procedure for each stage, which the [delivery index](README.md) lists, says how.

A **fresh agent** starts with none of the session's context, such as a subagent or a new session.

## A fresh agent for each branch

A session with more than one branch to deliver coordinates, and a fresh agent builds each branch.

- **Build one branch in a session.** A session that has committed to one branch writes no other branch's code, but for [the two exceptions below](#when-the-coordinating-session-may-make-a-change). Wrong: opening a pull request, then creating the next issue's worktree in the same session.

## When you coordinate

- **Write the issue first,** as [Planning work](planning-work.md) says. The issue is the agent's brief.
- **Start one fresh agent for each branch.**
- **Give it the issue, and only what the issue can't hold,** such as the worktree to use.
- **Leave each branch's code to its agent,** but for [the two exceptions below](#when-the-coordinating-session-may-make-a-change).
- **Send a later change to a branch to its agent, or to another fresh one.** For the owner's feedback, choose between them [as below](#after-the-owners-feedback).
- **Enter no worktree while an agent you started is at work.** Wrong: entering a second branch's worktree to read it while the first branch's agent is still running.
- **Talk with the owner.**
- **Mark each pull request ready yourself,** when [Draft until done](submitting-work.md#draft-until-done) says it may be.

## When you are the fresh agent

- **Read [`AGENTS.md`](../../AGENTS.md) and the guides it points to before your first edit,** as any session does.
- **Work in your branch's own worktree, however you reach it.**
  - [Starting work](starting-work.md#starting-a-branch) says how for a new branch, and [Resuming work](resuming-work.md#steps) for one that exists.
  - **Enter it yourself when the tool refuses your shell commands.** Wrong: stopping at the refusal, and reporting that you couldn't work.
- **Follow the delivery procedures for your one branch.** For a branch that exists, follow [Resuming work](resuming-work.md).
- **Push your branch and open its draft pull request yourself,** with its description. Wrong: leaving the coordinating session to describe code it didn't write.
- **Leave marking it ready to the coordinating session.**
- **Tell the coordinating session when your context has been compacted,** in each report, and when it sends you a change.
- **Report what you did, what you verified and what you didn't, and each question for the owner.**

## When the coordinating session may make a change

- **You may make a small and straightforward change yourself,** to an agent's branch or on a branch of its own. Wrong: writing a new module and its tests yourself, and calling the change small because each file is short.
  - **Such a change needs no design choice,** like rewording a rule the owner gave, a fix of a line or two, or a rebase's conflict.
- **You may make any other change yourself when the owner approves the exception.** Ask before you start it.
  - **Record the owner's approval on the pull request,** as [Revising work](revising-work.md) says.
- **Hand the change to a fresh agent when you can't tell whether it's small,** or ask the owner.
- **Before you edit, open again each guide whose "Read when" matches the change,** whatever you read earlier in the session.

## Reviewing

[Reviewing work](reviewing-work.md) says how to review, and what counts as a round. When you are the agent that built the branch:

- **Review your own work yourself.**
- **Start the [round](reviewing-work.md#review-rounds) yourself.**
- **Fix what each finds yourself.**
- Wrong: leaving the round to the coordinating session, which then sends you its findings.

When you coordinate, before you mark the pull request ready:

- **Check the agent's report against the branch.**
- **Check the work against what the owner asked.**
- Wrong: marking a pull request ready on its agent's report alone.

## After the owner's feedback

[Revising work](revising-work.md#steps) has the steps. When you coordinate:

- **Put the pull request back to draft yourself.**
- **Record feedback the owner gave in the session yourself, before anyone makes the change.** Wrong: sending the owner's words to an agent, and leaving it to record them with its change.
- **Choose who makes the change.** Take the first of these that fits:
  1. **You,** when one of [the two exceptions above](#when-the-coordinating-session-may-make-a-change) lets you and you take it.
  2. **The agent that built the branch,** when all of these hold:
     - you can still send it more work;
     - its context has had no compaction, by its own word;
     - the feedback keeps its design.
  3. **A new fresh agent,** in every other case.
  - Wrong: continuing the builder after a compaction, because it knows the branch.
  - Wrong: judging whether a builder's context was compacted by how long it has run.
- **Give a new agent the pull request as its brief,** and only what the pull request can't hold. Wrong: writing the owner's feedback into the agent's brief, and not on the pull request.

When you are the agent that makes the change:

- **Do the rest of revising work yourself, but for marking the pull request ready.** Wrong: pushing the change, and leaving the coordinating session to say what changed.

## After a merge

- **Clean up the branch yourself when you coordinate,** as [Cleaning up merged work](cleaning-up-merged-work.md) says. Wrong: leaving the cleanup to the agent that built the branch.

## Changing this document

The reasons for these rules and the decisions behind them are in [coordinating-work.meta.md](coordinating-work.meta.md). Read it only when changing or questioning a rule here.
