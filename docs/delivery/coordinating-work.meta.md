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

- **Claude Code makes each builder a worktree of its own, when it starts the agent.** The builder's place then doesn't depend on its session's. So a coordinator starts a builder in one step, from wherever it is, and builders for different branches work at once.
  - **The documentation, read on 2027-01-01:**
    - A subagent "starts in the main conversation's current working directory". One with `isolation: worktree` "runs its Bash and PowerShell commands inside its worktree" ([subagents](https://code.claude.com/docs/en/sub-agents#write-subagent-files)).
    - "Subagent worktrees use the same base branch as `--worktree`, so they branch from your repository's default branch" ([worktrees](https://code.claude.com/docs/en/worktrees#isolate-subagents-with-worktrees)).
    - A session that enters a worktree "becomes isolated", and "The same enforcement covers every subagent Claude spawns from the isolated session" ([worktrees](https://code.claude.com/docs/en/worktrees#how-claude-code-enforces-isolation)).
    - **No page says what becomes of an agent in its own worktree when its session moves.** The [changelog](https://code.claude.com/docs/en/changelog) has one line, under 2.1.290: "Fixed background subagents losing write and Bash access in their worktree after the main session enters or exits a different worktree".
  - **Tried on 2027-01-01, with Claude Code 2.1.358, in this repository.** A builder in its own worktree started five agents on Sonnet 5.6, each with `isolation: "worktree"`. Each was given numbered commands, and told not to work round a refusal. Each result was seen once, but where it says otherwise:
    - **Each got `.claude/worktrees/agent-<id>`, on a branch `worktree-agent-<id>`, at `origin/main`'s commit.** Seen in all five, and in the two agents that [the role files' trial](../../.claude/agents/builder.meta.md#a-worktree-of-its-own) started.
    - **The git commands a new branch needs all ran there:** `git branch -m`, a commit, `git commit --amend`, a rebase that rewrote a commit, and `git branch -d`.
    - **A finished agent that was sent more work carried on in its own worktree.** Seen in two agents, one of which had renamed its branch.
      - **The tool still kept it there.** It refused `git -C` with another worktree's path: "This agent is isolated in the worktree".
    - **Git refused an agent a branch that another worktree held:** "is already used by worktree at". With that worktree removed, `git switch` took the branch, `git branch -D` deleted the agent's own, and a commit landed.
    - **Claude Code removed the worktree of an agent that ended where it started,** and its branch. Seen in four agents, one of which had checked out another commit and gone back.
      - **It kept a worktree that ended with a commit, or on another commit.** It kept one that went back only in a later run.
    - **Claude Code locked a worktree for its agent's first run only.** `git worktree list` showed the lock during that run, and none once it ended, nor in a later run.
    - **Nothing kept an agent from removing another agent's worktree.** `git worktree remove` with the other's path ran, in two agents.
  - **A whole build, on 2027-01-01, of [#554](https://github.com/DetweilerRyan/split/pull/554).** A long-running session started this rule's builder with `isolation: "worktree"`, from inside another branch's worktree.
    - **The builder installed, ran the checks, pushed and opened its pull request from its own worktree.** The tool refused none of its commands.
    - **It rewrote a commit it had pushed, and `git push --force-with-lease` ran.**
    - **Its session moved while it worked.** At 23:00:32 UTC the session went from one hand-made worktree straight into another, with `EnterWorktree` and a path. The builder's next command ran at 23:02:00, and so did every one after.
    - **A second agent with its own worktree was at work across that move,** and had reported no refusal.
    - **An agent without one was refused every command by the session's move before that,** 14 minutes earlier. "Why a coordinator still stays where it is", below, has the case.
  - **Why the coordinator first removes the worktree that holds a branch:** git checks a branch out in one worktree only, as tried above. A new builder takes the branch into its own.
    - **Option not taken: the new builder enters the worktree that holds the branch.** The two sources disagree on whether it can. The description of `EnterWorktree`, read on 2027-01-01, says switching "also works" for "agents whose working directory was pinned at launch". On that day, in a scratch repository, the tool refused it to each of two such agents.
    - **Option not taken: the new builder takes the branch's commits under its own branch's name,** and pushes them with `git push origin HEAD:<branch>`. Nothing is removed first. The old worktree then stays, behind its remote, and every plain `git push` in the procedures fails on the two names.
    - **Option not taken: the new builder removes that worktree.** The tool allows it, as tried above. An agent then judges work it can't read: the tool refuses it a git command there.
    - **Cost:** the coordinator runs two commands before it hands a branch over. The next builder installs again.
  - **Why more work goes by `SendMessage`, from anywhere:** a continued agent carried on in its own worktree, as tried above. The documentation says "Claude uses the `SendMessage` tool with the agent's ID or name as the `to` field to resume it" ([subagents](https://code.claude.com/docs/en/sub-agents#resume-subagents)).
  - **Why a coordinator still stays where it is while an agent without a worktree of its own is at work:** that agent follows its session.
    - **In the scratch repository, on 2027-01-01,** an agent started from the main checkout was refused every command once its session entered a worktree. A finished one that was sent more work ran where its session then was.
    - **In this repository, the same day,** [a session entered a second worktree](https://github.com/DetweilerRyan/split/pull/550#issuecomment-8292852376) while such an agent worked in the first. The tool refused that agent every command: "This session is isolated in the worktree".
  - **Option not taken: the coordinator enters a branch's worktree to start its agent, and leaves.** Each start and each message then takes three steps, and the agent has no worktree of its own. It is the agent in the case just above.
    - **In the scratch repository it had worked:** an agent started that way kept its worktree after its session left, in three headless sessions.
    - **So the rule covers leaving too.** What set the two results apart isn't known, and a coordinator has no reason left to move while such an agent works.
  - **Option not taken: the coordinator stays in the worktree until the agent reports.** One branch's agents then work at a time, and the coordinator can do nothing else meanwhile.
  - **Option not taken: a coordinator that enters no worktree, and gives each agent its worktree's path.** Tried on 2027-01-01, in the scratch repository. Two agents committed at the same time, each naming its own worktree in the command.
    - **Nothing kept an agent to its worktree.** One wrote in the other's worktree, and in the main checkout.
    - **Each of an agent's commands started in the main checkout,** so a plain `git commit` would land on `main`.
  - **Option not taken: the agent works in a clone of the branch and pushes from it.** One agent did, on 2026-12-31. It cost a second install, and left the branch's worktree behind its remote.
  - **Option not tried: a Claude Code session of its own for each builder.** Each is a whole session, which the coordinator hears from only by message.
  - **Cost:** a builder's worktree is named `agent-<id>`, which says nothing of its branch. `git worktree list` shows the branch beside it.
  - **Cost:** each builder installs its own dependencies. On 2027-01-01 that took 20 seconds, with npm's cache full.
  - **Cost:** Claude Code removes an agent's worktree itself once it is older than `cleanupPeriodDays`, unless it holds "changed or untracked files, or unpushed commits" ([worktrees](https://code.claude.com/docs/en/worktrees#clean-up-subagent-and-background-session-worktrees)). A builder sent more work after that has no worktree.
  - **Cost:** with agent teams on, a definition's field alone gives a named agent no worktree. The documentation says it "runs in the main session's working directory" ([subagents](https://code.claude.com/docs/en/sub-agents#subagent-names)). The builder's check of where it starts is for that.
  - **Cost:** an agent in its own worktree is refused some git commands, and no page lists them. The changelog, under 2.1.326, calls them "some git commands in Bash that can rewrite branches shared with your checkout". The trial and the build above met none.
  - **Not tried, of a session's moves:** one made with `ExitWorktree`, and one into or out of the main checkout.
  - **Not tried:** an interactive session as the coordinator, a builder whose context is compacted, and a worktree older than `cleanupPeriodDays`.
  - **Reopen when:** the tool refuses a builder a command in its own worktree, or a builder's command runs outside it.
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
  - **The documentation, read on 2027-01-01:** "A subagent in its own worktree takes the instruction files it starts with from your main conversation, not from its worktree" ([worktrees](https://code.claude.com/docs/en/worktrees#isolate-subagents-with-worktrees)).
  - **Observed on 2027-01-01, twice.** A builder in its own worktree was loaded `AGENTS.md` labelled with another branch's worktree. Its table lacked a row that the builder's own copy had. An earlier builder was loaded two indexes with rows `main` didn't yet have.
- **The builder checks where it starts, and stops when that isn't a worktree of its own.** A builder started without one works in its session's place: the main checkout, or another branch's worktree.
  - **[When you coordinate](#when-you-coordinate) has the two ways that happens:** a coordinator that leaves the option out for an ordinary agent, and agent teams.
- **A builder the tool refuses reports, and changes nothing.** Only the coordinator can say where the session is, and why the agent's place no longer holds.
  - **Option not taken: the builder tries once to enter a worktree itself.** On 2026-12-31 it worked twice and was refused once. "Lazy Worktree Isolation", on agentpatterns.ai, read on 2026-12-31, reports a fault in an agent entering by itself. It cites [anthropics/claude-code#62372](https://github.com/anthropics/claude-code/issues/62372).
  - **Why it changes nothing:** on 2026-12-31 a refusal told an agent to edit the copy in its session's worktree, which was another branch's.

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
- **The reviewer works in a worktree of its own, on the pull request's last commit.** It is started as a builder is, from wherever the coordinator is. It then reads the guides and the code as the branch has them.
  - **Why a checkout at all:** [the guides check](reviewing-work.md#the-guides-that-govern-the-diff) reads whole guides, and the code around a change. On 2027-01-01 this repository's main checkout was 22 commits behind `origin/main`, with no `.claude/agents/`.
  - **Why `gh pr checkout <n> --detach`:** the builder's worktree holds the branch, and git allows a second checkout only of the commit. Tried on 2027-01-01, in an agent's own worktree: it ran, and `HEAD` was the pull request's last commit.
  - **A whole round ran in a reviewer's own worktree, on 2027-01-01.** Its pull request's branch was checked out in the builder's worktree. The reviewer, an ordinary agent given these rules, checked the branch's last commit out detached, read the round there, and ran `git switch -`. The tool refused it nothing.
  - **Why the reviewer goes back before it reports:** Claude Code then removes its worktree. [The trial above](#when-you-coordinate) has both cases. On 2027-01-01 this repository held six agents' worktrees on a detached commit, left by earlier sessions.
  - **Option not taken: the reviewer runs where the coordinator is, and reads the branch with `git show`.** It needs no worktree. Its `Read` and `Grep` tools would then read the coordinator's checkout, which can be behind.
  - **Option not taken: the coordinator enters the builder's worktree to start the reviewer there.** It is the start [the builder's rule replaced](#when-you-coordinate), and two agents then share one worktree.
  - **Cost:** a reviewer that forgets to go back leaves its worktree until Claude Code's own cleanup.
  - **Cost:** the worktree has no dependencies installed, so a reviewer that runs a test installs first.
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
- **It changes a builder's branch in that builder's worktree.** The branch is checked out there, and git allows it no second checkout.
  - **Option not taken: a worktree of the coordinator's own for the change.** The builder's would have to go first, and a builder sent more work afterwards would have none.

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
  - **The builder says when its context was compacted, and judges it from its own context.** A coordinating session can't see one from outside: on 2026-12-31 a session sent a revision to a builder that had been compacted, and learned of it from the builder's report.
    - **Why a summary is the sign:** a compacted context opens with one, in place of the work before it. Claude Code's notice is no sign. On 2027-01-02 a coordinating session whose own context had been compacted resumed two builders. Each was shown a notice that instruction files were read again "after the conversation was compacted". The notice named the coordinating session's worktree. One builder took it as its own and changed nothing. Its replacement read the branch from nothing, for 325,562 tokens. The other saw its earlier work whole, with no summary, and went on ([#541](https://github.com/DetweilerRyan/split/issues/541#issuecomment-8296572587)).
    - **Option not taken: something the coordinating session can see, such as how long the builder has run.** Length is a guess at what the builder knows for certain.
    - **Cost:** the rule rests on the agent's word, given after it has lost context.
  - **Why a new agent when the feedback rejects the design:** what the builder holds is then the design that the feedback replaces.
  - **Cost:** the coordinating session judges whether feedback keeps a design.
  - **Reopen when:** a builder continued for feedback breaks a rule that a guide held.
- **A new agent's brief is the pull request.** It already holds the owner's words and what is settled. A brief that held them too would be a second copy.

## After a merge

- **The coordinating session cleans up,** since it hears of the merge from the owner.
