# Coordinating work: reasons

Why [coordinating work](coordinating-work.md) says what it does. Read this only when changing or questioning a rule there. Following the procedure needs nothing from this file.

## A document of its own

- **The roles have one procedure, and each stage's procedure links to it.** They span every stage, from building a branch to cleaning up after its merge.
  - **Option not taken: a section of [starting work](starting-work.md).** Its trigger is starting a new branch, so an agent handed a branch that exists never meets the roles.
  - **Cost:** one more procedure to read, and a line in each of five procedures that links here.
  - **[The index's sidecar](README.meta.md) explains its name.**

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

- **The coordinating session enters no worktree while an agent it started works, and the agent works in its branch's own worktree, however it reaches it.**
  - **Observed on 2026-12-31, twice in one session:** the tool refused a subagent's shell commands after the session that started it entered another worktree. Each subagent recovered by entering a worktree itself.
  - **Observed the same day:** the tool told a subagent at work that its working directory was now the worktree its session had entered.
  - **Inferred: a subagent shares its session's folder, so moving the session moves the agent.** Claude Code's documentation, read on 2026-12-31, says "A subagent starts in the main conversation's current working directory" ([subagents](https://code.claude.com/docs/en/sub-agents)). It says of a session isolated in a worktree: "The same enforcement covers every subagent Claude spawns from the isolated session" ([worktrees](https://code.claude.com/docs/en/worktrees#how-claude-code-enforces-isolation)). Neither page says what a running subagent meets when its session enters another worktree.
  - **Why the agent's rule names no way in:** an agent entering by itself is shown only as a recovery. "Lazy Worktree Isolation", on agentpatterns.ai, read on 2026-12-31, reports a fault in it. The tool's schema is deferred, and an agent nobody told to fetch it can stall. The page cites [anthropics/claude-code#62372](https://github.com/anthropics/claude-code/issues/62372).
  - **Option not tried: worktree isolation given when the agent is started,** which the same page names as the other way. The documentation's subagents page says it makes "a temporary" worktree that "branches from your default branch". [Starting work](starting-work.md) gives each branch a worktree that stays.
    - **It may also move a rebase to the coordinating session.** "Worktree-Isolated Subagents and the Shared-Branch Guard", on agentpatterns.ai, read on 2026-12-31, says such a subagent may be refused git commands that rewrite a branch.
  - **Cost:** while an agent works, the coordinating session can't enter another branch's worktree.
  - **Reopen when:** a session enters a worktree under an agent and the tool refuses nothing, or the documentation says a subagent keeps its own folder.

## When you are the fresh agent

- **The fresh agent opens its branch's draft pull request, and the coordinating session marks it ready.** The agent that wrote the code knows what its description must say. The session that talks with the owner knows when each question is answered.
  - **Option not taken: the coordinating session pushes and opens every pull request.** One session then holds every record, but it describes code it didn't write, from an agent's report.

## When the coordinating session may make a change

- **The coordinating session may make a small and straightforward change itself, or any change the owner approves.** A fresh agent costs a brief, a report and a reading of that report. For a change of a few lines, that costs more than the change.
  - **Why it reads the matching guides again first:** the rule exists because a long session outlives what it read. The exception keeps the reading and drops only the hand-over.
  - **Option not taken: a limit in lines.** A change can be short and still hold a design choice, and a long one can be a plain move.
  - **Cost:** "small" is a judgment, made by the session the rule doesn't trust to remember. The rule sends a doubtful case to a fresh agent or to the owner.
  - **Reopen when:** a change made under the exception breaks a rule that a guide held.

## Reviewing

- **The agent that built a branch reviews it and starts its round,** since it fixes the findings.
- **The coordinating session checks the agent's report against the branch, and the work against what the owner asked.** It otherwise marks ready a pull request it knows only from a report. It also heard the owner's request first-hand, and the agent read it in a brief.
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
