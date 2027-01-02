# Coordinating work

When a session has more than one branch to deliver, this procedure says who does each part of the work. The procedure for each stage, which the [delivery index](README.md) lists, says how.

A **fresh agent** starts with none of the session's context, such as a subagent or a new session.

## The three roles

Each role's section says what the role is given, what it hands back, and what it leaves to another role.

- **The coordinator** is the session that talks with the owner. [When you coordinate](#when-you-coordinate) has its rules.
- **The builder** is a fresh agent that builds one branch, or takes one over to change it. [When you are the builder](#when-you-are-the-builder) has its rules.
- **The reviewer** is a fresh agent that gives one pull request its independent review. [When you are the reviewer](#when-you-are-the-reviewer) has its rules.

## A fresh agent for each branch

A session with more than one branch to deliver coordinates, and a fresh agent builds each branch.

- **Build one branch in a session.** A session that has committed to one branch writes no other branch's code, but for [the two exceptions below](#when-the-coordinating-session-may-make-a-change). Wrong: opening a pull request, then writing the next issue's code in the same session.

## When you coordinate

The owner gives you the work, in the session.

- **Talk with the owner.**
- **Write the issue first,** as [Planning work](planning-work.md) says. The issue is the builder's brief.
- **Start one builder for each branch.**
  - **In Claude Code, start the `builder` agent,** whose [definition](../../.claude/agents/builder.md) points it at [the builder's rules](#when-you-are-the-builder). Wrong: starting an ordinary agent, and putting "builder" in its description to label it.
  - **Elsewhere, or when the session isn't offered that type, name those rules in a fresh agent's brief.**
- **You may have builders for different branches at work at once.** Wrong: holding a second branch's builder back until the first branch's builder reports.
- **Have Claude Code make each builder a worktree of its own, as it starts the agent.** The builder works there, wherever you are then and wherever you go.
  - **The `builder` agent's definition asks for that worktree.**
  - **Give an ordinary agent one with `isolation: "worktree"`, when you start it.**
  - **Elsewhere, start the builder in a worktree made as [Starting work](starting-work.md#starting-a-branch) says.**
  - Wrong: making a branch's worktree yourself, and entering it to start the builder there.
  - Wrong: starting a builder where you are, and giving it a worktree's path.
- **Before you start a builder for a branch that exists, remove any worktree that holds the branch.** Git checks a branch out in one worktree only, and the builder takes the branch into its own.
  - **Run these from the main checkout.** Replace `<name>` with the folder `git worktree list` shows beside the branch:

    ```bash
    git worktree list
    git worktree remove .claude/worktrees/<name>   # refuses while the worktree holds uncommitted work
    ```

  - **When git refuses, keep the worktree.** Ask the owner about the work it holds.
  - **Send no more work to an agent whose worktree you removed.**
- **Send a builder that has reported more work with `SendMessage`, from wherever you are.** It carries on in its own worktree.
- **Enter or leave a worktree only when no agent without a worktree of its own is at work.** Claude Code holds that agent to your place, and refuses its commands when you move.
- **Give a builder the issue, and only what the issue can't hold,** such as where its evidence is saved.
- **Send a later change to a branch to its builder, or to a new fresh agent.** For the owner's feedback, choose between them [as below](#after-the-owners-feedback).

Hand these back to the owner:

- **Mark each pull request ready yourself,** when [Draft until done](submitting-work.md#draft-until-done) says it may be.
- **Ask the owner each question an agent reports,** as [Deciding or asking the owner](submitting-work.md#deciding-or-asking-the-owner) says a question is put.

Leave these to another role:

- **Leave each branch's code to its builder,** but for [the two exceptions below](#when-the-coordinating-session-may-make-a-change).
- **Leave each pull request's independent review to its reviewer.** [Reviewing](#reviewing) says when you start one, and what you check yourself.

## When you are the builder

These rules are the builder's. The coordinator gives you a brief, and [When you coordinate](#when-you-coordinate) says what it holds.

- **Read [`AGENTS.md`](../../AGENTS.md) and the guides it points to before your first edit,** as any session does.
  - **Read them in your own worktree.** Wrong: following the copy Claude Code loaded when you started, which is the coordinator's checkout's.
- **Work in your own worktree.** Claude Code makes it when the coordinator starts you, as `.claude/worktrees/agent-<id>`, on the branch `worktree-agent-<id>`.
  - **Check that you start there, before your first edit:**

    ```bash
    git rev-parse --show-toplevel
    git branch --show-current
    ```

  - **When you start in the main checkout, or in a worktree that holds another branch, tell the coordinator.** Wrong: building in the main checkout, because the coordinator started you there.
  - **When the tool refuses your commands in your worktree, report the refusal's words to the coordinator.**
  - **In either case, change nothing more until the coordinator answers.**
  - Wrong: editing another branch's copy of a file, because the tool lets you write there.
- **Put your branch in that worktree.** [Starting work](starting-work.md#starting-a-branch) says how for a new branch, and [Resuming work](resuming-work.md#in-a-builders-own-worktree) for one that exists.
- **Follow the delivery procedures for your one branch.** For a branch that exists, follow [Resuming work](resuming-work.md).

Hand these back to the coordinator:

- **Push your branch and open its draft pull request yourself,** with its description. Wrong: leaving the coordinator to describe code it didn't write.
- **Report what you did, what you verified and what you didn't, and each question for the owner,** put as [Deciding or asking the owner](submitting-work.md#deciding-or-asking-the-owner) says.
- **Tell the coordinator when your context has been compacted,** in each report, and when it sends you a change.
  - **Judge it from your own context:** a compacted one opens with a summary in place of your earlier work.
  - Wrong: going by a notice from Claude Code about a compaction. It may be the coordinating session's.

Leave these to the coordinator:

- **Leave marking the pull request ready to the coordinator.**
- **Leave your branch's independent review to the coordinator, which starts it.** Wrong: starting a reviewer for your own branch, or writing its brief.

## When you are the reviewer

This section is your brief. [Reviewing](#reviewing) says what the coordinator gives you with it.

- **Review the one pull request you were given,** as [Reviewing work](reviewing-work.md) says. Its [guides check](reviewing-work.md#the-guides-that-govern-the-diff) says which guides to read.
- **Work in your own worktree,** which Claude Code makes when the coordinator starts you.
  - **Check the pull request out there before you read anything,** with the first command below.
  - **Read the guides and the code there.** Wrong: reading a guide in the coordinator's checkout, which can be behind the branch.
  - **Go back with the last command below before you report.** Claude Code removes a worktree that ends where it started.
- **Read the issue first.**
- **Read the whole diff next.**
  - **In a second round, read the commits made after the first round in its place.**
  - **When the commit you were given isn't on the branch, tell the coordinator before you read anything.**
- **Read the pull request's description last.**
- **Test each statement in the description against the diff, as a claim.** Wrong: reading the description first, then finding in the diff what it says is there.
  - **In a second round, test the statements about the commits you read.**
- **When the tool refuses your commands, report the refusal's words to the coordinator.**

Replace `<issue>` with the issue's number, `<n>` with the pull request's, and `<commit>` with the commit the coordinator gave you:

```bash
gh pr checkout <n> --detach                  # the branch's last commit, in your worktree
gh issue view <issue>
gh pr diff <n>                               # the whole diff
git merge-base --is-ancestor <commit> HEAD   # fails when the commit isn't on the branch
git diff <commit>..HEAD                      # a second round's commits
gh pr view <n>
git switch -                                 # back to where your worktree started
```

Hand these back to the coordinator:

- **Report each finding as [Reviewing work](reviewing-work.md) says.**
- **Tell the coordinator what you found.**
- **Add what [What a round reports](reviewing-work.md#what-a-round-reports) asks for.**
- **Say which commit you read, the branch's last one.**

Leave these to another role:

- **Change no file and no branch.** Wrong: pushing a fix for a fault you found.
- **Change nothing on the pull request but to add your findings.**

## When the coordinating session may make a change

- **You may make a small and straightforward change yourself,** to a builder's branch or on a branch of its own. Wrong: writing a new module and its tests yourself, and calling the change small because each file is short.
  - **Such a change needs no design choice,** like rewording a rule the owner gave, a fix of a line or two, or a rebase's conflict.
- **You may make any other change yourself when the owner approves the exception.** Ask before you start it.
  - **Record the owner's approval on the pull request,** as [Revising work](revising-work.md) says.
- **Hand the change to a fresh agent when you can't tell whether it's small,** or ask the owner.
- **Before you edit, open again each guide whose "Read when" matches the change,** whatever you read earlier in the session.
- **Make your own change only on a branch no agent is at work on.** Two writers in one worktree share one index. Wrong: fixing a line on a builder's branch while that builder is still at work there.
- **Make a change to a builder's branch in that builder's worktree.** [Resuming work](resuming-work.md#steps) says how to find it and enter it.

## Reviewing

[Reviewing work](reviewing-work.md) says how to review, and which pull requests get a [round](reviewing-work.md#review-rounds), its name for an independent review.

When you are the builder:

- **Review your own work yourself, once each time [Reviewing work](reviewing-work.md) asks.** Wrong: reporting that review as the pull request's independent review.
- **Answer each finding the coordinator sends you,** as [Answering a reviewer's findings](reviewing-work.md#answering-a-reviewers-findings) says.

When you coordinate, before you mark the pull request ready:

- **Start each round yourself, when [Review rounds](reviewing-work.md#review-rounds) gives the pull request one.** Wrong: asking the builder to have its own work reviewed.
- **Start each round's reviewer as a fresh agent, with [the reviewer's rules](#when-you-are-the-reviewer) as its brief.**
  - **In Claude Code, start the `reviewer` agent,** whose [definition](../../.claude/agents/reviewer.md) points it at those rules.
  - **Elsewhere, or when the session isn't offered that type, give a fresh agent those rules as its brief.**
  - **Have Claude Code make the reviewer a worktree of its own,** as [it makes a builder's](#when-you-coordinate).
- **Give the reviewer the pull request and its issue.**
- **For a second round, give it the commit the first round read too, as the branch has it now.** A rebase gives that commit a new id. Wrong: giving the id from before a rebase, so that the range holds what `main` gained.
- **Add only what those can't hold,** such as a limit of the machine it runs on.
- **Tell the reviewer nothing else about the change.** Wrong: adding that the change is small and already tested.
- **Send the reviewer's findings to whoever makes the change.** Take the first of these that fits:
  1. **The builder,** when both of these hold:
     - you can still send it more work;
     - its context has had no compaction, by its own word.
  2. **You,** when one of [the two exceptions above](#when-the-coordinating-session-may-make-a-change) lets you and you take it.
  3. **A new fresh agent,** in every other case.
- **Record each round on [the review record](https://github.com/DetweilerRyan/split/issues/545), in the format it gives,** once the round's findings are answered. Wrong: leaving the entry to the reviewer, which sees neither what it cost nor how its findings were answered.
- **Check the builder's report against the branch.**
- **Check the work against what the owner asked.**
- Wrong: marking a pull request ready on its builder's report alone.

## After the owner's feedback

[Revising work](revising-work.md#steps) has the steps. When you coordinate:

- **Put the pull request back to draft yourself.**
- **Record feedback the owner gave in the session yourself, before anyone makes the change.** Wrong: sending the owner's words to an agent, and leaving it to record them with its change.
- **Choose who makes the change.** Take the first of these that fits:
  1. **You,** when one of [the two exceptions above](#when-the-coordinating-session-may-make-a-change) lets you and you take it.
  2. **The builder,** when all of these hold:
     - you can still send it more work;
     - its context has had no compaction, by its own word;
     - the feedback keeps its design.
  3. **A new fresh agent,** in every other case.
  - Wrong: continuing the builder after a compaction, because it knows the branch.
  - Wrong: judging whether a builder's context was compacted by how long it has run.
- **Give a new agent the pull request as its brief,** and only what the pull request can't hold. Wrong: writing the owner's feedback into the agent's brief, and not on the pull request.

When you are the agent that makes the change:

- **Do the rest of revising work yourself, but for marking the pull request ready.** Wrong: pushing the change, and leaving the coordinator to say what changed.

## After a merge

- **Clean up the branch yourself when you coordinate,** as [Cleaning up merged work](cleaning-up-merged-work.md) says. Wrong: leaving the cleanup to the builder.
- **Fill in what [the review record](https://github.com/DetweilerRyan/split/issues/545) leaves for the merge,** in each entry of the pull request's rounds.

## Changing this document

The reasons for these rules and the decisions behind them are in [coordinating-work.meta.md](coordinating-work.meta.md). Read it only when changing or questioning a rule here.
