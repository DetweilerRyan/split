# Reviewer: reasons

Why [the reviewer's definition](reviewer.md) is as it is. Read this only when changing or questioning it.

## A short file that points at its rules

- **The file names the role, limits its tools, and points at its rules.** The rules are [a section of coordinating work](../../docs/delivery/coordinating-work.md#when-you-are-the-reviewer), and [reviewing work](../../docs/delivery/reviewing-work.md) says how to review. A file that restated either would be a second copy.
  - **Why a file at all:** it fixes the reviewer's tools and its fresh start before any run. "Static Roster vs Runtime Subagent Definition" ([agentpatterns.ai](https://agentpatterns.ai/patterns/multi-agent/static-roster-vs-runtime-subagent-definition/index.md), read on 2026-12-31) calls such files "the safer default". It gives reasons and no measurement.
  - **Option not taken: the whole brief in the file.** An agent started outside Claude Code would be given a file under `.claude/` as its brief. It is also a preference, for the three roles' rules in one procedure.
  - **Cost:** the reviewer has no rules until it reads them. In [the trial below](#tools-and-model), its first command printed both procedures.
- **The body is the reviewer's whole system prompt.** Claude Code's documentation, read on 2026-12-31, says "The body becomes the system prompt". A subagent gets it "plus basic environment details like the working directory, not the Claude Code system prompt" ([subagents](https://code.claude.com/docs/en/sub-agents#write-subagent-files)).
  - **The project's instructions still reach it.** The same page lists the `CLAUDE.md` files the main conversation loads among what a subagent starts with.
- **The `description` says what the role is, in the procedure's own words.** Claude Code requires the field, and reads it to decide when to start the agent. It is the one copy the file keeps.
- **This sidecar sits beside the file.** The same page says Claude Code "treats the file as documentation kept beside your agents" when its frontmatter has no `name`.

## Tools and model

- **Read, Grep, Glob and Bash.** With no Edit or Write tool, the reviewer can't change a file through them. Bash reads the diff and posts the findings.
  - **Cost:** "change no file" is still only asked of what it runs in Bash. The documentation says of this very list: "The subagent can still change files through Bash".
  - **No `Agent` tool, so it starts no agent of its own.** The documentation's way to keep a subagent from spawning is to "omit `Agent` from its `tools` list".
- **No `model` field, so the reviewer runs on the model of the session that starts it.** The documentation says so of a definition without one. The round is a pull request's one independent read for correctness.
  - **Tried once, on 2026-12-31, with Claude Code 2.1.358, on commit `bbd5102c`.** That commit checks an id's length and an interval's range by hand, and adds two error messages that name no value. A new session started the `reviewer` agent, which ran on Opus 5.6. It was given the commit as a pull request, the issue, and nothing else about the change.
    - **Found, three of those four faults:** the id checked only for its length, against the types guide's "Parse the value with its codec where it enters". Both messages, against "naming each value in quotes". It quoted that from code design principles, since that commit's error guide covered only `app/` and `src/`.
    - **Missed, the fourth:** the interval's range as a breach of the types guide. It reported the three limits as unexplained, and the interval as untested.
    - **Cost:** 139 seconds. 178,000 tokens of input and 15,000 of output, and 890,000 more read from cache, over 27 requests. It chose 12 guides, of 19,100 words.
    - **The file then held one more sentence,** on what the starting message names.
  - **Not tried: the tools list in a real round.** On 2026-12-31 both rounds of [#542](https://github.com/DetweilerRyan/split/pull/542) ran as ordinary agents, since their session offered no `reviewer` type.
  - **Option not taken: `sonnet`,** which the guide reviewer on [#543](https://github.com/DetweilerRyan/split/pull/543) names. Its sidecar there measured a check of the guides alone, on 2026-12-31. How firmly it reported a breach varied from run to run. Nobody has tried it on a whole review.
  - **Reopen when:** a round's cost matters more than it does now, or a cheaper model is shown to find the same.

## A worktree of its own

- **`isolation: worktree`, so Claude Code makes every reviewer a worktree of its own.** [Coordinating work's sidecar](../../docs/delivery/coordinating-work.meta.md#when-you-are-the-reviewer) says why a reviewer has one, and what it costs.
  - **[The builder's sidecar](builder.meta.md#a-worktree-of-its-own) has the trial of the field,** which started a `reviewer` too.
  - **The reviewer needs no tool for it.** Its worktree is made before its first command, and `gh pr checkout` and `git switch` run in Bash.
