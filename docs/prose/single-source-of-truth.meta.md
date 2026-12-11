# Single source of truth: reasons

The reasons for [Single source of truth](single-source-of-truth.md)'s rules. The rules written before this sidecar give their reasons in their own text; new reasons go here.

## Referencing code

- **Asked for by the owner** on 2026-11-27 ([recorded](https://github.com/DetweilerRyan/split/pull/171#issuecomment-7210157296)): "for the most part we need to stop referening the code in our documentation. every rule does not need to list out every place that the rule is applied in the codebase. doing so results in an ever growing driftable serffice in the documenation and creates more and more churn in the documentation. overtime, the documentation should change less and less frequently. that being said there are places in the documentation where it's relevant to reference code but do not catalog every ts file that is utilizing a rule or section from the documentation."
- **Why here:** a catalogue of code is a second copy of facts the code already holds, which is what single source of truth exists to stop. It drifts each time the code changes, as an earlier pull request showed. A container's rename and a change to its slots each meant editing the testing documents and the code design principles.
- **What counts as the point,** and so stays:
  - **the file the reader opens or changes,** since a rule about a config file can't be followed without its name;
  - **a fact the code owns,** which rule 4 already sends to the code.
- **No example from the codebase,** as the owner asked on [#243](https://github.com/DetweilerRyan/split/pull/243#issuecomment-7500259470), 2026-12-08: "stop putting examples from the code base into the docs". Until then, a rule could name code as its one example, and an example written in the document was only preferred.
  - **Why:** on that pull request itself, `naming.md`'s examples named code the same pull request renamed twice. Each rename meant editing the rule as well as the code.
  - **Why made-up names:** a snippet about something the app doesn't have is under the document's control. No rename, move or deletion makes it stale, and no reader takes it for a list of where the rule applies.
- **Concepts aren't code.** A list such as the services a test must never call names no file, and it sets a rule's scope, so it stays.
- **Tool documentation is exempt.** A script's README is about that script's code.
- **No description of the code's current state, and gaps in issues,** as the owner decided on 2026-12-10, in the session behind [#353](https://github.com/DetweilerRyan/split/pull/353): "making these claims about whats in the code too often results in a very large driftable surface area in teh docs. i don't want the docs to have to be updated every time we make routine changes to the code." **(house choice)**
  - **Why issues:** an issue closes when the gap does, so the document needs no edit when the code catches up.
  - **Sidecars changed too.** They had been exempt, since their history recorded the code of its time. Paths and class names in them drift the same way, so a code check now keeps only its date and what was found.
  - **Merged with "referencing code",** since both stop a document copying what the code holds. The module a procedure uses, such as a script to run, still counts as the point.
- **Few issue links,** as the owner asked on 2026-12-10, in the same session: "i'd also avoid linking to issues too often from the docs in the repo". Issues close, and a number says nothing on its own. A link stays where it's a decision's source, so a reader can find the discussion.
- **What the first sweep kept as generic rules:** facts a removed example had carried. Examples are the `readOnly` hazard of a served JSON Schema, and the "within one module" condition on keeping a `switch`. An independent comparison found each of these when it was first cut.
- **Reopen when:** a rule can't be followed without naming more code, or a catalogue comes back because readers needed it.

## Quick-start steps in the README

- **Asked for by the owner in review on a pull request,** on 2026-12-02. The session asked whether to keep the dev container's steps in two places, and [the owner's review](https://github.com/DetweilerRyan/split/pull/222#discussion_r4771316736) answered: "go ahead and create a new readme in the .devcontainer/README.md that contains more details on the dev container setup and a more detailed steps (meant to provide more understanding to the reader) than the ones shown here (which are meant to be a quick and dirty - just get me in there set of instructions)."
- **Widened the same day** to any document the README's steps come from. The owner [asked for first-time `sbx` setup](https://github.com/DetweilerRyan/split/pull/222#issuecomment-7350378440), whose GitHub token step repeats [Sandbox secrets](../sandbox/secrets.md).
- **Why it's allowed:** a reader starting out needs the steps where they land first, without the reasons. The full document stays the owner of what each step does and why.
- **Option not taken:** a link alone from the README. It kept one copy, but left the reader no steps to follow there.
- **Reopen when:** the two copies drift apart, or the README's steps grow past what gets a reader running.
