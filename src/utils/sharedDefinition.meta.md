# Shared definition: reasons

The reasons for [the shared definition](sharedDefinition.readme.md), as its first version stood on 2026-12-18. [#470](https://github.com/DetweilerRyan/split/issues/470) holds the owner's decisions and the rules they led to, by number. This file cites them and doesn't repeat them.

## Why it exists

The owner, in a Claude Code session on 2026-12-17: "SharedView does not accept domain generics. it allows for invalid state to be stored. therefore, selectors like shownPeople need to use zod schemas and the like to parse and validate state on every read. anytime the room document chagnes the shown\* selectors will all return new objects even when their contents haven't changed." Then: "i'd prefer that the sharedDocument utility be inspired by zod and how zod schemas are composed of other zod schemas."

## What this version answers

- **TypeScript infers every type from a description,** which #470 listed as an open question to check first. `sharedDefinition.test.ts` checks it: branded ids survive, a link takes only ids of its own tables, and a misspelt name or a link to a missing table fails the type check. No caller writes a type.
- **Rule 1, check once.** A stored value is checked and resolved the first time it's read. A test counts the checks.
- **Rule 2, never show a value that fails its checks, and keep it.** A test reads a stored value that fails, and finds it still stored.
- **Rule 3, the same object for what didn't change.** Tests cover a row, a table's list, the tables, the values and the whole document.
- **Rules 7, 8 and 11.** A value's description names how it resolves. A resolver gets values only, so it can't change what copies hold.

## Choices the session made

- **A separate module, not a change to `readCopy`.** `readCopy` stays for the merge tests and the modules built on it. The receipt room can move over a part at a time.
- **`resolve` has no default,** the owner's decision: "latest being a prebuilt one that can be used (but not by default)".
- **The ready-made resolver is `either`, not "latest".** The owner's "drop the tick" on 2026-12-18 left no way to say which of two writes made at once is later. A name that claimed it would mislead.
- **A resolver gets its writes in every copy's order.** A stored value's writes aren't always held in that order, and a resolver that reads position, as `either` does, would otherwise show differently on two copies. `writtenIn` sorts them.
- **A resolver gets only writes that pass the schema.** It then has one type to handle, and a broken phone's write can't win.
- **A description is opaque:** a value's is one function, `shown`. A value's type then appears in one place, so a table of descriptions of different types needs no cast, and nothing outside can skip the check.
- **Two lines disable a lint rule in `mapped`.** TypeScript can't build a mapped type key by key, so one function states the result's type. The type tests check what callers get.
- **A reader for each room, and what a stored row shows shared by all.** A reader remembers one room's last result. Kept on the description, two open rooms would each wipe the other's. What a stored row shows depends only on the row, so sharing it is safe.
- **It rests on the shared document keeping stored objects.** `record` and `receive` keep a row or a value's writes as the same object until one changes. Tests in `sharedDocument.test.ts` pin that for rows. If it stopped holding, reads would still be right, only slower.
- **Links aren't kept between copies.** A link is looked up when asked for, so `links` closes over its copy. Keeping it would need the document to say which links changed.

## Decided since, and not built

The owner, in the same session on 2026-12-18, each answering a question the session put with its precedent:

- **Values worked out from others:** "go with C". One with one right way to be seen, such as "Bob 2" or an amount in the room's currency, goes inside a description. One screen's question, such as what Ana owes, stays outside.
- **Actions:** "A". Each part of a description defines the actions that reach it, as plain functions that give typed writes. Nothing else writes, and copies send the writes.
- **The ready-made resolver stays `either`,** and ticks must stay possible: "go with A now. in the future there may be a user inspired usecase where a last write wins resolution is needed and we'll therfore want to have ticks. although it doesn't need to now, this shared document module should support both apporaches."

### Keeping ticks possible

Nothing is built for this. Two things in this version leave room for it, and a change should keep both:

- **A resolver is given its writes in an order, and takes no stamp.** A value that asked for ticks would get its writes ordered by tick, then phone. "Latest" is then the last one, with no change to what a resolver is.
- **The choice is each value's.** A description names how a value resolves, so one value can use ticks while the rest don't.

What ticks would need, when a use asks for them: a counter stored with each write, so a new stored format, and an answer to a phone that claims a huge one, which wins every conflict after. [#461](https://github.com/DetweilerRyan/split/pull/461)'s sidecar says why the tick was dropped.

## Not decided

This needs the owner, and is listed on #470:

- **Whether to allow a custom resolver at all,** or only ready-made ones, for less capable models.
