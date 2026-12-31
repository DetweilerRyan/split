# Guide reviewer: reasons

Why [the guide reviewer's brief](guide-reviewer.md) is as it is. Read this only when changing or questioning the brief.

## Why it exists

- **Why a guide check exists, and what would reopen it, is in [reviewing work's sidecar](../../docs/delivery/reviewing-work.meta.md#the-guide-check).** This file holds the reasons for the brief's own wording.
- **It prescribes no fix.** The retrospectives behind [#541](https://github.com/DetweilerRyan/split/issues/541) found, on 2026-12-31, a review's "bound both lengths" applied as a length limit 51 seconds later. A schema beside it already said what the id was. A ready-made patch is applied unread.

## Choosing the guides

Tried on 2026-12-31 on two commits, `b7ec9156` and `bbd5102c`. Each was read by this brief and by a shorter one: "list each row of the engineering index whose 'Read when' matches".

- **A yes or no for every row, then the headings of each guide answered no.** Asked row by row, the reviewer answered no for the types guide on `b7ec9156`, whose row names adding a type. Its heading "Values with rules" then chose it, and the unparsed id was reported. The two steps go together: the first makes the reviewer literal, and the second catches what a literal row misses.
  - **Option not taken: the shorter brief.** It found the same faults in the code on both commits, by reading rows loosely, and its report can't show which guides it passed over.
  - **Cost:** guides chosen by a heading that then held no rule for the diff: 1,100 words on one commit and 6,900 on the other.
- **It starts from `AGENTS.md`'s table, not the engineering index alone.** The prose guides' rows are there. On those commits it found six breaches of the prose guides, in a sidecar and a README, which the shorter brief never read.
- **It reads each changed file's sidecar, and each newly imported module's usage document.** No index row names either.
- **Code design principles is read on every check.** Its row matches every diff, so the brief says so and doesn't ask for a choice.

## Model and tools

- **`sonnet`.** On both commits it reported each message that named no value, and each id taken or checked without its schema, with the guide's sentence. On 2026-12-31 a check took 98 and 118 seconds, and 139,000 and 168,000 tokens, reading 22,000 and 33,000 words of guides. The shorter brief took 57 and 59 seconds, and 112,000 and 123,000 tokens.
  - **Cost:** how firmly it reports a breach varies from run to run. `bbd5102c` checks an id's length and an interval's range by hand. Of three runs on 2026-12-31, two reported that as a breach of "Give each value with rules a domain codec". The third called it a judgement call, under a breach of "Parse input where it enters the program".
  - **Reopen when:** it misses a breach that a stronger model reports from the same brief.
- **Read, Grep, Glob and Bash.** Bash prints the diff and the line. With no Edit or Write tool, it can't apply a fix through them.

## Gaps

- **It reports a gap the diff itself tells of, not only one in a description.** A gap can sit in a sidecar or a comment before any description exists. Tried on 2026-12-31: `bbd5102c` says in a sidecar that a test was left out, since lint refuses what it needs. Without this instruction the reviewer reported that sentence only as an undated claim. With it, it reported an untested interval.
