# Builder: reasons

Why [the builder's definition](builder.md) is as it is. Read this only when changing or questioning it.

## A short file that points at its rules

- **The file names the role, and points at its rules.** The rules are [a section of coordinating work](../../docs/delivery/coordinating-work.md#when-you-are-the-builder). [The reviewer's sidecar](reviewer.meta.md#a-short-file-that-points-at-its-rules) says why a definition restates none of them.
  - **Why a file at all:** Claude Code's list of running agents shows each agent's type. An agent started without a definition shows as `general-purpose`, so a builder couldn't be told from any other agent.
  - **Tried once, on 2027-01-01, with Claude Code 2.1.358.** A headless session, started in a worktree that held this file, was offered the `builder` type and started one. The agent's first command printed its section of the procedure. Asked to change nothing, it changed nothing.
  - **Not tried: the list of running agents,** which only an interactive session shows.
  - **Cost:** the body is the builder's system prompt. Claude Code's documentation, read on 2027-01-01, says a subagent gets it "plus basic environment details like the working directory, not the Claude Code system prompt" ([subagents](https://code.claude.com/docs/en/sub-agents#write-subagent-files)). Nobody compared a build from this file with one by an ordinary agent.
  - **Reopen when:** builders started from this file do worse than ordinary agents given the same brief.
- **The file fixes nothing about how a builder starts.** A builder sometimes builds a new branch, and sometimes takes over one that exists. "Role-Declared Context Mode: Where the Inherit Decision Lives" ([agentpatterns.ai](https://agentpatterns.ai/patterns/multi-agent/role-declared-context-mode/index.md), read on 2026-12-31) says to declare a mode on a role only "where that mode never varies".
- **The `description` follows [Indexes and triggers](../../docs/prose/indexes-and-triggers.md#a-skills-or-a-role-files-description).** It names both cases a builder is for, in the procedure's own words.
- **A session is offered this file only from the checkout it started in.** [Coordinating work's sidecar](../../docs/delivery/coordinating-work.meta.md#when-you-coordinate) has the trial, and the rule that covers a session without it.

## Tools and model

- **No `tools` field, so the builder has every tool a subagent is given.** It edits, runs the checks, pushes and opens a pull request. In the trial above it listed `Agent`, `Bash`, `Edit`, `Read` and `Write` among them.
  - **Option not taken: a list without `Agent`.** It would keep a builder from starting its own reviewer, which [coordinating work](../../docs/delivery/coordinating-work.meta.md#reviewing) leaves to the coordinator. A builder also starts agents its guides ask for, such as the one that compares a rewrite with its original.
  - **Reopen when:** a builder starts its own reviewer.
- **No `model` field, so the builder runs on the model of the session that starts it.** The documentation says so of a definition without one.
- **No `isolation` field.** With `isolation: worktree`, Claude Code gives the agent a new worktree on a new branch, so it couldn't take over a branch that exists. [Coordinating work's sidecar](../../docs/delivery/coordinating-work.meta.md#when-you-coordinate) has the trial.
