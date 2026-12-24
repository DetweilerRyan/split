# Convex functions

The server's copy of each room, on [Convex](https://docs.convex.dev/). A room is a [Yjs document](../docs/engineering/sync.md), which the server merges with what phones send. It knows nothing of receipts, so a change to what a room holds needs no change here.

Nothing in the app calls these yet.

## The functions

A document and an update cross as bytes, as Yjs encodes them.

| Function       | What it does                                                                                                                              |
| :------------- | :---------------------------------------------------------------------------------------------------------------------------------------- |
| `rooms:get`    | Gives the room's whole document, or null for a room nothing was written to. A phone subscribes to it, and is sent it again on each change |
| `rooms:push`   | Merges an update a phone sends. One that changes nothing writes nothing                                                                   |
| `rooms:create` | Makes a room holding an update, and fails when the room exists                                                                            |

## Rules

- **Read [`what-to-use-when.md`](../node_modules/convex/docs/what-to-use-when.md) before writing a function, a table or a client for one.** It's Convex's own list of what its packages already do, for the version installed.
- **Call a function through the generated `api`,** from `convex/_generated/api`.
  - Wrong: `makeFunctionReference('rooms:push')`, which names it as text and loses its types.
- **Commit `convex/_generated/`,** as Convex writes it.
  - Wrong: listing it in `.gitignore`, which leaves a fresh checkout unable to type-check.
- **Run `npm run convex:codegen` after adding, removing or renaming a file in `convex/`, or updating `convex`.** It runs Convex's own backend on this machine, with no account, and writes the generated code again. It unsets `TZ`, which the sandbox sets and that backend won't start with.
- **Check a room id with `parseRoomId` before writing under it.**
- **Refuse with a `ConvexError` whatever a caller must tell apart,** carrying a code from [`roomRefusals.ts`](../src/domain/room/roomRefusals.ts). Convex hides every other error's text in production.
- **Refuse an update the document can't take whole,** with `UPDATE_IS_INCOMPLETE`. Yjs would hold back the part that depends on edits it lacks, and the server would store that part and send it to every phone for good.

## What it can't do yet

- **Tell who calls it.** Anyone who knows a room's id can read the room and write anything to it, as [Sync](../docs/engineering/sync.md#reading-the-document) expects of anyone with the link.
- **Limit who makes a room.** Writing to an id no room has makes the room, as opening a link to one does today.
- **Limit how often it's called.**
- **Hold a room over [`MOST_ROOM_BYTES`](../src/domain/room/roomRefusals.ts),** 768 KiB. `push` refuses the update that would pass it.
- **Send a phone only what it lacks.** Each change sends every watching phone the whole document.
- **Forget what was deleted.** Yjs drops a deleted value's content and keeps a marker for it.
- **Delete old rooms.**

## Testing a function

[`rooms.test.ts`](rooms.test.ts) runs each function on [`convex-test`](https://docs.convex.dev/testing/convex-test), Convex's mock of its backend, as that page shows. It runs no real backend, so it doesn't show that a function deploys.

## Changing this folder

The reasons for these rules are in [README.meta.md](README.meta.md). Read it only when changing or questioning one.
