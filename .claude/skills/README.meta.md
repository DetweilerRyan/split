# Project skills: reasons

The reasons behind [README.md](README.md).

## Only `grill-me` and `grilling` from upstream

- **Decision:** the owner chose to add only these two and to consider the rest later, in [#233](https://github.com/DetweilerRyan/split/pull/233#issuecomment-7360312427) on 2026-12-02.
- **Reason:** they write no files and assume nothing about the repository. On 2026-12-02, the other skills that were proposed clashed with its conventions: `domain-modeling`'s ADRs overlapped with `.meta.md` sidecars, `to-spec` needed a `ready-for-agent` label that didn't exist, and UI prototypes failed the CRAP and lint checks. [The assessment](https://github.com/DetweilerRyan/split/pull/233#issuecomment-7360312069) has the details.
- **What would reopen it:** the decisions listed in [#234](https://github.com/DetweilerRyan/split/issues/234).

## `.claude/skills/`, not `skills/`

Claude Code finds skills it can run as slash commands only under `.claude/skills/`. On 2026-12-02, `skills/` held skills that `AGENTS.md` linked for any agent to follow.

## Formatted, not excluded from oxfmt

On 2026-12-02, formatting changed only emphasis markers (`*x*` to `_x_`). Excluding the folder would have meant a tool config change for no difference in meaning. The cost is a little noise when comparing with upstream.

## No `agents/openai.yaml`

Only Codex reads these files. On 2026-12-02, each `SKILL.md` header carried the same settings for Claude Code.

## Storybook's skills as edited copies

- **Decision:** the owner approved Storybook's agent skills as reviewed copies on [#305](https://github.com/DetweilerRyan/split/issues/305#issuecomment-7561498517), with no automigration and no `AGENTS.md` block.
- **Copied from the package, not the skills repository:** [stories.meta.md](../../docs/engineering/stories.meta.md#the-agent-skills) says why, and what the edits change.

## `design-ui` as a pointer

- **Decision:** the owner asked for a `design-ui` skill on [#336](https://github.com/DetweilerRyan/split/issues/336) on 2026-12-10, triggered by design, mock-up, redesign and iterate-on-a-screen requests. It points to [Designing a UI](../../docs/discovery/designing-ui.md) and holds no rules of its own.
- **Reason:** a skill's description is what makes an agent load it, so it routes design requests that the `AGENTS.md` table's trigger might miss. The rules stay in one place, as [single source of truth](../../docs/prose/single-source-of-truth.md) asks.
- **`write-stories` starts from the same union,** as #336 asked, since an edit on 2026-12-10, so the designed states and the stories come from one list. It's an edit to Storybook's text, like the others the README lists.
