# Guide indexes

A guide index is a `README.md` that lists its folder's guides in a table. Each row links a guide, and says when to read it. The table in [`AGENTS.md`](../../AGENTS.md) points to indexes, and to each guide no index lists. Its rows follow [the rules for a row](#a-rows-read-when) too.

This document says what an index holds, how to write a row's "Read when", and where else to point to a guide.

## What an index holds

- **Keep an index to these parts:**
  - its opening lines;
  - its table;
  - its steps for adding a guide;
  - the link to its sidecar, which [Meta sidecars](meta-sidecars.md#naming-and-linking) asks for.
- **Put a rule in a guide,** not in an index.
- **Follow an index's own steps when you add a guide to its folder.** They say how the folder names a guide, and what else one needs.
- **Leave a guide out of `AGENTS.md` when its folder has an index.** The index is the pointer, and `AGENTS.md` points to the index.
  - **When the owner asks to have a boundary loaded in every session, give it one line in `AGENTS.md`'s boundaries.** Link the guide from that line.

## A row's "Read when"

A row says when to read its guide. A session about to write reads the row, and so does a reviewer holding a diff.

- **Give the row a clause for each situation in which a rule of its guide applies.** Name the situation, not the guide's subject.
  - Wrong: "before changing a rate table", for a guide that also says how a counter reads a rate.
- **Write each clause as what a change contains:** what it adds, changes, moves or removes. The clause then reads the same before the change and in its diff.
  - Wrong: "before deciding where a form belongs".
  - Right: "before adding or moving a form".
- **Name a path, a file pattern or a construct first,** where one shows the situation, such as `rates/`, a `*.rate.ts` file or a call to `rateFor`.
- **Add a clause for a moment that leaves nothing in a change only when a rule applies then.** A check failing is such a moment, and so is a command being run.
  - **Quote the label a tool prints,** in a clause for its report.
- **Give no row a clause that every change reaching its index matches.** Name a guide every such change needs in the index's opening lines, and give it no row.
  - Wrong: a row that reads "before writing code", in an index a session opens before writing code.
- **Have a row that points to another index say what sends a reader there,** not what each of that index's rows says.
- **When you add a rule to a guide, or change where one applies, read the guide's row again.** Add a clause when the rule applies where no clause fires.
- **Take out a clause when no rule of its guide applies where it fires.**
- **Keep a guide's own sentence on what it covers in step with its row.**

## Pointing from where a rule applies

A row reaches a reader who opens its index. A link in a step reaches a reader who is already at the step.

- **Point to a guide from where its rule applies, as well as from its index.** When a step of one guide is where another guide's rule applies, link that guide from the step.
  - Wrong: a guide to weighing a parcel that only its row points to, when a step of the counter's procedure weighs one.
  - Right: `3. Weigh the parcel, as [Weighing a parcel](weighing-a-parcel.md) says.`
- **Write that link as [Single source of truth](single-source-of-truth.md#rules)'s rule 2 says:** where and when, not what.

## Changing this document

The reasons for these rules are in [guide-indexes.meta.md](guide-indexes.meta.md). Read it only when changing or questioning a rule here.
