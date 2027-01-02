# Starting work

A piece of work is one branch, checked out in its own git worktree under `.claude/worktrees/`, and delivered as one pull request. The [delivery index](README.md) lists the procedure for each later stage.

Keep the main checkout on `main`, so its working tree only ever changes when `main` is updated.

## What a branch covers

- **Deliver related small issues in one branch and pull request.** Close each one, as [What the description carries](submitting-work.md#what-the-description-carries) says.
- **Put the next issue on a new branch, unless it's related to the current one.**
- **When a branch grows too large to review as one pull request, stop building it.** This holds after its pull request is open, too.
  - **When a session coordinates the branch, report it to that session,** which [plans the series](coordinating-work.md#when-you-coordinate).
  - **Otherwise plan the series yourself,** as [Planning work](planning-work.md#work-too-large-for-one-pull-request) says.
  - Wrong: finishing the branch first, and opening one pull request that replaces a service and everything that uses it.
- **Before a session starts a second branch, follow [Coordinating work](coordinating-work.md#a-fresh-agent-for-each-branch),** which says who builds it.
- **Start the next ready issue without asking when it conflicts with no open work.** A ready issue is:
  - open and unassigned;
  - not blocked by an open pull request or issue;
  - not waiting on the owner's design call.

## Starting a branch

For work whose branch already exists, follow [Resuming work](resuming-work.md) instead.

1. **Create the worktree from `origin/main`.** Take the first of these that fits:
   - **A builder that a coordinating session started is already in its worktree.** [When you are the builder](coordinating-work.md#when-you-are-the-builder) says how to check.
   - **In Claude Code, use the `EnterWorktree` tool,** which creates the worktree under `.claude/worktrees/` and switches the session into it.
   - **Otherwise, make it with git:**

     ```bash
     git fetch origin main
     git worktree add -b <branch> .claude/worktrees/<name> origin/main
     cd .claude/worktrees/<name>
     ```

   Claude Code can start a worktree behind `origin/main`, on a branch it names itself. Catch up before your first commit, and give the branch its name before you push:

   ```bash
   git fetch origin main
   git rebase origin/main
   git branch -m <branch>
   ```

   Name the branch as the repository's branches are named, `<kind>/<topic>` (for example `docs/worktrees`).

2. **Install dependencies in the worktree.** Each worktree has its own `node_modules`. From the worktree's root:

   ```bash
   sh scripts/prepare-sandbox.sh
   ```

3. **Run everything for the branch from its worktree**: edits, commits, the [definition-of-done checks](../../AGENTS.md#definition-of-done), and pushes. Don't run a branch's git commands from the main checkout or another worktree.

   Push a new branch the first time with its name, so that each later push needs none:

   ```bash
   git push -u origin <branch>
   ```

## Where worktrees live

- `.claude/worktrees/` is listed in `.gitignore`, which keeps oxlint and oxfmt out of it, and `vitest.config.ts` excludes it. Together they stop a check run in one checkout from also checking another worktree's files. If you move or rename the folder, update both.

## Finishing

After the pull request merges, [cleaning up merged work](cleaning-up-merged-work.md) removes the worktree along with its branch.

## Changing this document

The reasons for these rules and the decisions behind them are in [starting-work.meta.md](starting-work.meta.md). Read it only when changing or questioning a rule here.
