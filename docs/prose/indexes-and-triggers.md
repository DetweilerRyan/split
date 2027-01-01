# Indexes and triggers

A trigger is the text that says when to read a guide, or when to use a skill or a role file. A row's "Read when" is one, and so is a `description`. This document says how to write each, what an index holds, and where else to point to a guide.

A guide index is a `README.md` that lists its folder's guides in a table. Each row links a guide, and says when to read it. The table in [`AGENTS.md`](../../AGENTS.md) points to indexes, and to each guide no index lists. Its rows follow [the rules for a row](#a-rows-read-when) too.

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

## A skill's or a role file's description

A description is the `description` line in the header of a `SKILL.md`, or of a role file under `.claude/agents/`. Claude Code lists each description to a session, which reads it to decide when to load the skill or start the agent.

A skill with `disable-model-invocation: true` runs only by its name. These rules leave its description out.

- **Say what it does, then when to use it.**
  - Right: "Print a parcel's label, with its postage. Use when asked for a label, or after weighing a parcel."
- **Put the case it is most used for first.** Claude Code cuts a long description short.
- **Give it a clause for each case it is for.** A session uses it for the cases it names.
  - Wrong: "Use when asked for a label", for a skill that also reprints a lost one.
- **Use the words the task will hold:** what a person asking would type, or a path or a file name the work touches.
  - Wrong: "Use for outbound documentation".
- **Word it plainly.** Leave out capitals and words such as "must" that only add force.
  - Wrong: "ALWAYS use this for ANY parcel".
- **Make it specific enough to tell from every other description.**
  - Wrong: two skills that each say "Use when working on parcels".
- **Keep the description of a skill that only points to a guide in step with the guide's row.**

## Changing this document

The reasons for these rules are in [indexes-and-triggers.meta.md](indexes-and-triggers.meta.md). Read it only when changing or questioning a rule here.
