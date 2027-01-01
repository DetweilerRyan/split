# Coordinating work: reasons

Why [coordinating work](coordinating-work.md) says what it does. Read this only when changing or questioning a rule there. Following the procedure needs nothing from this file.

## A document of its own

- **The roles have one procedure, and each stage's procedure links to it.** They span every stage, from building a branch to cleaning up after its merge.
  - **Option not taken: a section of [starting work](starting-work.md).** Its trigger is starting a new branch, so an agent handed a branch that exists never meets the roles.
  - **Cost:** one more procedure to read, and a line in each of six procedures that links here.
  - **[The index's sidecar](README.meta.md) explains its name.**

## The three roles

- **Three named roles, and each one's section says what it is given, hands back and leaves.** A reader follows the rules of the role it holds, so it has to know which one that is.
  - **Where the three parts come from:** "Persona-as-Code: Defining Agent Roles as Structured Docs" ([agentpatterns.ai](https://agentpatterns.ai/patterns/agent-design/persona-as-code/index.md), read on 2026-12-31). It gives a role its responsibilities, its output artifacts, its constraints and its scope exclusions. It says "The scope exclusions are as important as the responsibilities". That is the site author's judgment, and the page gives no measurement.
  - **The builder and the reviewer each have a definition file, which names the role and points here.** [The builder's sidecar](../../.claude/agents/builder.meta.md) and [the reviewer's](../../.claude/agents/reviewer.meta.md) have their reasons.
  - **Option not taken: a definition file for the coordinator.** It is a preference, with no reason beyond the same page's warning.
    - **The warning:** it says Anthropic "now advises against fixed sub-agent roles". The source it cites wasn't read.
  - **Cost:** the names are asked of a reader. Nothing stops a session acting outside its role.
  - **Cost:** each hand-over is stated from both ends, once for the role that gives and once for the one that takes. A change to one has to change the other.

## A fresh agent for each branch

- **One branch a session, and a fresh agent for each further branch.** A long session outlives what it read. The retrospectives behind [#541](https://github.com/DetweilerRyan/split/issues/541) found, on 2026-12-31, a session 15 days and 23 compactions old that had read the guides on its first day. Its summaries kept the rules lint enforces, none of the guides' others, and a rule nobody wrote.
  - **Why a fresh agent:** it reads the indexes in its first minute, and a small pull request ends before its first compaction.
  - **Option not taken: the session that finished one issue starting the next itself.** It asks nothing of the owner, and it's how one session comes to build eight pull requests.
  - **Option not taken: a hook that refuses a second new branch in a session.** Held until the rule is seen to be skipped.
  - **Cost:** the coordinating session sees only what each agent reports, and the owner speaks to the work at one remove.
  - **Reopen when:** a session still builds a second branch. The hook is then worth its cost.
  - **Reopen when:** a pull request built this way needs more than one compaction.
  - **The "wrong" example is the case above.**

## When you coordinate

- **The coordinator enters a branch's worktree to start its agent, and leaves as soon as the agent has started.** Claude Code keeps the agent to that worktree. So several branches' agents work at once, and the coordinator is free in between.
  - **The documentation, read on 2027-01-01:**
    - A session "becomes isolated when you start it with `--worktree` but not `--tmux`, or Claude moves it with `EnterWorktree`" ([worktrees](https://code.claude.com/docs/en/worktrees#how-claude-code-enforces-isolation)).
    - "The same enforcement covers every subagent Claude spawns from the isolated session" (the same section).
    - A refused command "would run in the main checkout, or in another worktree inside the main checkout" ([errors](https://code.claude.com/docs/en/errors#command-blocked-by-the-worktree-isolation-checks)).
    - **No page says what becomes of an agent when its session leaves the worktree.** The [changelog](https://code.claude.com/docs/en/changelog) has one line, under 2.1.290: "Fixed background subagents losing write and Bash access in their worktree after the main session enters or exits a different worktree".
  - **Tried on 2027-01-01, with Claude Code 2.1.358,** in a scratch repository with three worktrees under `.claude/worktrees/`. Each session was headless, started with `claude -p` in the main checkout, on Sonnet 5.6. Each result was seen once, but where it says otherwise:
    - **A session inside a worktree was kept to it.** The tool refused it a write in another worktree, a write in the main checkout, and a git command in either.
      - **So were the agents it started there.** The tool refused one of them `EnterWorktree` for another worktree.
    - **Leaving lifted that for the session.** After `ExitWorktree` with `action: "keep"`, it wrote in another worktree by path, and committed there with `git -C`.
    - **An agent stayed in the worktree it was started in, after its session left.** Its later commands ran there, in three sessions. The session had by then gone back to the main checkout, or into another worktree.
    - **The tool still kept that agent to its worktree.** With the session back in the main checkout, it refused the agent a write in another worktree and in the main checkout. It refused it a git command in either, too. With the session in another worktree, it refused the agent a write there.
    - **Two such agents worked at the same time,** and each one's commits landed on its own worktree's branch. Meanwhile the session committed in a third worktree, by path.
    - **An agent started from the main checkout stopped when its session entered a worktree.** The tool refused each of its commands, and its write to a worktree.
    - **A finished agent that was sent more work ran where its session then was.** Sent from the main checkout, its commands ran there, on `main`. Sent from its own worktree, it worked there after the session left again.
      - **The tool no longer kept it there.** Its one write to another worktree went through.
  - **Observed on 2026-12-31, in one session,** and each case fits:
    - **Twice,** the tool refused a subagent's shell commands after its session entered another worktree. Each subagent recovered by entering a worktree itself.
    - **Once,** it refused a subagent its branch's worktree, and then refused the switch too. The message said the agent's writes were limited to the worktree its session was in.
    - **When the session then entered that branch's worktree,** the same agent's commands ran there.
    - **A reviewer's commands ran in its branch's worktree from its first one.** Where its session was when it started isn't recorded.
  - **Four reports in Claude Code's issue tracker tell of one agent's move repointing the others:** anthropics/claude-code#89102, #84493, #84685 and #88950. All were opened in August 2026, before that changelog line, and were closed by 2027-01-01. Only their titles were read.
  - **Why the coordinator leaves at once:** while it is inside a worktree, the tool refuses every agent it started from the main checkout.
  - **Why more work is sent from the agent's worktree:** a continued agent runs where its session is, as tried above. Sent from the main checkout, a builder's `git commit` would land on `main`.
  - **Why the builder tries once to enter:** it worked twice and was refused once, on 2026-12-31. Neither page says when an isolated session's subagent may switch.
    - **Why only once:** "Lazy Worktree Isolation", on agentpatterns.ai, read on 2026-12-31, reports a fault in an agent entering by itself. It cites [anthropics/claude-code#62372](https://github.com/anthropics/claude-code/issues/62372).
  - **Why it then reports, and changes nothing:** only the coordinator can move the session. On 2026-12-31 the refusal told the agent to edit the copy in the session's worktree, which was another branch's.
  - **Option not taken: the coordinator stays in the worktree until the agent reports.** It rests on the documented isolation alone. One branch's agents then work at a time, and the coordinator can do nothing else meanwhile.
  - **Option not taken: a coordinator that enters no worktree, and gives each agent its worktree's path.** Tried on 2027-01-01, in the same repository. Two agents committed at the same time, each naming its own worktree in the command.
    - **Nothing kept an agent to its worktree.** One wrote in the other's worktree, and in the main checkout.
    - **Each of an agent's commands started in the main checkout,** so a plain `git commit` would land on `main`.
    - **Neither agent could enter its worktree.** The tool said: "switching is only available to sessions whose working directory is inside a worktree of this repository".
  - **Option not taken: worktree isolation given when the agent is started.** Tried on 2027-01-01, in the same repository. Each of two agents got a new worktree, `agent-<id>`, on a new branch at the default branch's commit.
    - **The tool kept each agent to that worktree,** and refused each `EnterWorktree` for a branch's own worktree. So such an agent can't take over a branch that exists.
    - **The documentation agrees.** Its subagents page says the worktree "branches from your default branch". [Starting work](starting-work.md) gives each branch a worktree that stays.
    - **It may also move a rebase to the coordinator.** "Worktree-Isolated Subagents and the Shared-Branch Guard", on agentpatterns.ai, read on 2026-12-31, says such a subagent may be refused git commands that rewrite a branch.
  - **Option not taken: the agent works in a clone of the branch and pushes from it.** One agent did, on 2026-12-31. It cost a second install, and left the branch's worktree behind its remote.
  - **Option not tried: a Claude Code session of its own for each builder,** started in the branch's worktree. Each is a whole session, which the coordinator hears from only by message.
  - **Cost:** the rule rests on behaviour that only a changelog line documents.
  - **Cost:** an agent started from the main checkout stops while the coordinator is inside a worktree.
  - **Cost:** nothing keeps a continued agent to its worktree.
  - **Not tried:** an interactive session, this repository's own worktrees, a builder's whole build with its checks, and an agent whose context is compacted.
  - **Reopen when:** an agent's command runs outside its worktree, or the tool refuses an agent its own worktree after the coordinator leaves. The coordinator then stays until the agent reports.
- **Each rule that names an agent type falls back on a brief.** Claude Code offers a session the definitions of the checkout it started in, so a session isn't always offered `builder` or `reviewer`.
  - **The documentation, read on 2027-01-01:** "Project subagents are discovered by walking up from the current working directory" ([subagents](https://code.claude.com/docs/en/sub-agents#choose-the-subagent-scope)).
  - **Tried on 2027-01-01, with Claude Code 2.1.358:**
    - **A session started in this repository's main checkout was offered neither type.** Its `main` was then behind `origin/main`, and held no `.claude/agents/`.
    - **A session started in a worktree that held both definitions was offered both.**
    - **Entering a worktree changed nothing.** In the scratch repository, a session entered a worktree that held one more definition. Asked to start it, the tool said: "Agent type 'trial-only' not found".
  - **So a definition reaches a coordinator once it is on `main` and the main checkout has pulled it.** On 2026-12-31 both rounds of [#542](https://github.com/DetweilerRyan/split/pull/542) ran as ordinary agents, while the reviewer's definition was only on that branch.

## When you are the builder

- **The builder opens its branch's draft pull request, and the coordinator marks it ready.** The agent that wrote the code knows what its description must say. The session that talks with the owner knows when each question is answered.
  - **Option not taken: the coordinating session pushes and opens every pull request.** One session then holds every record, but it describes code it didn't write, from an agent's report.
- **The builder reads the guides in its own worktree.** Claude Code loads a subagent the project instructions of its session's checkout, which can be another branch's.
  - **The documentation, read on 2027-01-01:** a subagent's context holds "every level of the CLAUDE.md hierarchy the main conversation loads" ([subagents](https://code.claude.com/docs/en/sub-agents#what-loads-at-startup)).
  - **Observed on 2027-01-01:** a builder started in one branch's worktree was loaded `CLAUDE.md`, `AGENTS.md` and two indexes labelled with another branch's worktree. That branch's indexes had rows `main` didn't yet have.

## When you are the reviewer

- **The reviewer's rules are a fixed brief, and nobody writes one for the change.** [The case under Reviewing](#reviewing) is why: an author's brief told its reviewer what to think of the work.
  - **In Claude Code the reviewer starts from [a definition file](../../.claude/agents/reviewer.md), which points at these rules.** [Its sidecar](../../.claude/agents/reviewer.meta.md) has its reasons, and a trial of it.
  - **Elsewhere the coordinator hands the rules over as the brief.** Both ways give the reviewer the same rules.
  - **The coordinator adds only what the pull request and the issue can't hold.** A reviewer needs to know a limit of its machine, and nothing of that tells it what to think of the change.
- **The reviewer reads the issue, then the diff, and the description last, as claims to test.** The description is the builder's account of its own work. The first retrospective behind [#541](https://github.com/DetweilerRyan/split/issues/541) found, on 2026-12-31, a description saying a review "found no fault in the functions or their tests". That review had listed one.
  - **A study's default agrees:** "A Separate Critic Over Completion-Time Self-Checking" ([agentpatterns.ai](https://agentpatterns.ai/verification/separate-critic-over-self-recheck/index.md), read on 2026-12-31) reports one comparison of 17 designs. Its authors start a critic on the task and the changes. The page says to keep the conditions attached: a 31-task subset, and one critic model.
  - **A second study is weaker support:** "When Your Agent's Verifier Reads the Same False Premise" ([agentpatterns.ai](https://agentpatterns.ai/patterns/anti-patterns/verifier-reads-the-same-premise/index.md), read on 2026-12-31). Tests written from a task description that held a false sentence chose wrong programs more often. It measured choosing between programs, not review, and only with a false sentence put in.
  - **Option not taken: the description first.** It tells the reviewer what to look for, and so what to find.
  - **Cost:** the reviewer works out from the diff what the description would have told it.
- **The reviewer says which commit it read, and a second round starts from that commit as the branch has it now.** A second round reads the range from that commit to the branch's head. The range holds the later commits alone only while the commit is on the branch.
  - **The case,** from [a review](https://github.com/DetweilerRyan/split/pull/542#discussion_r5113225291) on 2026-12-31: [submitting work](submitting-work.md#when-main-moves) has a branch rebased when `main` moves. The commit the first round read then has a new id, and the range from the old one holds everything `main` gained.
  - **Why the reviewer checks it first:** a wrong range reads as other pull requests' work, and nothing in the diff says so.
  - **Option not taken: `git range-diff`.** It shows how a series of commits changed, and a reviewer checks the lines of files.
  - **Option not taken: no rebase before the second round.** The second round runs last, and `main` can move before it.
- **A reviewer refused its commands reports at once.** Its definition has no tool that enters a worktree.
- **The reviewer changes nothing.** The second retrospective weighed a fresh agent writing the fixes, and rejected it: "It would patch as literally as the author, with less knowledge of the design."
  - **The study above gave its critic no edit rights either.** The page's first takeaway is a critic that "hands findings back without edit rights".

## When the coordinating session may make a change

- **The coordinating session may make a small and straightforward change itself, or any change the owner approves.** A fresh agent costs a brief, a report and a reading of that report. For a change of a few lines, that costs more than the change.
  - **Why it reads the matching guides again first:** the rule exists because a long session outlives what it read. The exception keeps the reading and drops only the hand-over.
  - **Option not taken: a limit in lines.** A change can be short and still hold a design choice, and a long one can be a plain move.
  - **Cost:** "small" is a judgment, made by the session the rule doesn't trust to remember. The rule sends a doubtful case to a fresh agent or to the owner.
  - **Reopen when:** a change made under the exception breaks a rule that a guide held.
- **The coordinating session changes only a branch no agent is at work on.** A worktree has one index, so a second writer's `git add` and `git commit` take in the first writer's staged files. Nobody tried it.

## Reviewing

- **The builder reviews its own work once, as a check, and the coordinator starts the independent review.** The retrospectives behind [#541](https://github.com/DetweilerRyan/split/issues/541) found, on 2026-12-31, an author that started its own reviews and wrote their briefs.
  - **Each of twelve briefs had a reading list written by hand.** None named the types guide, and one named the error guide.
  - **One brief framed the work:** "This one must be small, standard, and correct."
  - **Why the coordinator:** "Role-Declared Context Mode: Where the Inherit Decision Lives" ([agentpatterns.ai](https://agentpatterns.ai/patterns/multi-agent/role-declared-context-mode/index.md), read on 2026-12-31) says of an agent that produces the work and also briefs its verifier: "a dispatch-time choice puts the producer in charge of its verifier's independence".
    - **Its one measurement doesn't settle it.** In the single study it cites, a fresh reviewer given the work alone wasn't significantly ahead of one also given the prompt that produced it. So the case carries this rule, and the study doesn't.
  - **Option not taken: the builder starts its own round, since it fixes the findings.** It saves the coordinator a step, and it is the case above.
  - **Cost:** the coordinator starts one more agent for each pull request that changes code, and reads its report.
  - **Cost:** nothing enforces the rule. Claude Code's documentation, read on 2026-12-31, says "By default, a subagent can spawn subagents of its own" ([subagents](https://code.claude.com/docs/en/sub-agents#let-subagents-spawn-their-own-subagents)).
    - **A definition can't name which types its subagent may start.** The page says such a list applies only to an agent run as the main thread. A definition can leave out the `Agent` tool.
  - **Reopen when:** a builder starts its own reviewer. Its [definition](../../.claude/agents/builder.meta.md#tools-and-model) then loses the `Agent` tool.
- **The coordinator records each round, on [an issue](https://github.com/DetweilerRyan/split/issues/545).** Only the coordinator sees what the reviewer cost, which Claude Code reports when the agent finishes, and how each finding was answered.
  - **Why the procedure links an issue:** the record is a trial with an end. The issue says when its summary is due, and what the summary decides. [Single source of truth](../prose/single-source-of-truth.md#referencing-code) asks a procedure to avoid such a link, and this one is where the entries go.
  - **The issue owns the entry's format,** so the procedure gives none.
  - **Cost:** the entry is asked of the coordinator, and nothing marks the moment. On 2026-12-31 the entries for [#542](https://github.com/DetweilerRyan/split/pull/542)'s two rounds, written by hand, left five fields "not recorded".
  - **Reopen when:** the issue's summary is posted. What the owner decides there says whether the rule stays.
- **Findings go to the builder first, then to the coordinator under its exceptions, then to a new agent.**
  - **Why the builder first:** it holds the branch's design, as [below](#after-the-owners-feedback). "Four Producer Verdicts for Resolving Reviewer Findings" ([agentpatterns.ai](https://agentpatterns.ai/code-review/resolving-reviewer-findings/index.md), read on 2026-12-31) describes one project's workflow. It has the session that wrote the work answer the findings, "so that it recalls earlier reasoning". The page says its source reports no measurement.
  - **Why the coordinator second:** [its exceptions](#when-the-coordinating-session-may-make-a-change) cover a fix that a hand-over costs more than.
  - **Option not taken: an order without the coordinator.** Its exceptions would still stand in their own section, and the two would read two ways.
  - **Why no condition on the design:** a finding that rejects the design is answered like any other, and the answer may be to escalate it.
- **The coordinator checks the builder's report against the branch, and the work against what the owner asked.** It otherwise marks ready a pull request it knows only from a report. It also heard the owner's request first-hand, and the builder read it in a brief.
  - **[Reviewing work's sidecar](reviewing-work.meta.md#review-rounds) says why the check isn't a round.**
  - **Cost:** the coordinating session reads each branch as well as its report.

## After the owner's feedback

- **The coordinating session puts the pull request back to draft and records the owner's words, before anyone makes the change.** It hears the owner, so it can quote the words. An agent would record what a brief told it.
  - **Why first:** the entry is then the brief for whoever makes the change, as [resuming work](resuming-work.md#steps) reads it.
- **The coordinating session makes the change first, then the builder, then a new agent.**
  - **Why the coordinating session first:** [its exceptions](#when-the-coordinating-session-may-make-a-change) cover the changes a hand-over costs more than. It stays a permission.
  - **Why the builder second:** it holds the branch's design and what it tried. A new agent rebuilds that from the pull request.
  - **Why a new agent after a compaction:** a compacted context has lost what it read, as [above](#a-fresh-agent-for-each-branch).
  - **The builder says when its context was compacted.** A coordinating session can't see one from outside: on 2026-12-31 a session sent a revision to a builder that had been compacted, and learned of it from the builder's report.
    - **Option not taken: something the coordinating session can see, such as how long the builder has run.** Length is a guess at what the builder knows for certain.
    - **Cost:** the rule rests on the agent's word, given after it has lost context.
  - **Why a new agent when the feedback rejects the design:** what the builder holds is then the design that the feedback replaces.
  - **Cost:** the coordinating session judges whether feedback keeps a design.
  - **Reopen when:** a builder continued for feedback breaks a rule that a guide held.
- **A new agent's brief is the pull request.** It already holds the owner's words and what is settled. A brief that held them too would be a second copy.

## After a merge

- **The coordinating session cleans up,** since it hears of the merge from the owner.
