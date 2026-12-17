# Room changes

[`roomChanges.ts`](roomChanges.ts) holds a room as copies that merge as equals: one on each phone, and one on the server. Any copy can sync with any other, phone to phone or through the server. The server's copy only stores and relays. It's a spike for replacing the room's Yjs document, and nothing in the app imports it yet.

[Merge design](https://github.com/DetweilerRyan/split/blob/main/docs/engineering/merge-design.md) holds the rules this module follows.

## How to use it

- **Start a copy with `emptyCopy()`.** A copy holds the room, the changes it can still send on, and which changes it has dropped.
- **Make a change with `record(copy, phone, intent)`.** It stamps the intent, places a new person or item after the last one listed, picks a joining person's colour, and applies it.
  - **Handle its `null`,** which means it recorded nothing. The value isn't allowed, such as a blank name, or the person's or item's id was used before.
- **Sync two copies with `messageFor` and `receive`.** Copy B sends `messageFor(b, a.room.version)`, and A applies it with `receive(a, message)`. Run it both ways to sync both. Both take whatever arrived, unchecked: they check it themselves and never throw.
- **Ask the person to update when `isReadable(message)` is false.** A newer app sent it, and `receive` leaves the copy as it was.
- **Load a stored copy with `loadCopy(stored)`.** It applies changes an older app held unread. `null` means this app can't read it, so leave it stored.
- **Drop a copy's log with `compact(copy)`** when it grows. The copy then sends its whole room to any copy that lacks the changes it dropped.
- **Show a copy with `readRoom(copy.room)`.** It lists people and items in order, and hides claims by removed people or on deleted items.

```ts
const phone = record(emptyCopy(), 'load-3f9a', { kind: 'join', person: ana, name: 'Ana' });
if (phone !== null) {
  const server = receive(emptyCopy(), messageFor(phone, emptyCopy().room.version));
  readRoom(server.room).people; // Ana, in the colour her phone gave her
}
```

`makeChange`, `applyChanges` and `mergeRooms` are what those functions are built from. Use them directly only in tests, or to merge two rooms without their logs.

## How each field merges

| Field                                                                | Merge rule                                                                                        |
| :------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------ |
| A person's name                                                      | The latest-stamped join or rename                                                                 |
| A claim of an item by a person                                       | The latest-stamped claim or unclaim of that pair                                                  |
| The receipt's currency, and the exchange                             | The latest-stamped write; the exchange shows only while it's from the currency                    |
| A person's removal, an item's deletion                               | Never clears                                                                                      |
| Where a person or an item is listed                                  | After the last one the adding phone listed; ties in stamp order. The earliest add of an id counts |
| An item's name                                                       | The one it was first added with                                                                   |
| A person's colour                                                    | The one their phone gave them on first joining: the least used, ties by their id                  |
| A removed person's name and claims, a deleted item's name and claims | Dropped                                                                                           |
| A change this app can't read                                         | Held as it came, sent on, and applied by the first app that can read it                           |
| Which of a phone's changes a copy has                                | Its first ones, in order; a later one waits for the earlier ones                                  |

A later stamp has the higher tick, then the later phone id, then the higher sequence number.

## Rules for callers

- **Make a new random phone id each time a copy is loaded,** keep it in memory only, and never store it. A reload whose last save failed would otherwise reuse sequence numbers. Copies then differ for good while their versions match, so no sync repairs them.
- **Make each person's and item's id once, at random.** Two phones that add one id at once keep its first place, which can move it on the other phone.
- **Store each copy whole after every `record` and `receive`,** its room and log together. A phone that reloads then keeps every change it hasn't sent.
- **Pass messages on unchanged.** A copy may receive a message twice, out of order or cut short; it applies what it can, and the next sync sends the rest.
- **Hand `record` what the person did, not what the room should become.** For example, pass a claim as `claimed: true`, not as a toggle of what the phone shows.
- **Read the clock outside this module only.** Its merge uses stamps alone, so every copy reaches the same room.

## What it can't do

- **Keep places when people join at once offline.** Two people who join on separate offline phones may both land after someone. They share a colour about once in as many colours as were least used.
- **Order conflicts fairly after a stamp near the highest tick.** Only a hostile phone makes one. Every phone's later stamps then share that tick, so conflicts between phones go by phone id, in the whole room.
- **Tell who made a change.** Anyone with the room link can send changes under another phone's id, which blocks that phone's own. Preventing it needs signed changes, or a server that checks who sends them.
- **Say which write was made last by the clock.** The latest stamp is the one whose phone had read the most, not the one made at the latest time.
- **Merge text two people type together.** It merges whole values, such as a name.

## How to change what a room holds

- **Never change or remove a kind of change already released,** nor tighten what one allows. Phones may still hold one unsent.
- **Add a kind of change freely.** Older apps hold it unread and pass it on. They don't show it until they update.
- **Raise `ROOM_FORMAT` when a whole room can hold something new,** such as a field or a wider limit. Older apps then leave newer whole rooms alone, rather than dropping what they don't know.

## How it's tested

- **[`roomChanges.property.test.ts`](roomChanges.property.test.ts)** generates phones that make changes offline, sync in pairs over a faulty network, and reload having lost their last saves. Its properties check each [production contract](https://github.com/DetweilerRyan/split/blob/main/docs/engineering/merge-design.md#meet-each-production-contract), and a test fails if the generator stops reaching a race.
- **[`roomChanges.test.ts`](roomChanges.test.ts)** has examples of each rule, and checks every pair of changes two phones make at once, in every order.

## Changing this module

The reasons for its design, the options not taken and its measurements are in [roomChanges.meta.md](roomChanges.meta.md). Read it only when changing or questioning the module.
