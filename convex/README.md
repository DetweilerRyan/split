# The data service

The service that keeps the app's data and sends each change to every phone as it happens. Today it keeps two things: the server's copy of each room, and who's in it now.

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

## Who's in a room

Convex's [presence component](https://www.convex.dev/components/presence) keeps the list, in tables of its own. [`convex.config.ts`](convex.config.ts) mounts it, and [`presence.ts`](presence.ts) holds the three functions its `usePresence` hook calls.

| Function              | What it does                                                                                                            |
| :-------------------- | :---------------------------------------------------------------------------------------------------------------------- |
| `presence:heartbeat`  | Says a phone is in the room. Its person counts as offline once no phone of theirs is heard for two and a half intervals |
| `presence:list`       | Lists everyone who has been in the room, each once, and whether they're online now. A phone subscribes to it            |
| `presence:disconnect` | Counts a phone as gone at once, as its page hides or closes                                                             |

- **Keep the file's name and the functions' names.** The hook posts to `presence:disconnect` by that name as a page closes.
- **Show only the people `list` gives as online.** It keeps a row for everyone who has left, too.
- **Check what a function hands the component.** It checks nothing itself, as `checkHeartbeat` says.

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
- **Check who a phone says it is.** Anyone who knows a room's id can say they're in it under any id, and under as many ids as they like.
- **List more than 104 people in a room,** the component's default, which `list` doesn't raise. The count includes those who left, so enough made-up ids keep a later arrival off the list.
- **Hold a room over `MOST_ROOM_BYTES`,** which [`model/rooms.ts`](model/rooms.ts) sets. `push` refuses the update that would pass it.

Not built yet:

- **Limit how often it's called** ([#537](https://github.com/DetweilerRyan/split/issues/537)).
- **Delete old rooms.**
- **Forget who was in a room.** The component keeps a row for each person, and a list for any well-formed room id, made or not.
- **Stop a phone watching a room it has left.** One heartbeat gives a token that lists the room from then on.
- **Forget what was deleted.** Yjs drops a deleted value's content and keeps a marker for it.
- **Refuse bytes that aren't an update in Yjs's first encoding.** Its second encoding, and bytes after a whole update, are taken as an update that changes nothing.

## Testing

- [`model/rooms.test.ts`](model/rooms.test.ts) tests what the server decides, with no server.
- [`model/quoted.test.ts`](model/quoted.test.ts) tests how an error's message shows a value a caller chose.
- [`rooms.test.ts`](rooms.test.ts) and [`rooms.property.test.ts`](rooms.property.test.ts) run each function, as [Convex](../docs/engineering/convex.md#tests) says.
- [`presence.test.ts`](presence.test.ts) registers the presence component with its own test helper, and checks that our three functions reach it, what `list` returns, and what `heartbeat` refuses. The component has tests of its own.

## Changing this folder

The reasons for these rules are in [README.meta.md](README.meta.md). Read it only when changing or questioning one.
