# Delivery

How a decision becomes merged code: the procedures for a piece of work, in the order it moves through them. A piece of work may start as an issue, which [planning work](planning-work.md) says how to write. It is then one branch, checked out in its own worktree and delivered as one pull request; [starting work](starting-work.md) says how it is set up.

These procedures are for agents, and they run in a [Docker Sandbox](../../.sbx-kits/splitsmart/README.md). They never run in the [dev container](../../.devcontainer/README.md), which is for the owner's editing.

[`AGENTS.md`](../../AGENTS.md) points here rather than to each procedure. Read this index, then each procedure whose "Read when" matches.

## How work moves

```mermaid
stateDiagram-v2
    state "Planning work" as planning
    state "Starting work" as starting
    state "Reviewing work" as reviewing
    state "Submitting work: draft" as draft
    state "Ready for the owner" as ready
    state "Revising work" as revising
    state "Cleaning up merged work" as cleaning

    [*] --> planning
    [*] --> starting
    planning --> starting: issue written
    starting --> reviewing: work done
    reviewing --> draft: findings fixed
    draft --> ready: every condition step 4 of Submitting work lists
    ready --> revising: owner's feedback
    ready --> draft: any reason step 5 of Submitting work lists
    revising --> reviewing: change made
    ready --> cleaning: owner merges
    cleaning --> [*]
```

A session that picks up work an earlier session left follows [resuming work](resuming-work.md), then carries on from the stage the work is in. The procedures own the rules for each step; the diagram only shows the order.

## Index

| Procedure                                             | Read when                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| :---------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Planning work](planning-work.md)                     | Before writing or editing an issue, including one built from a tool's findings, or before planning work that one pull request can't hold                                                                                                                                                                                                                                                                                                                                             |
| [Starting work](starting-work.md)                     | Before starting work on a new branch, or choosing which issues it covers; or before moving `.claude/worktrees/`, or changing what keeps the checks out of it in `.gitignore` or `vitest.config.ts`                                                                                                                                                                                                                                                                                   |
| [Resuming work](resuming-work.md)                     | Before continuing work on a branch that an earlier session started, including after the session's context was cleared                                                                                                                                                                                                                                                                                                                                                                |
| [Reviewing work](reviewing-work.md)                   | Before opening a pull request or pushing a revision, to review your own work; before reviewing someone else's pull request, or when asked to check one; when a change adds a module or moves code into one, changes what a test expects, or adds a rule that records an owner's decision; before starting a round of review, or deciding whether a pull request needs another; or when a round's finding arrives                                                                     |
| [Submitting work](submitting-work.md)                 | Before opening a pull request, writing its description, or marking it ready; before pushing to a branch that has had a pull request; when `main` moves while a pull request is open; when a change makes a choice its issue didn't settle, such as a default or a label, affects security, could lose a person's data, or leaves a gap a rule of the repository kept open; before asking the owner a question; or when an issue's instruction conflicts with a code design principle |
| [Verifying work](verifying-work.md)                   | Before getting a Vercel preview of a branch, or checking a pull request on one, or when a change depends on something only a deploy has, such as a third-party service's real settings, a Vercel setting or the `build:vercel` script                                                                                                                                                                                                                                                |
| [Revising work](revising-work.md)                     | When the owner gives feedback on submitted work, in a review or in the session. Any request in the session that changes an open pull request is feedback, including an approval                                                                                                                                                                                                                                                                                                      |
| [Cleaning up merged work](cleaning-up-merged-work.md) | A pull request you worked on has been merged, before deleting any branch                                                                                                                                                                                                                                                                                                                                                                                                             |
| [Coordinating work](coordinating-work.md)             | Before a session starts a second branch, or hands a branch or a change to another agent; before a session that has started an agent enters or leaves a worktree, or sends one more work; when a coordinating session handed you a branch, or a pull request to review; when a round's reviewer reports; before deciding who reviews a pull request, makes a change to it, marks it ready, or cleans up after its merge                                                               |

## Adding a procedure

Follow [Adding a procedure](../engineering/README.md#adding-a-procedure) in the engineering index, with these differences:

- **Write the procedure as `docs/delivery/<verb>-work.md`.**
- **Name it for the stage of the work it covers.**
  - **Name one that spans every stage for its subject,** as coordinating work is named.
- **Add its row to the index above,** not to the engineering index.

## Changing this document

The reasons for this index's layout are in [README.meta.md](README.meta.md). Read it only when changing or questioning it.
