# Project skills

Claude Code loads each folder here as a skill, run by typing `/<folder name>`.

Before writing or changing a skill's `description`, follow [A skill's or a role file's description](../../docs/prose/indexes-and-triggers.md#a-skills-or-a-role-files-description).

## Skills from `mattpocock/skills`

These folders are copied from [mattpocock/skills](https://github.com/mattpocock/skills) at commit `fe3b143`, under the MIT license in [LICENSE](LICENSE):

| Skill      | Run it to                                                                       |
| :--------- | :------------------------------------------------------------------------------ |
| `grill-me` | Be interviewed about a plan or idea until every decision in it is settled       |
| `grilling` | (Run by `grill-me`) the interview itself, which an agent may also start unasked |

The copies differ from upstream only in formatting, applied by `npm run format`, and in leaving out each skill's `agents/openai.yaml`, which only Codex reads.

To update them, copy the same folders from a newer upstream commit, leave out `agents/`, run `npm run format`, and change the commit above. Before adding another skill from upstream, read the sidecar [below](#changing-this-document).

## Skills from Storybook

These folders are edited from the skill text that the `storybook` package prints with `npx storybook skills <id>`, at version 11.0.3. The package is MIT licensed; [LICENSE.storybook](LICENSE.storybook) is the license text from the [`storybookjs/storybook`](https://github.com/storybookjs/storybook/blob/v11.0.3/LICENSE) repository at `v11.0.3`, since the package ships none.

| Skill           | Run it to                                                        |
| :-------------- | :--------------------------------------------------------------- |
| `write-stories` | Write a component's stories, one per state a person can see      |
| `test-stories`  | Run the stories as tests, with their accessibility checks        |
| `ui-review`     | Show the owner components and their states in a Storybook review |

The edits keep only what's specific to Storybook, and link to [Stories](../../docs/engineering/stories.md) and the [user-experience documents](../../docs/user-experience/README.md) for this repository's rules. They drop `write-stories`' module mocks with `sb.mock`, which conflict with those rules, and name this repository's commands and paths.

To update them, compare each with `npx storybook skills <id>` from the newer `storybook` version. Carry over what changed, keep the edits, run `npm run format`, and change the version above.

## This repository's own skills

| Skill       | Run it to                                                                                     |
| :---------- | :-------------------------------------------------------------------------------------------- |
| `design-ui` | Design or redesign a screen, following [Designing a UI](../../docs/discovery/designing-ui.md) |

A skill of this repository's own only points to the document that owns its rules.

## Changing this document

The reasons for these choices are in [README.meta.md](README.meta.md). Read it only when changing or questioning them.
