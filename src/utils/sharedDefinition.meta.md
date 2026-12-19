# Shared definition: reasons

The reasons for [the shared definition](sharedDefinition.readme.md), as it stood on 2026-12-18. [#470](https://github.com/DetweilerRyan/split/issues/470) holds the owner's decisions and the rules they led to, by number. This file cites them and doesn't repeat them.

## Why it exists

The owner, in a Claude Code session on 2026-12-17: "SharedView does not accept domain generics. it allows for invalid state to be stored. therefore, selectors like shownPeople need to use zod schemas and the like to parse and validate state on every read. anytime the room document chagnes the shown\* selectors will all return new objects even when their contents haven't changed." Then: "i'd prefer that the sharedDocument utility be inspired by zod and how zod schemas are composed of other zod schemas."

## What it answers

- **TypeScript infers every type from a description,** which #470 listed as an open question to check first. `sharedDefinition.test.ts` checks it: branded ids survive, a link or an action takes only ids of its own tables, and a misspelt name fails the type check in a read or a write. No caller writes a type.
- **Rule 1, check once.** A stored value is checked and resolved the first time it's read. A test counts the checks.
- **Rule 2, never show a value that fails its checks, and keep it.** A test reads a stored value that fails, and finds it still stored.
- **Rule 3, the same object for what didn't change.** Tests cover a row, a table's list, the tables, the values and the whole document, and in the receipt room a person and an item.
- **Rules 7, 8 and 11.** A value's description names how it resolves. A resolver gets values only, so it can't change what copies hold.
- **Rules 9 and 10.** A part's actions are the only way to write, and copies send the writes.

Rule 5, that one change touches one thing, isn't met: a person joining still changes every item, since each item lists everyone's claim.

## Choices the session made

- **A separate module, not a change to `readCopy`.** `readCopy` and `record` stay for the merge tests and for syncing. Nothing outside tests builds on them now.
- **`resolve` has no default,** the owner's decision: "latest being a prebuilt one that can be used (but not by default)".
- **The ready-made resolver is `either`, not "latest".** The owner's "drop the tick" on 2026-12-18 left no way to say which of two writes made at once is later. A name that claimed it would mislead.
- **A resolver gets its writes in every copy's order.** A stored value's writes aren't always held in that order, and a resolver that reads position, as `either` does, would otherwise show differently on two copies. `writtenIn` sorts them.
- **A resolver gets only writes that pass the schema.** It then has one type to handle, and a broken phone's write can't win.
- **A description is opaque:** a value's is one function, `shown`. A value's type then appears in one place, so a table of descriptions of different types needs no cast, and nothing outside can skip the check.
- **Two lines disable a lint rule in `mapped`.** TypeScript can't build a mapped type key by key, so one function states the result's type. The type tests check what callers get.
- **A reader for each room, and what a stored row shows shared by all.** A reader remembers one room's last result. Kept on the description, two open rooms would each wipe the other's. What a stored row shows depends only on the row, so sharing it is safe.
- **It rests on the shared document keeping stored objects.** `record`, and `receive` of single changes, keep a row or a value's writes as the same object until one changes. Tests in `sharedDocument.test.ts` pin that for rows. Where it doesn't hold, reads are still right, only slower and new: [What a review found](#what-a-review-found) says where.
- **Links aren't kept between copies.** A link is looked up when asked for, so `links` closes over its copy. Keeping it would need the document to say which links changed.

## The owner's decisions

In the same session on 2026-12-18, each answering a question the session put with its precedent in other libraries and how the repository's design principles read on it:

- **Values worked out from others:** "go with C". One with one right way to be seen, such as "Bob 2" or an amount in the room's currency, goes inside a description. One screen's question, such as what Ana owes, stays outside. The other choices were all inside, and all beside. `show` is this.
- **Actions:** "A". Each part of a description defines the actions that reach it, as plain functions that give typed writes. Nothing else writes, and copies send the writes. The other choices were typed writes with the receipt room's `switch` kept, and sending the action to re-run on every copy, which needs a server in charge.
- **An action's check is a courtesy,** rule 10. Asked with the question above, the owner answered only "A". The session built on it, since it follows from copies merging as equals, and research on local-first invariants says the same: a rule each phone checked can break when their changes merge.
- **The ready-made resolver stays `either`,** and ticks must stay possible: "go with A now. in the future there may be a user inspired usecase where a last write wins resolution is needed and we'll therfore want to have ticks. although it doesn't need to now, this shared document module should support both apporaches."
- **Custom resolvers:** "any caller may write its own resolver". A resolver never changes what's stored, so the worst a bad one does is show differently on two phones, which a merge test catches.

### Keeping ticks possible

Nothing is built for this. Two things in this version leave room for it, and a change should keep both:

- **A resolver is given its writes in an order, and takes no stamp.** A value that asked for ticks would get its writes ordered by tick, then phone. "Latest" is then the last one, with no change to what a resolver is.
- **The choice is each value's.** A description names how a value resolves, so one value can use ticks while the rest don't.

What ticks would need, when a use asks for them: a counter stored with each write, so a new stored format, and an answer to a phone that claims a huge one, which wins every conflict after. [#461](https://github.com/DetweilerRyan/split/pull/461)'s sidecar says why the tick was dropped.

## How actions and `show` are shaped

- **A part's actions are a function of the row or document they act on,** `actions: (one) => ({ … })`, not a table of functions that each take it first. TypeScript infers the first form in full. With the second it couldn't type the first parameter, and every action needed an annotation.
- **A call names the copy and phone first, then the action:** `rows.people(copy, phone, id).rename(name)`. The actions are then made for one row, with no lookup by name at run time, which [least power](../../docs/engineering/code-design-principles.md#3-least-power-use-the-least-powerful-construct-that-does-the-job) warns against.
- **The receipt room keeps `RoomEdit` and a `switch` over it,** which names the action for each kind of edit. The merge tests make edits as data, and the union is what makes the type check fail for a kind of edit with no test. The `switch` holds no logic.
- **A row's action gives one write, and to its own row only.** Anything wider is the document's.
- **Adding a row is a document's action,** where the owner's choice had "the people table defines `add`". Adding a person needs every person's colour, which only the document sees. A table has no description of its own to hold an action.
- **`show` takes a function that gives a function,** so each reader gets its own `keeper`s, each typed by what it keeps, with no cast.
- **A `keeper` is told what else its result depends on.** The alternative, tracking reads automatically, needs a proxy, which least power rules out.
- **The receipt room describes its details and an item's fields as `z.unknown()`,** and checks them in `show`. Their schemas need the room's currency, and are shared with the Yjs room in `roomSnapshot.ts`. Their names are still typed, so a misspelt write fails. Splitting those schemas by field waits until the Yjs room goes.

## What a review found

An independent review on 2026-12-19 rebuilt the old receipt room from the diff and compared it with the new one over 5,000 generated runs of three phones, with hostile writes, every kind of sync, reloads and compaction. It found no stale read and no two copies that showed differently.

Fixed:

- **`either` skipped a write of null** and showed an earlier one, where `readCopy` shows the null. It was the one difference from the old room, in 104 of 3,920 raced states, and only for a null that no honest phone writes.
- **A value named as something every object inherits,** such as `constructor`, threw when read.
- **A write a schema reads as `undefined` was taken for no write,** so its resolver was skipped.
- **A field added to the receipt and never described compiled,** though the room's readme said it wouldn't. `details` and an item's `values` now must cover `RoomMetaFields` and `ItemFields`.

Not fixed:

- **Identity is lost on every save in `roomCopyStore`.** After each edit and each pull, the store joins its copy with the one the device stored, and the join rebuilds every row and value both hold. Every person and item then comes back new, though equal. So a screen that compares by identity would redraw everything about twice for each edit. Nothing shows wrong. The remedy is for the join to keep an entry that didn't change, in `mergeTables`' callers in `_shared-document/state.ts`, or for the store to keep its own copy when the stored one adds nothing. It belongs with the first screen built on this, which is what would measure it.
- **Typed writes check a literal's names, and no more.** `one.set(fields)` with a variable isn't checked for extra names, and the receipt room's values are `unknown`, so their types aren't checked at all. An action can also return a write built by hand, to any table.
- **A write takes what the schema gives, and stores it as it is,** so a schema that transforms wouldn't read its own write back. The receipt room has none. The readme says to avoid one.
- **The lint rule for merge tests can be passed by** a module that imports only `row` and calls its actions, a re-export of `document`, a `.ts` extension or double quotes in the import, or a `show` step added to another module's description.
