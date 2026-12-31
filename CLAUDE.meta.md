# `CLAUDE.md`: reasons

Why [`CLAUDE.md`](CLAUDE.md) imports what it does. Read this only when changing or questioning it.

## The two indexes

- **`CLAUDE.md` imports the engineering and delivery indexes, beside `AGENTS.md`.** A session reads an index early and loses its rows at the next compaction. Claude Code reads `CLAUDE.md` and its imports again after each one: "Project-root CLAUDE.md survives compaction" ([memory documentation](https://code.claude.com/docs/en/memory), read on 2026-12-31).
  - **The case,** from the retrospectives behind [#541](https://github.com/DetweilerRyan/split/issues/541), on 2026-12-31: a session opened the engineering index five times in its first two days. It read the matching guides then. It didn't open the index again for a week, across compactions, while it began five pull requests. Its summaries kept the rules lint enforces and none of the guides' others.
  - **Checked on 2026-12-31, with Claude Code 2.1.358:** a new session was asked for a row's words, with no tool. It answered "NOT IN CONTEXT" before the imports, and quoted the row after.
  - **A subagent has the rows too.** Checked the same day, with the same version: a new session started one subagent and asked it the same. The subagent quoted the row, and its record shows no tool call.
    - **Observed the same day:** a subagent of a session started before the imports were written was given the file without them.
  - **Option not taken: a hook that prints the index again after a compaction.** The import does the same with no script.
  - **Option not taken: rules scoped to a folder's paths, or a `CLAUDE.md` in each folder.** Claude Code loads them when a tool reads a file there, not when a shell command edits one. They'd also be a list of folders kept by hand.
  - **Cost:** 4,949 more tokens in every Claude Code session's context, measured on 2026-12-31 as the input of a one-line prompt with and without the imports. The two indexes were 1,812 words then. Each new procedure's row adds to it. An index that only a session needing it loads has no such cost.
  - **Cost:** it's a standing cue, not a control. A session can still pass over a row that's in its context.
  - **Reopen when:** an index nears 40,000 characters, where Claude Code warns of a large instruction file. The engineering index was 16,509 on 2026-12-31.
  - **Reopen when:** sessions with the rows in context still write code before opening the guides that match.
