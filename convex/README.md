# Convex functions

The server's copy of each room, on [Convex](https://docs.convex.dev/). It merges what phones send with [`roomChanges.ts`](../src/domain/room/roomChanges.readme.md), the same code the phones run, and relays it. It's a spike: no screen uses it, and nothing deploys it but the [service tests](../docs/engineering/testing/service-testing.md).

## The functions

A phone calls these through [`connectToConvex`](../src/sync/convexRoomServer.ts). Versions and sync messages cross as JSON text.

| Function        | What it does                                                                                                                           |
| :-------------- | :------------------------------------------------------------------------------------------------------------------------------------- |
| `rooms:version` | Says which changes the server holds. A phone subscribes to it, and syncs when it changes                                               |
| `rooms:message` | Gives a phone what it lacks: single changes, or the whole room when it's over 500 changes behind or the server lacks them one by one   |
| `rooms:take`    | Merges what a phone sends, in one transaction. It skips what it already has or can't read; only a room id that isn't one makes it fail |

## Rules

- **Deploy the functions before the app,** so the server can read what new phones send. An older server still passes on a single change it can't read, but it ignores a whole room in a newer format.
- **Store rooms and changes as JSON text.** Convex refuses some field names, and an item's id may be any text.
- **Import nothing from Convex's generated code.** `convex/_generated/` isn't committed, so a fresh checkout must type-check without it.
- **Rename a function only with its name in `convexRoomServer.ts`,** which names each by text.
- **Never commit a deployment's key or URL.** Follow [Sandbox secrets](../docs/sandbox/secrets.md).

## What it can't do yet

- **Tell who sends a change.** Anyone with a room's id can read it, and write under any phone's id.
- **Hold a room over 1 MiB.** Convex refuses a larger document, so `take` fails, and phones keep the change unsent.
- **Delete old rooms.** Every room stays until deleted by hand.

## Changing this folder

The reasons are in [README.meta.md](README.meta.md). Read it only when changing or questioning a rule here.
