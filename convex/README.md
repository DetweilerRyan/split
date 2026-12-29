# The data service

The service that keeps the app's data and sends each change to every phone as it happens. Today it keeps one thing: the server's copy of each room.

A room is a [Yjs document](../docs/engineering/sync.md), which the server merges with what phones send. The server knows nothing of receipts, so a change to what a room holds needs no change here.

It runs on [Convex](https://docs.convex.dev/), and this folder is Convex's: its functions, its tables and the code Convex generates. [Convex](../docs/engineering/convex.md) has the rules for writing any of it.

## What it does for a room

A document and an update cross as bytes, as Yjs encodes them.

| Function       | What it does                                                                                                                              |
| :------------- | :---------------------------------------------------------------------------------------------------------------------------------------- |
| `rooms:get`    | Gives the room's whole document, or null for a room nothing was written to. A phone subscribes to it, and is sent it again on each change |
| `rooms:push`   | Merges an update a phone sends. One that changes nothing writes nothing. Writing to an id no room has makes the room                      |
| `rooms:create` | Makes a room holding an update, and fails when the room exists                                                                            |

[`model/rooms.ts`](model/rooms.ts) holds what the server decides about a room, with no Convex in it. [`rooms.ts`](rooms.ts) keeps and fetches the bytes.

## Rules

- **Keep what the server decides in `model/`, and what stores it in the function,** as [Convex](../docs/engineering/convex.md#writing-a-function) says.
- **Check a room id with `parseRoomId` before writing under it.**
- **Answer a refusal with one of `model/rooms.ts`'s codes,** so a caller can tell which.
- **Refuse an update the document can't take whole,** with `UPDATE_IS_INCOMPLETE`. Yjs would hold back the part that depends on edits it lacks. The server would then store that part, and send it to every phone for good.

## What it doesn't do

By decision, with the reason in [the sidecar](README.meta.md):

- **Tell who calls it.** Anyone who knows a room's id can read the room and write anything to it. That includes a forged update that makes the server discard one phone's later edits while answering that it took them.
- **Limit who makes a room.**
- **Send a phone only what it lacks.** Each change sends every watching phone the whole document.
- **Hold a room over `MOST_ROOM_BYTES`,** which [`model/rooms.ts`](model/rooms.ts) sets. `push` refuses the update that would pass it.

Not built yet:

- **Limit how often it's called** ([#537](https://github.com/DetweilerRyan/split/issues/537)).
- **Delete old rooms.**
- **Forget what was deleted.** Yjs drops a deleted value's content and keeps a marker for it.
- **Refuse bytes that aren't an update in Yjs's first encoding.** Its second encoding, and bytes after a whole update, are taken as an update that changes nothing.

## Testing

- [`model/rooms.test.ts`](model/rooms.test.ts) tests what the server decides, with no server.
- [`rooms.test.ts`](rooms.test.ts) and [`rooms.property.test.ts`](rooms.property.test.ts) run each function, as [Convex](../docs/engineering/convex.md#tests) says.

## Changing this folder

The reasons for these rules are in [README.meta.md](README.meta.md). Read it only when changing or questioning one.
