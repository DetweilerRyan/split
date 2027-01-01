# Single source of truth: reasons

The reasons for [Single source of truth](single-source-of-truth.md)'s rules. The rules written before this sidecar give their reasons in their own text; new reasons go here.

## Referencing code

- **Asked for by the owner on #171,** on 2026-11-27 ([recorded](https://github.com/DetweilerRyan/split/pull/171#issuecomment-7210157296)): "for the most part we need to stop referening the code in our documentation. every rule does not need to list out every place that the rule is applied in the codebase. doing so results in an ever growing driftable serffice in the documenation and creates more and more churn in the documentation. overtime, the documentation should change less and less frequently. that being said there are places in the documentation where it's relevant to reference code but do not catalog every ts file that is utilizing a rule or section from the documentation."
- **Why here:** a catalogue of code is a second copy of facts the code already holds, which is what single source of truth exists to stop. It drifts each time the code changes, as #169 showed. A container's rename and a change to its slots each meant editing the testing documents and the code design principles.
- **What counts as the point,** and so stays:
  - **the file the reader opens or changes,** since a rule about a config file can't be followed without its name;
  - **a fact the code owns,** which rule 4 already sends to the code.
- **No example from the codebase,** as the owner asked on [#243](https://github.com/DetweilerRyan/split/pull/243#issuecomment-7500259470), 2026-12-08: "stop putting examples from the code base into the docs". Until then, a rule could name code as its one example, and an example written in the document was only preferred.
  - **Why:** on #243 itself, `naming.md`'s examples named code the same pull request renamed twice. Each rename meant editing the rule as well as the code.
  - **Why made-up names:** a snippet about something the app doesn't have is under the document's control. No rename, move or deletion makes it stale, and no reader takes it for a list of where the rule applies.
- **Concepts aren't code.** A list such as the services a test must never call names no file, and it sets a rule's scope, so it stays.
- **Tool documentation is exempt.** A script's README is about that script's code.
- **No description of the code's current state, and gaps in issues,** as the owner decided on 2026-12-10, in the session behind [#353](https://github.com/DetweilerRyan/split/pull/353): "making these claims about whats in the code too often results in a very large driftable surface area in teh docs. i don't want the docs to have to be updated every time we make routine changes to the code." **(house choice)**
  - **Why issues:** an issue closes when the gap does, so the document needs no edit when the code catches up.
  - **Merged with "referencing code",** since both stop a document copying what the code holds. The module a procedure uses, such as a script to run, still counts as the point.
- **Few issue links in rules documents and skills.** Issues close, and a number says nothing on its own.
- **What a sidecar may say of the code, and what it may link,** has its reasons in [Meta sidecars' sidecar](meta-sidecars.meta.md#evidence).
- **What the sweep on #171 kept as generic rules:** facts a removed example had carried. Examples are the `readOnly` hazard of a served JSON Schema, and the "within one module" condition on keeping a `switch`. An independent comparison found each of these when it was first cut.
- **Reopen when:** a rule can't be followed without naming more code, or a catalogue comes back because readers needed it.

## A pointer's "Read when"

The evidence is a study of 2026-12-31, in three comments on #541: [part 1](https://github.com/DetweilerRyan/split/issues/541#issuecomment-8263618246), [part 2](https://github.com/DetweilerRyan/split/issues/541#issuecomment-8263618536) and [a replay](https://github.com/DetweilerRyan/split/issues/541#issuecomment-8263618876). Its counts are one agent's judgment.

- **A clause names what a change contains, so one wording serves a writer and a reviewer.** The study read 50 guides rule by rule. Of 991 rule topics, 269 sat behind a row that didn't fire where the rule applied.
  - **Why a path or a construct first:** rows keyed to a path missed least, such as 2 of 21 for GitHub workflows. Rows keyed to their guide's subject missed most, such as 24 of 42 for types and schemas.
  - **Option not taken: a second column, for what a diff shows.** It states one trigger twice, and someone keeps the two in step by hand.
  - **Option not taken: each guide carries its trigger, and a script writes the index.** It needs a script, its tests and a change to every guide. It also moves the "when" out of the pointer, against rule 2.
  - **Option not taken: a table that maps paths to guides.** The misses that cost most weren't about paths, and the table is a list kept by hand.
  - **Cost:** rows are longer. On 2027-01-01 the rows of `AGENTS.md`'s table and the four indexes went from 1,904 words to 2,819.
  - **Reopen when:** a replay shows the rows choosing no better than a guide's headings do.
- **The rule lives here, not in the engineering index's steps for adding a procedure.** Whoever adds a rule to a guide reads this document, by its row in `AGENTS.md`. They never open the steps for adding a procedure.
  - **Option not taken: a prose guide of its own.** It would need a row in `AGENTS.md`, which every session loads.
- **A guide every change needs has no row.** A row every change matches chooses nothing, and it can't be wrong, so nobody fixes it.
  - **Option not taken: keeping such a row, worded as "every change".** Every guide then stays in the table, but a reviewer who answers each row answers one that can only be yes.
  - **Option not taken: a row for each part of such a guide, with the construct that engages it.** It would say which part applies, but it is a second list of the guide's parts, kept by hand.
  - **Cost:** a reader who skips an index's opening lines misses the guide.
- **A clause for a tool's report quotes the tool's label,** since a reader matches a failure to a row by the words on screen. On 2026-12-31 the dependency direction row named three labels in words of its own. The label that heads 12 of its guide's 21 failure entries matched none of them.
- **Whoever adds a rule reads the row again,** since nothing else connects a guide's rules to its row. The study found a pull request, #534, that added rules to three guides and changed no row.
  - **Cost:** it asks, and nothing checks it but a review.

## Quick-start steps in the README

- **Asked for by the owner on #222,** on 2026-12-02. The session asked whether to keep the dev container's steps in two places, and [the owner's review](https://github.com/DetweilerRyan/split/pull/222#discussion_r4771316736) answered: "go ahead and create a new readme in the .devcontainer/README.md that contains more details on the dev container setup and a more detailed steps (meant to provide more understanding to the reader) than the ones shown here (which are meant to be a quick and dirty - just get me in there set of instructions)."
- **Widened the same day** to any document the README's steps come from. The owner [asked for first-time `sbx` setup](https://github.com/DetweilerRyan/split/pull/222#issuecomment-7350378440), whose GitHub token step repeats [Sandbox secrets](../sandbox/secrets.md).
- **Why it's allowed:** a reader starting out needs the steps where they land first, without the reasons. The full document stays the owner of what each step does and why.
- **Option not taken:** a link alone from the README. It kept one copy, but left the reader no steps to follow there.
- **Reopen when:** the two copies drift apart, or the README's steps grow past what gets a reader running.

## A principle's gist beside its link

- **The owner's decision,** given in a Claude Code session on 2026-12-13 and [recorded on #386](https://github.com/DetweilerRyan/split/pull/386#issuecomment-7666598182): "Allow a gist, with a rule". A principle may state the gist of a rule that a topic doc owns, beside its link, and whoever changes that rule updates the gist.
- **Why:** [#347](https://github.com/DetweilerRyan/split/issues/347) asked for the code design principles to read on their own, while keeping their links to the documents that hold their detailed rules. A bare link left some principles unreadable without following it.
- **The cost:** a gist is a second copy, so it can drift. The rule that a change updates the gist is what keeps them in step. [#386](https://github.com/DetweilerRyan/split/pull/386)'s first review found two gists that already read differently from their rules.
- **Option not taken:** a link alone. It kept one copy, but the principle didn't read on its own.
- **Reopen when:** a gist is found out of step with its rule after a change to that rule.

## A module's usage document

- **Asked for by the owner** in a Claude Code session on 2026-12-13, recorded on [#391](https://github.com/DetweilerRyan/split/issues/391): "would it be more clear if we named these usage sidecars as <module>.readme.md?" The owner then chose to make the change in its own pull request, after [#389](https://github.com/DetweilerRyan/split/pull/389) merged. **(house choice)**
- **Why `.readme.md`:**
  - the name says what the file is at a glance;
  - it matches the repository's dotted role suffixes, such as `.test.ts`, `.stories.tsx` and `.meta.md`;
  - a check can find every usage document by its name.
- **What it replaced:** on 2026-12-13, eleven modules' usage documents were named `<module>.md`, an unwritten form, and no rule named them. Seven were the lint plugins' under `scripts/lint/`; the others were `scripts/stop-hook.md`, `src/polyfills/temporal.md`, and #389's `useRetained.md` and `useBuiltFor.md`. [#392](https://github.com/DetweilerRyan/split/pull/392) renamed them all.
- **A folder's overview stays `README.md`,** as #391 set. It describes a folder rather than one module, and GitHub shows it on the folder's page.
- **A module with a usage document links only that from its header,** and the usage document links the sidecar: the session's call on [#392](https://github.com/DetweilerRyan/split/pull/392), after its review asked which file the header should link. **(house choice)**
  - **Why:** it matches the chain the owner saw on `useRetained` in #389, from the module to its usage document to its sidecar. One link from the header keeps a reader on the instructions first.
  - **What changed:** on 2026-12-13, three modules' headers linked both files. #392 made them link only their usage document.
- **Option not taken:** keeping `<module>.md`, the unwritten form until then. It didn't say what the file is.
- **Left out:** a lint check that every usage document links its sidecar, which #391 kept out of its scope.
- **Reopen when:** a usage document is wanted for something that isn't one module, such as a group of modules without a folder of their own.
