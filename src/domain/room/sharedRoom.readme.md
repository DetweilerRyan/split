# Shared room

[`sharedRoom.ts`](sharedRoom.ts) is a receipt that many phones split at once, built on a [shared document](../../utils/sharedDocument.readme.md). `editRoom` makes what a person does. `showRoom` gives what the app's screens read today. It's a spike to replace the room's [Yjs document](../../../docs/engineering/sync.md), and no screen uses it yet.

| In the room        | Stored as                                                         |
| :----------------- | :---------------------------------------------------------------- |
| The details        | A value each. The currency shown, its rate and its day are one    |
| People             | Rows in `people`: the name is a value, and the colour is given    |
| Items              | Rows in `items`: the name, translation and price are a value each |
| Who claims an item | A `claims` link from the item to the person                       |

Make every id with [`sharedRoomIds`](sharedRoomIds.ts). [`storedRoom.ts`](storedRoom.ts) says how a new room's receipt is written down. `roomMetaSchema` and `receiptItemFieldsSchema` read them back.

## How to change it

Types and tests catch a missed step in each of these.

### Add a detail, or a field of an item

The receipt stays as its room was made with it (#499), so a seed writes a new one and no edit does.

1. Add how it's read to `roomMetaInSchema` or `receiptItemFieldsSchema` in [`roomSnapshot.ts`](../receipt/roomSnapshot.ts).
2. Add how a seed stores it to `seedDetails` or `storedSeed` in `storedRoom.ts`.
3. Give it a value in each test and story the type check names. A new field of an item has dozens.

Phones on an older app keep it and pass it on, though they don't show it.

### Add an amount anyone can set

Only the bank charge and a tip the receipt didn't record change once a room is made.

1. Add its name to `ChangeableAmount` in `roomSnapshot.ts`.
2. Add it to `setAmount`'s keys in the merge test and in [`sharedRoom.property.test.ts`](sharedRoom.property.test.ts).

### Add something about a person

1. Store it as a value on the person's row, and read it in `shownPeople` with a fallback for when it's missing.
2. Give it to `ShownRoom`'s people as a type of their own, such as `Participant & { paid: boolean }`. `Participant` is used across the app, so adding to it changes about 100 tests.
3. Follow [Add something a person can do](#add-something-a-person-can-do) for the edit that sets it.

### Add something a person can do

1. Add it to `RoomEdit`, and say in `writesOf` what it writes.
2. Say how to make one in the merge test's `edits`. The type check fails until you do.
3. Add each business rule it must keep to the merge test's `always` or `settled`.
4. Make `makeToday` throw for it in [`sharedRoom.property.test.ts`](sharedRoom.property.test.ts), which compares this room with the Yjs one, unless the Yjs room can do it too.

### Change what a value means

- **Give it a new name, and read the old name when the new one isn't there.** Phones hold old rooms for months. An old app runs until its tab reloads.
- **Stop reading the old name 90 days after the last app that wrote it.**
- **Or break it,** [while the project is in alpha](../../../AGENTS.md#project-stage). Update the stored room in [`sharedRoom.test.ts`](sharedRoom.test.ts), which fails when an old room no longer shows the same.

## What people may notice

- **Two people who join at once may share a colour,** since neither phone had heard of the other.
- **When two phones change one value at once, one change is lost.** Every phone keeps the same one.
- **A removal wins over anything done to that person or item at the same time.**

The reasons for these choices are in [sharedRoom.meta.md](sharedRoom.meta.md). Read it only when changing or questioning them.
