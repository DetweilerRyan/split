# Shared room

[`sharedRoom.ts`](sharedRoom.ts) is a receipt that many phones split at once, described from the parts of a [shared document](../../utils/shared-document/sharedDocument.readme.md). `editRoom` makes what a person does. `roomReader` gives what reads one open room as the app's screens read it today. It keeps the same object for each person and item that didn't change. `showRoom` reads one copy. It's a spike to replace the room's [Yjs document](../../../docs/engineering/sync.md), and no screen uses it yet.

| In the room        | Described as                                                               |
| :----------------- | :------------------------------------------------------------------------- |
| The details        | A record, `details`, of a value each. The exchange is one value            |
| People             | A list, `people`, of records: a name, and the colour set on joining        |
| Items              | A list, `items`, of records: the name, translation and price, a value each |
| Who claims an item | A set in the item, `claimedBy`, of people's ids                            |

Make every id with [`sharedRoomIds`](sharedRoomIds.ts). [`storedRoom.ts`](storedRoom.ts) says how a new room's receipt is written down. `roomMetaSchema` and `receiptItemFieldsSchema` read them back.

## How to change it

Types and tests catch a missed step in each of these.

### Add a detail, or a field of an item

The receipt stays as its room was made with it (#499), so a seed writes a new one and no edit does.

1. Add how it's read to `roomMetaInSchema` or `receiptItemFieldsSchema` in [`roomSnapshot.ts`](../receipt/roomSnapshot.ts).
2. Add how a seed stores it to `seedDetails` or `storedSeed` in `storedRoom.ts`.
3. Add its name to `details`, or to `item`, in `sharedRoom.ts`.
4. Give it a value in each test and story the type check names. A new field of an item has dozens.

Phones on an older app keep it and pass it on, though they don't show it.

### Add an amount anyone can set

Only the bank charge and a tip the receipt didn't record change once a room is made.

1. Add its name to `ChangeableAmount` in `roomSnapshot.ts`. The type check fails until `details` in `sharedRoom.ts` describes it.
2. Add it to `setAmount`'s keys in the merge test and in [`sharedRoom.property.test.ts`](sharedRoom.property.test.ts).

### Add something about a person

1. Describe it as a part of `person`, with its checks and a fallback for when it's missing.
2. Show it in `room`'s `select`, where each person is made.
3. Give it to `ShownRoom`'s people as a type of their own, such as `Participant & { paid: boolean }`. `Participant` is used across the app, so adding to it changes about 100 tests.
4. Follow [Add something a person can do](#add-something-a-person-can-do) for the edit that sets it.

### Add something a person can do

1. Write its action on the part it changes: on `person` when it writes to one person alone, and on the room otherwise. [Actions](../../utils/shared-document/sharedDocument.readme.md#what-changes-a-part-actions) says how.
   - **Check what an edit names is still in the room.** `claim` refuses someone who's gone: a set takes any id.
2. Add it to `RoomEdit`, and name its action in `editRoom`. The type check fails until you do.
3. Say how to make one in the merge test's `edits`. The type check fails until you do.
4. Add each business rule it must keep to the merge test's `always` or `settled`.
5. Make `makeToday` throw for it in [`sharedRoom.property.test.ts`](sharedRoom.property.test.ts), which compares this room with the Yjs one, unless the Yjs room can do it too.

### Hold a date

The time of purchase and the rate's date are each held as the value it is: a `Temporal` date or date and time, and a `Temporal` date.

- **Write one as the value, never as text.** Anything else there shows as `invalid`, so a screen can say something is there that it can't read: text, which is never read as a date, or a kind of value a newer app stores.
- **Read a new one with `fromHeld` in [`roomSnapshot.ts`](../receipt/roomSnapshot.ts),** which `heldRoomMetaSchema` uses. The Yjs room reads the same details from text.

### Hold a URL

The website is held as the text the receipt wrote, as the Yjs room holds it. `websiteSchema` checks it and gives its link's address as text when the room is read.

- **Store a URL as text, never as a `URL`.** A document refuses one.
- **Read one through a schema that checks it,** as `websiteSchema` allows only `http:` and `https:`.

### Change what a value means

- **Give it a new name, and read the old name in `room`'s `select` when the new one isn't there.** Phones hold old rooms for months. An old app runs until its tab reloads.
- **Stop reading the old name 90 days after the last app that wrote it.**
- **Or break it,** [while the project is in alpha](../../../AGENTS.md#project-stage). Update the stored room in [`sharedRoom.test.ts`](sharedRoom.test.ts), which fails when an old room no longer shows the same.

## What people may notice

- **Two people who join at once may share a colour,** since neither phone had heard of the other.
- **When two phones change one value at once, one change shows.** Every phone shows the same one. To choose which, give that value a `.resolve(…)`.
- **A claim made as another phone takes it back stays.** A set keeps a member put in and taken out at once.
- **A removal wins over a rename of that person made at the same time.**
- **A claim by someone who's been removed is never shown,** though one made without hearing of the removal stays stored.

The reasons for these choices are in [sharedRoom.meta.md](sharedRoom.meta.md). Read it only when changing or questioning them.
