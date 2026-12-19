# Shared room

[`sharedRoom.ts`](sharedRoom.ts) is a receipt that many phones split at once, described as a [shared definition](../../utils/sharedDefinition.readme.md) of a [shared document](../../utils/sharedDocument.readme.md). `editRoom` makes what a person does. `roomReader` gives what reads one open room as the app's screens read it today. After an edit it keeps the same object for each person and item that didn't change, though [not yet across a save](../../utils/sharedDefinition.meta.md#what-a-review-found). `showRoom` reads one copy. It's a spike to replace the room's [Yjs document](../../../docs/engineering/sync.md), and no screen uses it yet.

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

1. Add it to `RoomMetaFields` or `ItemFields`, with how it's read, in [`roomSnapshot.ts`](../receipt/roomSnapshot.ts).
2. Add how it's stored to `storedRoom.ts`. The type check fails until you do.
3. Add its name to `details`, or to the item's `values`, in `sharedRoom.ts`. The type check fails until you do.
4. Add it to `setDetails` or `changeItem` in [`sharedRoom.merge.property.test.ts`](sharedRoom.merge.property.test.ts), so the tests race it.

5. Give it a value in each test and story the type check names. A new field of an item has dozens.

Phones on an older app keep it and pass it on, though they don't show it.

### Add an amount anyone can set

Only the bank charge and a tip the receipt didn't record change once a room is made.

1. Add its name to `ChangeableAmount` in `roomSnapshot.ts`.
2. Add it to `setAmount`'s keys in the merge test and in [`sharedRoom.property.test.ts`](sharedRoom.property.test.ts).

### Add something about a person

1. Describe it as a value of `person`, with its schema, how it resolves, and a fallback for when it's missing.
2. Show it in `room`'s `show` step, where each person is made. Add anything else it's made from to that `keepPerson`'s list.
3. Give it to `ShownRoom`'s people as a type of their own, such as `Participant & { paid: boolean }`. `Participant` is used across the app, so adding to it changes about 100 tests.
4. Follow [Add something a person can do](#add-something-a-person-can-do) for the edit that sets it.

### Add something a person can do

1. Write its action on the part it changes: on `person` or `item` when it writes to one row, and on the document otherwise. [Actions](../../utils/sharedDefinition.readme.md#actions) says how.
2. Add it to `RoomEdit`, and name its action in `editRoom`. The type check fails until you do.
3. Say how to make one in the merge test's `edits`. The type check fails until you do.
4. Add each business rule it must keep to the merge test's `always` or `settled`.
5. Make `makeToday` throw for it in [`sharedRoom.property.test.ts`](sharedRoom.property.test.ts), which compares this room with the Yjs one, unless the Yjs room can do it too.
6. Update the numbers in `editRoom`'s `@crap-allow` comment when `npm run oxcrap` asks.

### Change what a value means

- **Give it a new name, and read the old name when the new one isn't there.** Phones hold old rooms for months. An old app runs until its tab reloads.
- **Stop reading the old name 90 days after the last app that wrote it.**
- **Or break it,** [while the project is in alpha](../../../AGENTS.md#project-stage). Update the stored room in [`sharedRoom.test.ts`](sharedRoom.test.ts), which fails when an old room no longer shows the same.

## What people may notice

- **Two people who join at once may share a colour,** since neither phone had heard of the other.
- **When two phones change one value at once, one change shows.** Every phone shows the same one. To choose which, change that value's `resolve`.
- **A removal wins over anything done to that person or item at the same time.**

The reasons for these choices are in [sharedRoom.meta.md](sharedRoom.meta.md). Read it only when changing or questioning them.
