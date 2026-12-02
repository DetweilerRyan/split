# Project skills

Claude Code loads each folder here as a skill, run by typing `/<folder name>`.

## Skills from `mattpocock/skills`

These folders are copied from [mattpocock/skills](https://github.com/mattpocock/skills) at commit `fe3b143`, under the MIT license in [LICENSE](LICENSE):

| Skill      | Run it to                                                                       |
| :--------- | :------------------------------------------------------------------------------ |
| `grill-me` | Be interviewed about a plan or idea until every decision in it is settled       |
| `grilling` | (Run by `grill-me`) the interview itself, which an agent may also start unasked |

The copies differ from upstream only in formatting, applied by `npm run format`, and in leaving out each skill's `agents/openai.yaml`, which only Codex reads.

To update them, copy the same folders from a newer upstream commit, leave out `agents/`, run `npm run format`, and change the commit above. Before adding another skill from upstream, read issue [#234](https://github.com/DetweilerRyan/split/issues/234).

## Changing this document

The reasons for these choices are in [README.meta.md](README.meta.md). Read it only when changing or questioning them.
