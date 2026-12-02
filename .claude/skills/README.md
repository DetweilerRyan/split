# Project skills

Claude Code loads each folder here as a skill, run by typing `/<folder name>`.

## Skills from `mattpocock/skills`

These folders are copied from [mattpocock/skills](https://github.com/mattpocock/skills) at commit `fe3b143`, under the MIT license in [LICENSE](LICENSE):

| Skill                      | Run it to                                                                   |
| :------------------------- | :-------------------------------------------------------------------------- |
| `grill-me`                 | Be interviewed about a plan or idea until every decision in it is settled   |
| `grill-with-docs`          | Have the same interview, checked against the code, recording terms and ADRs |
| `prototype`                | Build a throwaway prototype for a question that talking can't settle        |
| `to-spec`                  | Turn the conversation into a spec on the issue tracker                      |
| `setup-matt-pocock-skills` | Configure the repository once for `to-spec`, before its first use           |
| `grilling`                 | (Run by `grill-me` and `grill-with-docs`) the interview itself              |
| `domain-modeling`          | (Run by `grill-with-docs`) keeping `GLOSSARY.md` and `docs/adr/` up to date |

The copies differ from upstream only in formatting, applied by `npm run format`, and in leaving out each skill's `agents/openai.yaml`, which only Codex reads.

To update them, copy the same folders from a newer upstream commit, leave out `agents/`, run `npm run format`, and change the commit above.
