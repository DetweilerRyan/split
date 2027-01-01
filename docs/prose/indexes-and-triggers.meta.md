# Indexes and triggers: reasons

The reasons for [Indexes and triggers](indexes-and-triggers.md)'s rules.

Two sources are cited below by their dates:

- **The study of 2026-12-31** is in three comments on #541: [part 1](https://github.com/DetweilerRyan/split/issues/541#issuecomment-8263618246), [part 2](https://github.com/DetweilerRyan/split/issues/541#issuecomment-8263618536) and [a replay](https://github.com/DetweilerRyan/split/issues/541#issuecomment-8263618876). It read this repository's guides and rows. Its counts are one agent's judgment.
- **The report of 2027-01-01** is in [a comment on #544](https://github.com/DetweilerRyan/split/issues/544#issuecomment-8289485458). It read what others have published on getting a guide read, and ran nothing. A claim cited to it alone is as its agent reported it. A claim with a link of its own was read on that page, on the date given.

## The document

- **The rules for an index have a document of their own.** This is a preference: one guide for writing an index, over a section of a guide about something wider.
  - **Option not taken: a section of [Single source of truth](single-source-of-truth.md).** Whoever adds a rule to a guide reads that document by its row, so the rules needed no row of their own.
  - **Option not taken: the engineering index's steps for adding a procedure.** Whoever adds a rule to a guide never opens them.
  - **Option not taken: an index for `docs/prose/`, with one row for it in `AGENTS.md`.** It would take this row and three others out of what every session loads. Most sessions would then open that index, since Single source of truth's row matches most changes.
  - **Cost:** a row in `AGENTS.md`'s table, which every session loads. On 2027-01-01 the row was 76 words. Single source of truth's row gave up an 18-word clause to it, so the table grew by 58.
- **It is named for the two things it holds rules for.** A description indexes no guide, so a name for indexes alone would hide those rules.
  - **Option not taken: "Guide indexes".** It named the document before a description had rules here.
- **It holds the rules every index shares, and each index keeps its own steps for adding a guide.** The steps name a folder's file names and what its guides contain, which differ from index to index.
  - **Why the rules under "What an index holds" are here:** each is true of every index. On 2027-01-01 they were steps of the engineering index, and the testing index had a copy of one.
  - **Option not taken: every index's steps here.** One document would hold them all. A session adding a testing document would then read four other folders' steps.
  - **Option not taken: only the rules for a row.** What an index holds would stay in one index's steps, which the other indexes borrow.
- **"Pointers say where and when, not what" stays rule 2 of Single source of truth.** It governs every pointer, such as a link in a step, or the line left where a rule moved from. A row is one kind of pointer.
- **An index's parts include its opening lines and the link to its sidecar.** The rule for a guide every change needs puts that guide in the opening lines, and Meta sidecars asks for the link. On 2027-01-01 the rule read "Keep this index to the table and these steps", and each of the five indexes held both.
  - **Cost:** on 2027-01-01 two indexes held a part the rule doesn't name. The delivery index had a diagram, and the user-experience index a link to its open gaps. Each index's own sidecar says why.

## A row's "Read when"

- **A clause names what a change contains, so one wording serves a writer and a reviewer.** The study of 2026-12-31 read 50 guides rule by rule. Of 991 rule topics, 269 sat behind a row that didn't fire where the rule applied.
  - **Why a path or a construct first:** rows keyed to a path missed least, such as 2 of 21 for GitHub workflows. Rows keyed to their guide's subject missed most, such as 24 of 42 for types and schemas.
  - **Cost:** rows are longer. On 2027-01-01 the rows of `AGENTS.md`'s table and the four indexes held 2,877 words. They held 1,904 before they were reworded.
  - **Reopen when:** a replay shows the rows choosing no better than a guide's headings do.
- **A row in words is one way to get a guide read, and no other way is ruled out.** Three others were weighed and left out of this wording. None has been measured against it, here or in anything the report of 2027-01-01 read.
  - **Option not taken, and open: rules scoped to a path, or a table that maps paths to guides.** [#547](https://github.com/DetweilerRyan/split/issues/547) tries such rules for the guides tied to a folder.
    - **For it:** the tool loads the rule, so no reader has to choose the guide. Claude Code's [memory page](https://code.claude.com/docs/en/memory), read on 2027-01-01, says: "A path-scoped rule loads when Claude uses the Read, Write, or Edit tool on a matching file." The report found each reviewing tool it read choosing its rules by the changed file's path.
    - **Against it:** the same page says a change made "with a shell command such as `sed -i`" doesn't load the rule. A guide for a stage of the work has no path. In the study of 2026-12-31, the rows that missed most weren't about a path.
    - **Its upkeep counts neither way.** A path pattern is kept by hand, and so is each row.
  - **Option not taken, and open: a second column, for what a diff shows.** It states one trigger twice, and someone keeps the two in step by hand. The report found no measurement of one.
  - **Option not taken, and open: each guide carries its trigger, and a script writes or checks the index.** It needs a script, its tests and a change to every guide. The report found experience reports for it, and no measurement.
  - **Reopen when:** #547's trial says what a path rule got read and what it cost, or someone measures one of the other two.
- **A guide every change needs has no row.** A row every change matches chooses nothing, and it can't be wrong, so nobody fixes it.
  - **Option not taken: keeping such a row, worded as "every change".** Every guide then stays in the table, but a reviewer who answers each row answers one that can only be yes.
  - **Option not taken: a row for each part of such a guide, with the construct that engages it.** It would say which part applies, but it is a second list of the guide's parts, kept by hand.
  - **Cost:** a reader who skips an index's opening lines misses the guide.
- **A clause for a tool's report quotes the tool's label,** since a reader matches a failure to a row by the words on screen. On 2026-12-31 the dependency direction row named three labels in words of its own. The label that heads 12 of its guide's 21 failure entries matched none of them.
- **Whoever adds a rule reads the row again,** since nothing else connects a guide's rules to its row. The study of 2026-12-31 found a pull request, #534, that added rules to three guides and changed no row.
  - **Cost:** it asks, and nothing checks it but a review.

## Pointing from where a rule applies

- **A guide is linked from the step where its rule applies, as well as from its index.** A row is a pointer its reader must choose to follow. A link in the step they are on is already in front of them.
  - **Evidence:** [a study of skill libraries for coding agents](https://arxiv.org/html/2612.26833v1), dated 16 December 2026 and read on 2027-01-01. Its section VII-A adds a reference to one skill at a step of another: "The modification increases routing from 22% to 80%".
  - **Cost:** a second pointer to the guide, to keep when the guide or the step moves.
  - **What it doesn't show:** that a guide read more often makes a better change. The same section says of tasks resolved: "The additional 1.8-point gain is not statistically significant." Its model was GLM-5.2, not one this repository's sessions run on.
  - **Reopen when:** such links send readers to guides with no rule that applies, or a measurement on a current Claude model finds nothing gained.

## A skill's or a role file's description

Each page quoted below was read on 2027-01-01. They are Claude Code's pages on [skills](https://code.claude.com/docs/en/skills), [subagents](https://code.claude.com/docs/en/sub-agents) and [best practices](https://code.claude.com/docs/en/best-practices), and Anthropic's [prompting best practices](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices).

- **A description has rules here, beside a row's.** Each is text a session reads to decide whether to open something. On 2027-01-01 the repository had eight descriptions, and no rule for writing one.
  - **Cost:** 11 of the 76 words in the document's row in `AGENTS.md`.
  - **Cost of changing a description to fit:** the edit changes when its skill loads. On 2027-01-01 none of the eight was changed: each followed these rules or was outside them.
- **What it does, then when,** since that is what the field is for. The skills page gives it as "What the skill does and when to use it". The subagents page gives it as "When Claude should delegate to this subagent".
- **The most used case first,** since the skills page says: "Put the key use case first: the combined `description` and `when_to_use` text is truncated at 1,536 characters in the skill listing". On 2027-01-01 the longest description here was 247 characters.
- **A clause for each case, in the task's words.** Under "Skill not triggering", the skills page says: "Check the description includes keywords users would naturally say". The report of 2027-01-01 found a listed skill fails more often by not being opened than by the wrong one being opened.
- **Plain wording,** since emphasis is advice the vendor has withdrawn. The best practices page says: "Older models sometimes needed the emphasis. Current ones follow a plainly worded line, and piling on emphasis mostly makes Claude over-apply the rule." The prompting page says to "use more normal prompting such as “Use this tool when...”".
- **Specific enough to tell from every other.** Under "Skill triggers too often", the skills page says: "Make the description more specific". The subagents page says: "Write descriptions that single out one subagent". The report found misses and wrong picks rising with similar entries.
- **A skill that only points to a guide keeps its description in step with the guide's row.** The two are one trigger written twice, and nothing else connects them. This rule is the repository's own, and no source above gives it.
- **A skill run only by its name is left out.** The skills page says of `disable-model-invocation: true`: "Description not in context".
- **No rule says who a description addresses, or how hard it pushes.** The report found the vendor's own pages disagreeing on both: third person against imperative, and "pushy" against plain.
  - **Option not taken: "Use when …" as the required form.** The examples use it as a preference, and a role file may say "Start it when …".
- **No rule asks for a description to be tested with prompts.** The skills page describes such a loop, run by a plugin. The repository has none.
  - **Reopen when:** a skill isn't loaded when its case comes up, or loads when it doesn't.
