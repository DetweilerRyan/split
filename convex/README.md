# Convex functions

The server's copy of each room, on [Convex](https://docs.convex.dev/). It merges what phones send as a [shared document](../src/utils/sharedDocument.readme.md), with the same code the phones run, and relays it. It knows nothing of receipts, so a change to what a room holds needs no change here. It's a spike: no screen uses it.

Its [unit tests](#testing-a-function) run each function on a mock of Convex. The [service tests](../docs/engineering/testing/service-testing.md) deploy it to a local backend, and [each preview](../docs/engineering/deployment.md#convex-on-previews) to one of its own. Production has none.

## The functions

A phone calls these through [`connectToConvex`](../src/sync/convexRoomServer.ts). Versions and sync messages cross as JSON text.

| Function        | What it does                                                                                                                                                                                                                                                                |
| :-------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rooms:version` | Says which changes the server holds. A phone subscribes to it, and syncs when it changes                                                                                                                                                                                    |
| `rooms:message` | Gives a phone what it lacks: single changes, or the whole state when it's over 500 changes behind                                                                                                                                                                           |
| `rooms:take`    | Merges the changes a phone sends, in one transaction. It skips what it already has or can't read, any whole state, and any change under a phone id another browser's pass first used, and a message that names over 100 phones; only a room id that isn't one makes it fail |
| `here:list`     | Gives the asking phone's own row, then up to 100 others in the room now, with the id of the person on each and whether it's away. It gives a phone's id only to its own holder. A phone subscribes to it                                                                    |
| `here:say`      | Puts a phone on that list, or keeps it there. It also takes off each phone quiet for 25 seconds, or away for 2 minutes                                                                                                                                                      |
| `here:away`     | Marks the asking holder's phone as away, as its page is hidden, and keeps it listed for 2 minutes more                                                                                                                                                                      |
| `here:leave`    | Takes the asking holder's phone off at once, as its page closes                                                                                                                                                                                                             |

Each fails for a phone without a pass that opens the room. [Room presence](../src/sync/roomPresence.readme.md) says how a phone uses the `here` ones.

## Who may open a room

Anyone with a room's link, as before. A phone asks our own server, at `/api/room-pass`, for a pass to that one room. The server signs it, and limits how often each IP address asks. It issues the pass to an id it picks for the browser, and keeps in a cookie it signs, so no browser can ask as another. Convex checks it on every call.

- **A pass lasts an hour.** [`connectToConvex`](../src/sync/convexRoomServer.ts) gets the next one, and keeps asking while the phone is offline.
- **What it says is in [`roomPass.ts`](../src/domain/room/roomPass.ts),** which the server and Convex share.
- **[`auth.config.ts`](auth.config.ts) checks the signature, the issuer, the audience and the expiry.** `checkPass` in [`pass.ts`](pass.ts) checks the room.
- **[Deployment](../docs/engineering/deployment.md#setting-up-the-keys) says how to set up its keys.**

## Rules

- **Find a row on the list by its holder and phone together,** never by phone alone. `checkPass` gives the holder, from the pass. One holder lists at most 8, and a room 200.
- **Store each change with its holder.** It's stored as parsed and written out again, not as the sender's text. `rooms:take` skips a change under a phone id another holder first used. A later check of who wrote what, such as a signature, must be worked out over that form.
- **Put a function Convex runs by the clock in [`crons.ts`](crons.ts),** and make it internal, so no phone can call it.
- **Call `checkPass` first in every function a phone can call,** with the room's id it gave. Convex runs a function without a pass too.
  - **Then add the function to the service tests' `queries` or `mutations`,** which call each with bad passes.
- **Deploy the functions before the app,** so the server can read what new phones send. An older server ignores what it can't read, and phones send it again once it's updated. That happens only with a new kind of write or a new stored format.
- **Name the table in each `ctx.db.get`, `patch`, `replace` and `delete`,** as in `ctx.db.patch('here', id, …)`. Convex's best practices say it will be required.
- **Store states and changes as JSON text, each through `storable`,** which writes a date or a URL as JSON can hold it. Convex refuses some field names, and an item's id may be any text.
- **Import nothing from Convex's generated code.** `convex/_generated/` isn't committed, so a fresh checkout must type-check without it.
- **Use nothing of Node's in a function:** none of its modules, and none of its globals but `process.env`. Convex's runtime has the web's globals. `npm run lint` refuses the rest here, and refuses a Node module in each module outside this folder that a function loads. [`.oxlintrc.json`](../.oxlintrc.json) lists those, so add a module there when a function starts to load it.
  - **Where a function reads `process.env`,** disable `no-restricted-globals` on that line and say why, as [`auth.config.ts`](auth.config.ts) does.
- **Rename a function only with its name in `convexRoomServer.ts`,** which names each by text.
- **Never commit a deployment's key or URL.** Follow [Sandbox secrets](../docs/sandbox/secrets.md).

## Testing a function

- **Test a function's rules in a unit test beside it,** `<module>.test.ts`, on the backend [`schema.testing.ts`](schema.testing.ts) gives. It's [convex-test](https://docs.convex.dev/testing/convex-test)'s mock of Convex, holding this folder's functions and tables.
- **Start the test file with `// @vitest-environment edge-runtime`,** as Convex's documentation asks.
- **Take the time as an argument,** as `hereFunctions` does, and never read the clock in a handler. A test moves the backend's clock with `advance`.
- **Write each handler as a named function.** [oxCrap](../docs/engineering/testing/crap-testing-practices.md) scores a named function on its own.
- **Say who calls with `as`,** which gives a browser with a pass for a room. The mock checks no pass's signature.
- **Keep to the [service tests](../docs/engineering/testing/service-testing.md) what only Convex shows:**
  - that it checks a pass;
  - that it runs these functions as deployed;
  - that those read its own clock;
  - that it sends a watching phone each change.

## What it can't do yet

- **Tell who sends a change.** A pass shows that a phone has the room's link, not who holds the phone. So anyone with the link can read the room, and write under any phone id no other browser has used. They can't write under one that has sent a change.
- **Hold a room over 1 MiB.** Convex refuses a larger document, so `take` fails, and phones keep the change unsent. Forty people who each claim all of 200 items come close.
- **Write to a room that's slow to load.** Each write loads the whole room, and Convex gives it 1 second. Someone with the link can fill a room with dates and URLs until loading takes longer, at about the size above. [#506](https://github.com/DetweilerRyan/split/issues/506) is to make a write cost what its change does.
- **Delete old rooms.** Every room stays until deleted by hand.

## Changing this folder

The reasons are in [README.meta.md](README.meta.md). Read it only when changing or questioning a rule here.
