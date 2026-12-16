# Room changes

[`roomChanges.ts`](roomChanges.ts) holds a room as copies that merge as equals: one on each phone, and one on the server. Any copy can sync with any other, phone to phone or through the server. The server's copy only stores and relays. It's a spike for replacing the room's Yjs document, and nothing in the app imports it yet.

[Merge design](https://github.com/DetweilerRyan/split/blob/main/docs/engineering/merge-design.md) holds the rules this module follows.

## How to use it

- **Start a copy with `emptyCopy()`.** A copy holds the room, the changes it can still send on, and which changes it has dropped.
- **Make a change with `record(copy, phone, intent)`.** It stamps the intent, places a new person or item after the last one listed, picks a joining person's colour, and applies it.
- **Sync two copies with `messageFor` and `receive`.** Copy B sends `messageFor(b, a.room.version)`, and A applies it with `receive(a, message)`. Run it both ways to sync both.
- **Drop a copy's log with `compact(copy)`** when it grows. The copy then sends its whole room to any copy that lacks the changes it dropped.
- **Show a copy with `readRoom(copy.room)`.** It lists people and items in order, and hides claims by removed people or on deleted items.

```ts
const phone = record(emptyCopy(), 'tab-3f9a', { kind: 'join', person: ana, name: 'Ana' });
const server = receive(emptyCopy(), messageFor(phone, emptyCopy().room.version));
readRoom(server.room).people; // Ana, in the colour her phone gave her
```

`makeChange`, `applyChange`, `applyChanges` and `mergeRooms` are what those functions are built from. Use them directly only in tests, or to merge two rooms without their logs.

## How each field merges

| Field                                    | Merge rule                                                                     |
| :--------------------------------------- | :----------------------------------------------------------------------------- |
| A person's name                          | The latest-stamped join or rename                                              |
| A claim of an item by a person           | The latest-stamped claim or unclaim of that pair                               |
| The receipt's currency, and the exchange | The latest-stamped write; the exchange shows only while it's from the currency |
| A person's removal, an item's deletion   | Never clears                                                                   |
| Where a person or an item is listed      | After the last one the adding phone listed; ties in stamp order                |
| A person's colour                        | The one their phone gave them on joining: the least used, ties by their id     |
| Which of a phone's changes a copy has    | Its first ones, in order; a later one waits for the earlier ones               |

A later stamp has the higher tick, or the same tick and the later phone id.

## Rules for callers

- **Give each tab its own phone id,** random or assigned by the server. Two tabs that share one make changes with the same sequence numbers, and one tab's changes are lost.
- **Keep each copy's room and log together,** and store them after every `record` and `receive`. A phone that reloads then keeps every change it hasn't sent.
- **Pass messages on unchanged.** A copy may receive a message twice, out of order or cut short; it applies what it can, and the next sync sends the rest.
- **Hand `record` what the person did, not what the room should become.** For example, pass a claim as `claimed: true`, not as a toggle of what the phone shows.
- **Read the clock outside this module only.** Its merge uses stamps alone, so every copy reaches the same room.

## What it can't do

- **Keep places when people join at once offline.** Two people who join on separate offline phones may both land after someone. They share a colour about once in as many colours as were least used.
- **Refuse a stamp far in the future.** A phone with a broken or hostile clock wins every later conflict on the rows it writes.
- **Merge text two people type together.** It merges whole values, such as a name.

## How it's tested

- **[`roomChanges.property.test.ts`](roomChanges.property.test.ts)** generates phones that make changes offline and sync in pairs over a faulty network. Its properties check each [production contract](https://github.com/DetweilerRyan/split/blob/main/docs/engineering/merge-design.md#meet-each-production-contract), and a test fails if the generator stops reaching a race.
- **[`roomChanges.test.ts`](roomChanges.test.ts)** has examples of each rule, and checks every pair of changes two phones make at once, in every order.

## Changing this module

The reasons for its design, the options not taken and its measurements are in [roomChanges.meta.md](roomChanges.meta.md). Read it only when changing or questioning the module.
