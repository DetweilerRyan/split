# Shared document

[`sharedDocument.ts`](sharedDocument.ts) holds data that many phones change offline, as copies that merge as equals. Any copy can sync with any other, phone to phone or through a server. It solves the hard parts once: order, races, deletions, syncing and compacting. It knows nothing of what the data means.

Build on it through a [shared definition](sharedDefinition.readme.md), as [`sharedRoom.ts`](../domain/room/sharedRoom.readme.md) does: describe what the document holds, the actions that change it, and what a copy shows. `record` and `readCopy` below are what a definition is made of, and what tests and syncing use.

## What a document holds

Choose one of these for each thing the data needs:

| Piece           | Merge rule                                                     | Example                         |
| :-------------- | :------------------------------------------------------------- | :------------------------------ |
| **A value**     | A write replaces those its phone had heard                     | The receipt's title             |
| **A row**       | Removed for good. New rows list after those their phone listed | A person, an item               |
| **A row value** | As a value, for each value on its own                          | An item's price                 |
| **A row given** | One add wins, and it never changes                             | A person's colour               |
| **A link**      | As a value, for each pair of rows                              | Whether a person claims an item |

- **Store values that only make sense together as one value.** For example, a currency and its rate are one object, so a merge never mixes two phones' halves.
- **Store values that people change separately as separate values.** For example, each tip, and the bank charge.
- **Use a link, not a list of ids,** so two people can claim one item at once.

### When two phones write one value at once

Neither phone had heard the other, so neither write was last. Every copy shows the same one, from the phone whose id sorts last, and keeps the other until a phone that has heard both writes again. So a copy never loses a write that nobody has seen and replaced. For now nothing outside this module can see the other: `readCopy` gives one value.

Rows that phones add after the same row at once list in the order of their phones' ids.

## How to use it

```ts
const phone = record(emptyCopy(), phoneId, [
  { kind: 'addRow', table: 'books', id: 'emma', given: {}, values: { title: 'Emma' } },
]);
if (phone !== null) {
  const server = receive(emptyCopy(), messageFor(phone, {}));
  readCopy(server).rows('books'); // Emma, as the phone lists her
}
```

- **Change a copy with `record`.** Its writes happen together, or not at all. It gives `null` when one can't be made, such as a write to a removed row, one that sets nothing, or one with a value JSON wouldn't keep exactly, such as `undefined`.
- **Make a new random phone id each time a copy is loaded, and never store it.** Two changes with one id and number leave copies different for good.
- **Make another when `versionOf` counts more changes under the id than this load made.** Someone else has used it. [`openRoomCopy`](../sync/roomCopyStore.ts) does both.
- **Make each row's id once, at random, where the row is added.**
- **Make both with [`createShortId`](shortId.ts).** A document repeats its ids in every link and every value, so long ones double its size.
- **Keep the room's id beside one of these wherever rooms meet,** such as in a table across rooms. They're unique only within one room.
- **Sync two copies** by giving `receive` what `messageFor(other, versionOf(mine))` returns. It never throws, whatever arrives.
- **Join two copies the same device made with `joinCopies`,** such as a tab's and the one another tab stored, or load the stored one with `loadCopy` alone. Never `receive` one as a message: a whole state forgets which changes were unsent, and the server takes none from a phone.
- **Ask the person to update when `isReadable(message)` is false.** A newer app sent it. Nothing is lost: the updated app asks for it again.
- **Parse every value `readCopy` gives, with a fallback.** Any phone may have written anything there.
- **Store the whole copy.** `loadCopy` gives `null` for one this app can't read, so leave it stored.
- **Test what you build with `describeMerging`,** as [Merge testing](../../docs/engineering/testing/merge-testing.md) says. `npm run lint` fails without it.

## What it can't do

- **Keep a rule about the whole document,** such as a cap on a total. Phones that can't hear each other can't keep it. Show the problem instead.
- **Merge text two people type together.** It keeps one of the two texts.
- **Check a whole state against the changes it counts.** It's trusted, so take one only from the room's server, as `convex/rooms.ts` does of phones. That must change before phones sync with no server: [the sidecar](sharedDocument.meta.md#whole-states-are-trusted) says how.
- **Say who made a change.** Any phone can write under any id, and one that lies can erase values. [The sidecar](sharedDocument.meta.md#what-one-still-can) lists what a hostile phone can still do.
- **Say which of two writes was made first,** by the clock or any counter. A write is after only those its phone had heard.

## Changing this module

Most needs don't change it. A new value, table, field or link is only a new name.

- **Its parts are in `_shared-document/`:** `stamp.ts` orders writes, `cell.ts` says which writes of a value are kept and which one shows, `state.ts` merges, `listOrder.ts` orders rows, `version.ts` finds what's missing, and `write.ts` says what can be written.
- **Run `npm run test:mutation:merge` after any change.** It plants about 740 bugs here, takes about 15 minutes, and fails when the tests miss too many.

### Add a kind of write

1. Add it to `write.ts`, and say in `stateOfWrite` in `state.ts` what it means as a state.
2. Merge any new part of the state in `join` in `state.ts`, as a cell, the earliest add, or a flag that never clears. If it writes over cells, name them in `cellsUnder`.
3. Add it to `plainDocument.testing.ts`, `races.testing.ts` and [`sharedDocument.merge.property.test.ts`](sharedDocument.merge.property.test.ts).
4. Follow [Change how a document is stored](#change-how-a-document-is-stored), since the state gained a part.

### Change which writes a value keeps

Every rule in `cell.ts` must give the same cells on every copy, whatever order changes arrive in.

- **Never add a clock or counter that phones share,** to order writes or rows. One broken phone can run it to its end for every phone. Order one phone's writes by the change's number, then the write's place in it, and different phones' by what each had heard.
- **Never take a whole state whose cells a copy couldn't hold.** `receivedStateSchema` in `state.ts` says which those are.
- **Read each write once.** A hostile phone can send thousands of one value.
- **Run [`sharedDocument.hostile.property.test.ts`](sharedDocument.hostile.property.test.ts) after any change here,** and add to it what a broken phone could send of anything new.
- **Never cap how many writes a cell keeps.** Two copies that cut theirs at different moments would end different, as [the sidecar](sharedDocument.meta.md#keeping-writes-made-at-once) shows.
- **Never let a change claim to replace a write its phone hadn't heard.** Claiming too little is safe.
- **Keep `plainCompeting` in `plainDocument.testing.ts` separate from the code it checks.**

### Change how a document is stored

1. Raise `FORMAT` in `state.ts`.
2. Convert the older format in `loadCopy` and `receive`, or let old documents go [while the project is in alpha](../../AGENTS.md#project-stage).
3. Check that converting two copies then merging them gives what merging then converting gives. Keep each stamp, and never use the clock or a random number.
4. Keep the test of the older stored copy, and add one for the new format.

The reasons for this design are in [sharedDocument.meta.md](sharedDocument.meta.md). Read it only when changing or questioning the module.
