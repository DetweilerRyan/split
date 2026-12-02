# Project skills: reasons

The reasons behind [README.md](README.md).

## Only `grill-me` and `grilling` from upstream

- **Decision:** the owner chose to add only these two and to consider the rest later, in [#233](https://github.com/DetweilerRyan/split/pull/233#issuecomment-7360312427) on 2026-12-02.
- **Reason:** they write no files and assume nothing about the repository. The other skills that were proposed clash with its conventions: `domain-modeling`'s ADRs overlap with `.meta.md` sidecars, `to-spec` needs a `ready-for-agent` label that doesn't exist, and UI prototypes fail the CRAP and lint checks. [The assessment](https://github.com/DetweilerRyan/split/pull/233#issuecomment-7360312069) has the details.
- **What would reopen it:** the decisions listed in [#234](https://github.com/DetweilerRyan/split/issues/234).

## `.claude/skills/`, not `skills/`

Claude Code finds skills it can run as slash commands only under `.claude/skills/`. `skills/` holds skills that `AGENTS.md` links for any agent to follow.

## Formatted, not excluded from oxfmt

Formatting changed only emphasis markers (`*x*` to `_x_`). Excluding the folder would have meant a tool config change for no difference in meaning. The cost is a little noise when comparing with upstream.

## No `agents/openai.yaml`

Only Codex reads these files. Each `SKILL.md` header carries the same settings for Claude Code.
