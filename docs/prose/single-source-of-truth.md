# Single source of truth

Every fact in this repository is written in one place, its **owner**, and everything else links to it. A fact written in two places drifts: a later edit updates one copy and misses the other, and the copies end up contradicting each other.

## Rules

1. **One owner per fact.** Before writing a fact (a command, a path, a setting, a rule), search for it with `git grep -n "<phrase>"`. If it already exists, link to it instead of restating it.
2. **Pointers say where and when, not what.** A pointer names the owner and when to read it. Don't summarize the owner; a summary is a copy.
3. **Put the owner nearest what it describes,** using the table below.
4. **Prefer owners that code reads.** When code depends on a fact, the code or its schema is the owner, and documents link to it. The receipt seed's extraction rules, for example, are the field descriptions in `src/domain/receipt/receiptSeed.ts`.
5. **Moving a fact is one change.** Delete the old copy in the same commit, and check that the fact still exists at its owner.
6. **A document holds instructions; its sidecar holds the reasons.** See [Reasons live in a `.meta.md` sidecar](#reasons-live-in-a-metamd-sidecar).
7. **A document states rules and decisions, not the code's current state.** See [Referencing code](#referencing-code).
8. **A module's usage document is `<module>.readme.md`,** beside the module. See [A module's usage document is `<module>.readme.md`](#a-modules-usage-document-is-modulereadmemd).

| Kind of fact                                                                                                          | Owner                                                                                                      |
| :-------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------- |
| What the app is, how a person gets it running with agents, how to deploy it, the MCP server, currencies               | [`README.md`](../../README.md)                                                                             |
| Boundaries for every agent session, and the definition of done                                                        | [`AGENTS.md`](../../AGENTS.md)                                                                             |
| How the project decides what to build: jobs, states and designs                                                       | [`docs/discovery/`](../discovery/README.md)                                                                |
| How a decision becomes merged code: branches, reviews and pull requests                                               | [`docs/delivery/`](../delivery/README.md)                                                                  |
| What a person sees, hears and taps: design principles, layout, accessibility, on-screen words, states, money and sync | [`docs/user-experience/`](../user-experience/README.md)                                                    |
| How code is written and tested                                                                                        | [`docs/engineering/`](../engineering/README.md)                                                            |
| How each kind of test is written, and how the tests are checked                                                       | [`docs/engineering/testing/`](../engineering/testing/README.md)                                            |
| Receipt seed fields and their extraction rules                                                                        | `src/domain/receipt/receiptSeed.ts`                                                                        |
| How an agent extracts a receipt and makes a room link                                                                 | [`skills/receipt-generation/SKILL.md`](../../skills/receipt-generation/SKILL.md)                           |
| Where the project's Claude Code skills from `mattpocock/skills` and Storybook came from, and how to update them       | [`.claude/skills/README.md`](../../.claude/skills/README.md)                                               |
| The Docker Sandbox kit                                                                                                | [`.sbx-kits/splitsmart/README.md`](../../.sbx-kits/splitsmart/README.md)                                   |
| The dev container                                                                                                     | [`.devcontainer/README.md`](../../.devcontainer/README.md)                                                 |
| Sandbox credentials                                                                                                   | [`docs/sandbox/secrets.md`](../sandbox/secrets.md)                                                         |
| A function's CRAP score, and why it may stay over the limits                                                          | Its `@crap-allow` comment, or a `.meta.md` sidecar                                                         |
| Tool settings                                                                                                         | The config file itself, with a comment saying why where the format allows one                              |
| Why a config or a script is as it is, when that's longer than a comment                                               | Its `.meta.md` sidecar, such as `.gplintrc.meta.md`                                                        |
| What problem a module solves, how to use it, and the rules for its callers                                            | Its `<module>.readme.md`, as [A module's usage document](#a-modules-usage-document-is-modulereadmemd) says |
| Writing conventions like this one                                                                                     | `docs/prose/`                                                                                              |
| Why a document's rules are as they are: reasons, sources, cases, options not taken                                    | That document's `<name>.meta.md` sidecar                                                                   |

## Referencing code

Code changes far more often than the rules it follows. A document that names the code applying each rule has to change whenever that code does. Over time, a document should change less often, not more.

A **rules document** is any document that isn't a sidecar: the documents under `docs/`, `AGENTS.md`, `README.md`, a tool's README and a skill file. The bullets below say where `README.md` and a tool's README differ.

- **Write a rule in terms of what to do,** not of whether the app follows it yet. Don't describe what the code does today, or where it breaks a rule.
- **Name no file, line, component, function or class that follows or breaks a rule** in a rules document or a skill.
- **Put a gap between a rule and the code in an issue,** not in the document.
- **Name code only where the name is the point:**
  - the file or module the reader opens or changes, such as a rule's config file, a procedure's module, or its script;
  - a fact the code owns, as [rule 4](#rules) says.
- **Make up an example's names, and never take an example from the codebase,** except a fact the code owns, as [rule 4](#rules) says. Write it about something the app doesn't have, so no code change makes it stale.
- **A tool's own documentation describes the tool's code.** A script's README names its files and options, since they're what it documents.
- **The README describes what the app is and does,** as its row in the table above says.
- **Describe the code in a sidecar only as a dated historical claim,** such as "On 2026-01-15, `VoucherList` declared its own props". A dated claim records what was true then, so it can't drift.
  - **Put the date in the sentence,** or on a heading or list the claim sits under.
  - **Leave an undated description of the code out of a sidecar.**
- **Avoid linking an issue or pull request from a rules document or a skill.** To point at open gaps, link a label's issues.
- **Link an issue or pull request from a sidecar wherever it's evidence for the sidecar's reasons:** a decision, a finding, a measurement, a review or an option not taken.

## Reasons live in a `.meta.md` sidecar

A document says what to do, clearly enough to follow without reading anything else. Why it says so lives in a sidecar beside it, named for the document with `.meta` before the extension: `testing-conventions.meta.md` beside `testing-conventions.md`.

- **The document holds instructions only.** No citations, quotations, cases or rejected options, beyond a clause where a rule would be unclear without one. An agent following the document never needs to open its sources.
- **The sidecar holds, for each rule worth explaining:** the reason, the sources with their dates, the case or decision behind it with a link to where it was made, the options not taken, and what would reopen it.
- **A decision goes in the sidecar when a later session could undo it without knowing it was chosen,** such as a rule the owner decided or an option tried and rejected. A choice the code makes plain needs no entry.
- **The document links to its sidecar once,** in a final "Changing this document" section, and says to read it only when changing or questioning a rule there.
- **A sidecar never gets an index row** and isn't linked from `AGENTS.md`. The index points to instructions; the sidecar is for whoever changes them.
- **A sidecar holds no instructions.** If a line in a sidecar tells the reader what to do, move it to the document.
- **A config file or a script can have a sidecar too.**
  - **Naming:** replace the extension with `.meta.md`, as for a document: `scripts/check-unused-steps.meta.md` beside `scripts/check-unused-steps.ts`. A name that is all extension keeps it whole: `.gplintrc.meta.md` beside `.gplintrc`.
  - **When to use one:** keep a comment in the file when a sentence says why. Use the sidecar when the reasons need sources, cases or options not taken.
  - **Linking:** the file's header comment links to its sidecar once, and says to read it only when changing or questioning the file. A module with a [usage document](#a-modules-usage-document-is-modulereadmemd) links that instead, and the usage document links the sidecar.
- **Record a decision in the sidecar before the work that carries it is called done.** A pull request is where a decision is made, not where it's kept.

## A module's usage document is `<module>.readme.md`

A module may have a usage document beside it, for what its header comment can't hold.

- **Naming:** replace the module's extension with `.readme.md`, as for a sidecar: `taxRules.readme.md` beside `taxRules.ts`, with its sidecar `taxRules.meta.md`. Wrong: `taxRules.md` beside `taxRules.ts`.
- **Contents:** what problem the module solves, how to use it, and the rules for its callers. Its reasons go in the module's sidecar, as for any document.
- **It describes its own module's code,** as [a tool's own documentation](#referencing-code) does.
- **Linking from the module:** the module's header or doc comment points to its usage document, and not to its sidecar.
- **Linking the sidecar:** the usage document links it as [any document links its sidecar](#reasons-live-in-a-metamd-sidecar).
- **A folder's overview stays `README.md`.** Use `<module>.readme.md` only for one module's usage.

## Facts, not text

This applies to the same **fact**, not to similar-looking **text**. Two passages can read alike and still be separate facts that change for different reasons; leave those alone. To tell the cases apart, ask: **if this changed, would the other passage have to change too?** If yes, it's one fact; give it one owner.

## Allowed repetition

- **Commands meant to be copied** keep their literal values so they run as written.
- **Quick-start steps in `README.md`** may repeat steps that another document, such as the sandbox kit, the dev container or sandbox secrets document, explains. Keep them to what gets a reader running, and link to that document.
- **Error text in troubleshooting notes** is quoted exactly so a search lands there.
- **A skill or prompt used outside this repository,** such as one served by the MCP server, may carry a copy of a rule it can't link to. Mark the copy as derived from its owner.
- **A principle may state the gist of a rule a topic document owns,** beside its link to that rule. Whoever changes the rule updates the gist.
- **Pull request and issue descriptions** link to files rather than restating content that will keep changing.

## Changing this document

The reasons for these rules are in [single-source-of-truth.meta.md](single-source-of-truth.meta.md). Read it only when changing or questioning a rule here.
