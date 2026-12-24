# Convex functions

The server's copy of each room, on [Convex](https://docs.convex.dev/), and its list of the phones in each. A room is a [Yjs document](../docs/engineering/sync.md), which the server merges with what phones send and relays. It knows nothing of receipts, so a change to what a room holds needs no change here.

Its [unit tests](#testing-a-function) run each function on a mock of Convex. The [service tests](../docs/engineering/testing/service-testing.md) and the end-to-end tests deploy it to a local backend. [Deployment](../docs/engineering/deployment.md#convex) says where Vercel deploys it.

## The functions

A phone calls these through [`connectToConvex`](../src/sync/convexRoomServer.ts). A document, an update and a state vector cross as bytes, as Yjs encodes them.

| Function        | What it does                                                                                                                                                                                             |
| :-------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rooms:version` | Gives how many times the room's document has changed, and its state vector. A phone subscribes to it, and fetches when the count changes                                                                 |
| `rooms:missing` | Gives a phone what its document lacks, as one update, with everything deleted                                                                                                                            |
| `rooms:take`    | Merges an update a phone sends, in one transaction. One that changes nothing writes nothing                                                                                                              |
| `rooms:create`  | Makes a room holding an update, and fails when the room exists. The app's server calls it for a new receipt, with a pass it signs for itself                                                             |
| `here:list`     | Gives the asking phone's own row, then up to 100 others in the room now, with the id of the person on each and whether it's away. It gives a phone's id only to its own holder. A phone subscribes to it |
| `here:say`      | Puts a phone on that list, or keeps it there. It also takes off each phone quiet for 25 seconds, or away for 2 minutes. It refuses a phone when the list is full                                         |
| `here:away`     | Marks the asking holder's phone as away, as its page is hidden, and keeps it listed for 2 minutes more                                                                                                   |
| `here:leave`    | Takes the asking holder's phone off at once, as its page closes                                                                                                                                          |

Each fails for a phone without a pass that opens the room. [Room presence](../src/sync/roomPresence.readme.md) says how a phone uses the `here` ones, and [`yjsRoomSync.ts`](../src/sync/yjsRoomSync.ts) how it uses the `rooms` ones.

## Who may open a room

Anyone with a room's link, as before. A phone asks our own server, at `/api/room-pass`, for a pass to that one room. The server signs it, and limits how often each IP address asks. It issues the pass to an id it picks for the browser, and keeps in a cookie it signs, so no browser can ask as another. Convex checks it on every call.

- **A pass lasts an hour.** [`connectToConvex`](../src/sync/convexRoomServer.ts) gets the next one, and keeps asking while the phone is offline.
- **What it says is in [`roomPass.ts`](../src/domain/room/roomPass.ts),** which the server and Convex share.
- **[`auth.config.ts`](auth.config.ts) checks the signature, the issuer, the audience and the expiry.** `checkPass` in [`pass.ts`](pass.ts) checks the room.
- **[Deployment](../docs/engineering/deployment.md#setting-up-the-keys) says how to set up its keys.**

## Rules

- **Find a row on the list by its holder and phone together,** never by phone alone. `checkPass` gives the holder, from the pass. One holder lists at most 8, and a room [`MOST_PHONES_IN_A_ROOM`](../src/domain/room/roomList.ts).
- **Refuse a phone the list has no place for with `ConvexError(ROOM_IS_FULL)`,** which the phone tells from any other failure, to say the room is full. Refuse a browser's ninth with `BROWSER_HAS_TOO_MANY_PHONES`, which tells the phone the list is good without it.
- **Tell a phone of a change by `rev`, never by the state vector alone.** A deletion leaves a Yjs state vector as it was.
- **Write nothing for an update that changes nothing.** Every watching phone fetches when `rev` changes.
- **Refuse an update the document can't take whole,** with `UPDATE_IS_INCOMPLETE`. Yjs would hold back the part that depends on edits it lacks, and the server would store that part and send it to every phone for good.
- **Refuse with a `ConvexError` whatever a caller must tell apart,** carrying a code from [`roomRefusals.ts`](../src/domain/room/roomRefusals.ts) or [`roomList.ts`](../src/domain/room/roomList.ts). Convex hides every other error's text in production.
- **Put a function Convex runs by the clock in [`crons.ts`](crons.ts),** and make it internal, so no phone can call it.
- **Call `checkPass` first in every function a phone can call,** with the room's id it gave. Convex runs a function without a pass too.
  - **Then add the function to the service tests' `queries` or `mutations`,** which call each with bad passes.
- **Keep a changed function working for the app before it.** The Vercel build puts the functions live a moment before the app that calls them, as [Deployment](../docs/engineering/deployment.md#convex) says.
- **Name the table in each `ctx.db.get`, `patch`, `replace` and `delete`,** as in `ctx.db.patch('here', id, …)`. Convex's best practices say it will be required.
- **Import nothing from Convex's generated code.** `convex/_generated/` isn't committed, so a fresh checkout must type-check without it.
- **Use nothing of Node's in a function:** none of its modules, and none of its globals but `process.env`. Convex's runtime has the web's globals. `npm run lint` refuses the rest here, and refuses a Node module in each module outside this folder that a function loads. [`.oxlintrc.json`](../.oxlintrc.json) lists those, so add a module there when a function starts to load it.
  - **Where a function reads `process.env`,** disable `no-restricted-globals` on that line and say why, as [`auth.config.ts`](auth.config.ts) does.
- **Rename a function only with its name in `convexRoomServer.ts`,** which names each by text, and `rooms:create` in [`convexRoomHost.ts`](../app/api/mcp/_mcp-route/convexRoomHost.ts).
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
  - that it sends a watching phone each change;
  - that Yjs runs in its runtime.

## What it can't do yet

- **Tell who sends an update.** A pass shows that a phone has the room's link, not who holds the phone. So anyone with the link can read the room and write anything to it, as [Sync](../docs/engineering/sync.md#reading-the-document) expects.
- **Hold a room over [`MOST_ROOM_BYTES`](../src/domain/room/roomRefusals.ts),** 768 KiB. `take` refuses the update that would pass it, and phones keep their edits unsent.
- **Stop someone with the link filling a room to that limit,** after which nobody can add to it.
- **Limit what an update costs to merge.** A small update can be made slow for Yjs to apply, and the room then stays slow to load. Convex stops a mutation that runs past its time limit.
- **Give a phone more than 100 others on a room's list,** though the list holds 200.
- **Shrink a room.** Yjs keeps a marker for everything deleted, so a room only grows.
- **Delete old rooms.** Every room stays until deleted by hand.

## Changing this folder

The reasons are in [README.meta.md](README.meta.md). Read it only when changing or questioning a rule here.
