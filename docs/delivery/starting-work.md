# Starting work

A piece of work is one branch, checked out in its own git worktree under `.claude/worktrees/`, and delivered as one pull request. The [delivery index](README.md) lists the procedure for each later stage.

Keep the main checkout on `main`, so its working tree only ever changes when `main` is updated.

## What a branch covers

- **Deliver related small issues in one branch and pull request.** Close each one, as [What the description carries](submitting-work.md#what-the-description-carries) says.
- **Put the next issue on a new branch, unless it's related to the current one.**
- **Build one branch in a session.** A session that has committed to one branch writes no other branch's code, but for [the two exceptions below](#when-the-coordinating-session-may-make-a-change). Wrong: opening a pull request, then creating the next issue's worktree in the same session.
- **Start the next ready issue without asking when it conflicts with no open work,** by handing its branch to a fresh agent, as [below](#a-fresh-agent-for-each-branch). A ready issue is:
  - open and unassigned;
  - not blocked by an open pull request or issue;
  - not waiting on the owner's design call.

## A fresh agent for each branch

A fresh agent starts with none of the session's context, such as a subagent or a new session. A session with more than one branch to deliver coordinates, and a fresh agent builds each branch.

When you coordinate:

- **Write the issue first,** as [Planning work](planning-work.md) says. The issue is the agent's brief.
- **Start one fresh agent for each branch.**
- **Give it the issue, and only what the issue can't hold,** such as the worktree to use.
- **Leave each branch's code to its agent,** but for [the two exceptions below](#when-the-coordinating-session-may-make-a-change). Send a later change to a branch, such as the owner's feedback, to that agent or to another fresh one.
- **Talk with the owner.**
- **Record the owner's words on the pull request,** as [Revising work](revising-work.md) says.
- **Mark the pull request ready,** when [Draft until done](submitting-work.md#draft-until-done) says it may be.

When you are the fresh agent:

- **Read [`AGENTS.md`](../../AGENTS.md) and the guides it points to before your first edit,** as any session does.
- **Follow these procedures for your one branch.** For a branch that exists, follow [Resuming work](resuming-work.md).
- **Push your branch and open its draft pull request yourself,** with its description. Wrong: leaving the coordinating session to describe code it didn't write.
- **Report what you did, what you verified and what you didn't, and each question for the owner.**

### When the coordinating session may make a change

- **You may make a small and straightforward change yourself,** to an agent's branch or on a branch of its own. Wrong: writing a new module and its tests yourself, and calling the change small because each file is short.
  - **Such a change needs no design choice,** such as rewording a rule the owner gave, a fix of a line or two, or a rebase's conflict.
- **You may make any other change yourself when the owner approves the exception.** Ask before you start it.
  - **Record the owner's approval on the pull request,** as [Revising work](revising-work.md) says.
- **Hand the change to a fresh agent when you can't tell whether it's small,** or ask the owner.
- **Before you edit, open again each guide whose "Read when" matches the change,** whatever you read earlier in the session.

## Starting a branch

For work whose branch already exists, follow [Resuming work](resuming-work.md) instead.

1. **Create the worktree from `origin/main`.** In Claude Code, use the `EnterWorktree` tool, which creates it under `.claude/worktrees/` and switches the session into it. Otherwise:

   ```bash
   git fetch origin main
   git worktree add -b <branch> .claude/worktrees/<name> origin/main
   cd .claude/worktrees/<name>
   ```

   Name the branch as the repository's branches are named, `<kind>/<topic>` (for example `docs/worktrees`), and rename a generated one with `git branch -m <branch>` before pushing.

2. **Install dependencies in the worktree.** Each worktree has its own `node_modules`. From the worktree's root:

   ```bash
   sh scripts/prepare-sandbox.sh
   ```

3. **Run everything for the branch from its worktree**: edits, commits, the [definition-of-done checks](../../AGENTS.md#definition-of-done), and pushes. Don't run a branch's git commands from the main checkout or another worktree.

## Where worktrees live

- `.claude/worktrees/` is listed in `.gitignore`, which keeps oxlint and oxfmt out of it, and `vitest.config.ts` excludes it. Together they stop a check run in one checkout from also checking another worktree's files. If you move or rename the folder, update both.

## Finishing

After the pull request merges, [cleaning up merged work](cleaning-up-merged-work.md) removes the worktree along with its branch.

## Changing this document

The reasons for these rules and the decisions behind them are in [starting-work.meta.md](starting-work.meta.md). Read it only when changing or questioning a rule here.
