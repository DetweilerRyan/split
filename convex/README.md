# The data service

The service that keeps the app's data and sends each change to every phone as it happens. Today it keeps two things: the server's copy of each room, and who's in it now.

A room is a [Yjs document](../docs/engineering/sync.md), which the server merges with what phones send. The server knows nothing of receipts, so a change to what a room holds needs no change here.

It runs on [Convex](https://docs.convex.dev/), and this folder is Convex's: its functions, its tables and the code Convex generates. [Convex](../docs/engineering/convex.md) has the rules for writing any of it.

A phone reaches it through Convex's client, which [the room's composition root](../app/r/[room]/_room-view/RoomView.root.tsx) binds to [`roomDocSync.ts`](../src/sync/roomDocSync.ts) and to the presence component's `usePresence` hook. The MCP tool makes a room through [`convexRoomHost.ts`](../app/api/_convex/convexRoomHost.ts).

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
- **Check what's the app's before the component gets it,** with [`model/presence.ts`](model/presence.ts). The component checks nothing itself.

A heartbeat's four arguments, and whose each is:

| Argument    | Whose           | What it is                                                                    | Checked by                         |
| :---------- | :-------------- | :---------------------------------------------------------------------------- | :--------------------------------- |
| `roomId`    | The app's       | The room's id                                                                 | The domain's `roomIdSchema`        |
| `userId`    | The app's       | A person's id, or a browser's `SessionUserId` until its person joins          | The domain's schemas for those two |
| `interval`  | The app's       | How often the phone will say it's here: 10 seconds, the only one the app uses | `HEARTBEAT_MS`                     |
| `sessionId` | The component's | An opaque key. Its hook makes one for each open view of a room                | Its length only, by `MOST_KEY`     |

- **Treat `sessionId` as the component's opaque key.** Pass it on as it came. Don't read it or check its form: the hook chooses what it holds, and may change it in any version. The component uses it only to tell a person's phones and tabs apart. Only its length is limited, so that very long keys can't stop the component.
- **Don't take `sessionId` for the domain's `SessionUserId`.** That is a browser's own id, and arrives as `userId`.

## Rules

- **Keep what the server decides in `model/`, and what stores it in the function,** as [Convex](../docs/engineering/convex.md#writing-a-function) says.
- **Check a room id with the domain's `parseRoomId` or `roomIdSchema` before writing under it.**
- **Answer a refusal with one of `model/rooms.ts`'s codes,** so a caller can tell which.
- **Refuse an update the document can't take whole,** with `UPDATE_IS_INCOMPLETE`. Yjs would hold back the part that depends on edits it lacks. The server would then store that part, and send it to every phone for good.

## What it doesn't do

By decision, with the reason in [the sidecar](README.meta.md):

- **Tell who calls it.** Anyone who knows a room's id can read the room and write anything to it. That includes a forged update that makes the server discard one phone's later edits while answering that it took them.
- **Limit who makes a room.**
- **Send a phone only what it lacks.** Each change sends every watching phone the whole document.
- **Check who a phone says it is.** Anyone who knows a room's id can say they're in it under any well-formed id, and under as many as they like.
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
- [`model/presence.test.ts`](model/presence.test.ts) tests which heartbeats are the app's, and what each refusal says.
- [`rooms.test.ts`](rooms.test.ts) and [`rooms.property.test.ts`](rooms.property.test.ts) run each function, as [Convex](../docs/engineering/convex.md#tests) says.
- [`presence.test.ts`](presence.test.ts) registers the presence component with its own test helper, and checks that our three functions reach it, what `list` returns, that `heartbeat` checks what's the app's, that the component's key goes through as it came, and that a quiet phone is gone after 25 seconds. The component has tests of its own.

## Changing this folder

The reasons for these rules are in [README.meta.md](README.meta.md). Read it only when changing or questioning one.
