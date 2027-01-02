# Meta sidecars

A meta sidecar is the `.meta.md` file beside a document, a module, a config file or a script. It holds the reasons behind that file. With them, a later session neither undoes a decision blindly nor argues it again.

## What a sidecar is for

- **Write for someone about to change the file.** They have the file open, and its usage document.
- **Give them what neither shows:** why the file is as it is now.
- **Keep a decision from being argued again.** Give its reason, the options weighed, and why one won.

## What to leave out

- **Leave out history,** dated and linked or not: what changed, when, in what order, and how the work went.
  - Wrong: "`postageRules` first lived beside the counter, and moved to the shared folder after a review."
  - Right: "`postageRules` is shared, since the counter and the returns desk both price a parcel."
- **Leave out who decided, and when they said so.** [Revising work](../delivery/revising-work.md) says where the owner's words are kept.
  - Wrong: "Asked for by the owner on 2026-01-15: 'use one rate table'."
  - Right: "One rate table, so two counters can't charge different postage on one parcel."
- **Leave out instructions.**
  - Wrong: "Call `rateFor` before adding a parcel to the bill."
  - Move a line that tells the reader what to do to the file, or to its usage document.
- **Leave out an account of how the file works.** The file gives that, and a second account drifts.
  - Wrong: "The table is read at start and cached. A weight over the last band takes the last band's rate."
  - Right: "A weight over the last band takes the last band's rate, since refusing the parcel lost the sale."
- **Leave out a choice the file makes plain.**

## When a decision gets an entry

- **Add an entry when someone changing the file could undo the decision, or argue it again, for want of its reason.** These often need one:
  - an option tried or weighed, and rejected;
  - a rule that looks arbitrary;
  - a cost accepted on purpose;
  - a gap left open knowingly.
- **Write the entry before the work that carries the decision is called done.** A pull request is where a decision is made, not where its reason is kept.

## What an entry holds

- **Put each entry under a heading for the part of the file it explains.**
- **Give it these parts,** in this order:
  1. **The decision,** in one statement. It names what the entry explains, and needs no date.
  2. **Why:** the problem it answers, and the case that showed the problem, where there was one.
  3. **Each option not taken, and why it lost.** Name only options someone really weighed.
  4. **What it costs:** the downside accepted.
  5. **What would reopen it.**
- **Leave out a part with nothing to say.**
- **Say so when a decision is a preference,** and say what's preferred over what. Never make up a reason.
- **Keep an entry to what its reader would act on.**
- **Link background.** Don't copy it in.

```md
- **Rates come from one table, read once at start.** Two tables let two counters charge different postage on one parcel.
  - **Option not taken: a rate on each kind of parcel.** It put the rate where it's used, but a rate change meant editing every kind.
  - **Cost:** a rate change needs a restart.
  - **Reopen when:** rates change more than once a year.
```

## Evidence

- **Back a reason with its evidence:** a measurement, a source, or what a review found.
- **Give a source the date it was published,** or the date you read it.
- **Link an issue or pull request where it's evidence for a reason:** a finding, a measurement or an option not taken.
- **Leave out a link whose only point is who decided.**
- **Describe what the code did only as a dated claim, and only as evidence for a reason.**
  - Wrong: "On 2026-01-15 a review found the table read twice, so the read moved to start."
  - Right: "Read once at start: on 2026-01-15, reading the table took 40 ms."
  - **Put the date in the sentence,** or on a heading or list the claim sits under.
  - **Leave an undated description of the code out.** A dated claim records what was true then, so it can't drift.

## Keeping it current

- **Rewrite an entry when its decision changes,** so it says what holds now.
- **Keep the old choice only as an option not taken,** and only when someone might try it again.
  - Wrong: "**Superseded** on 2026-01-15 by the rule below."
- **Delete an entry when what it explains is gone.**
  - **Keep why it went** when someone might bring it back.
- **Make an entry follow this document when you edit it.**
- **Write a new entry to this document,** whatever the entries beside it look like.

## Naming and linking

- **Name a document's sidecar** with `.meta` before the extension: `postage-rules.meta.md` beside `postage-rules.md`.
- **Name a module's, a config file's or a script's sidecar** by replacing the extension with `.meta.md`: `scripts/check-rates.meta.md` beside `scripts/check-rates.ts`.
  - **In a folder that's only that module's, name it for the folder's `README.md`:** `check-rates/README.meta.md` beside `check-rates/README.md`.
  - **A name that is all extension keeps it whole:** `.ratesrc.meta.md` beside `.ratesrc`.
- **Keep a comment in a config file or a script when a sentence says why.**
  - **Use a sidecar when the reasons need sources, cases or options not taken.**
- **Link a document to its sidecar once,** in a final "Changing this document" section.
  - **Say there to read it only when changing or questioning a rule.**
- **Link a module, a config file or a script to its sidecar once,** from its header comment.
  - **Say there to read it only when changing or questioning the file.**
- **Link a module with a [usage document](single-source-of-truth.md#a-modules-usage-document) to that instead.**
  - **Link the sidecar from the usage document.**
- **Give a sidecar no index row, and no link from `AGENTS.md` but the one to its own sidecar.** The index points to instructions; the sidecar is for whoever changes them.

## Changing this document

The reasons for these rules are in [meta-sidecars.meta.md](meta-sidecars.meta.md). Read it only when changing or questioning a rule here.
