# Convex functions

The server's copy of each room, on [Convex](https://docs.convex.dev/), and who's in it now. A room is a [Yjs document](../docs/engineering/sync.md), which the server merges with what phones send. It knows nothing of receipts, so a change to what a room holds needs no change here.

A phone reaches them through Convex's client, which [the room's composition root](../app/r/[room]/_room-view/RoomView.root.tsx) binds to [`roomDocSync.ts`](../src/sync/roomDocSync.ts) and to the presence component's `usePresence` hook. The MCP tool makes a room through [`convexRoomHost.ts`](../app/api/_convex/convexRoomHost.ts).

## The functions

A document and an update cross as bytes, as Yjs encodes them.

| Function       | What it does                                                                                                                              |
| :------------- | :---------------------------------------------------------------------------------------------------------------------------------------- |
| `rooms:get`    | Gives the room's whole document, or null for a room nothing was written to. A phone subscribes to it, and is sent it again on each change |
| `rooms:push`   | Merges an update a phone sends. One that changes nothing writes nothing                                                                   |
| `rooms:create` | Makes a room holding an update, and fails when the room exists                                                                            |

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

[Convex](../docs/engineering/convex.md) has the rules for any Convex code, starting with Convex's own guides. These are this folder's:

- **Check a room id with `parseRoomId` before writing under it.**
- **Carry a code from [`roomRefusals.ts`](../src/domain/room/roomRefusals.ts) in each `ConvexError`.**
- **Refuse an update the document can't take whole,** with `UPDATE_IS_INCOMPLETE`. Yjs would hold back the part that depends on edits it lacks, and the server would store that part and send it to every phone for good.

## What it can't do yet

- **Tell who calls it.** Anyone who knows a room's id can read the room and write anything to it, as [Sync](../docs/engineering/sync.md#reading-the-document) expects of anyone with the link.
- **Check who a phone says it is.** Anyone who knows a room's id can say they're in it under any id, and under as many ids as they like.
- **List more than 104 people in a room,** the component's own limit, which counts those who left. Enough made-up ids keep a later arrival off the list.
- **Forget who was in a room.** The component keeps a row for each person, and a list for any well-formed room id, made or not.
- **Stop a phone watching a room it has left.** One heartbeat gives a token that lists the room from then on.
- **Limit who makes a room.** Writing to an id no room has makes the room, as opening a link to one does today.
- **Limit how often it's called.**
- **Hold a room over [`MOST_ROOM_BYTES`](../src/domain/room/roomRefusals.ts),** 768 KiB. `push` refuses the update that would pass it.
- **Send a phone only what it lacks.** Each change sends every watching phone the whole document.
- **Forget what was deleted.** Yjs drops a deleted value's content and keeps a marker for it.
- **Delete old rooms.**

## Testing a function

[`rooms.test.ts`](rooms.test.ts) runs each function on `convex-test`, as [Convex](../docs/engineering/convex.md#tests) says.

[`presence.test.ts`](presence.test.ts) registers the presence component with its own test helper, and checks only that our three functions reach it. The component has tests of its own.

## Changing this folder

The reasons for these rules are in [README.meta.md](README.meta.md). Read it only when changing or questioning one.
