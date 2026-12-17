# Room presence

[`roomPresence.ts`](roomPresence.ts) keeps a phone on a Convex room's list of who's here, and keeps its connection alive. It's a spike, and no screen uses it yet.

## How to use it

```ts
const presence = joinRoomPresence(
  { phone, person: savedPerson },
  { server, page: window, scheduler, onError: reportError },
);
presence.as(person); // once they've joined
server.watchHere((here) => show(peopleOn(here, phone)), reportError);
presence.stop(); // as the room closes, before `server.close()`
```

- **`phone`** is the id the room's copy was opened with, from `sharedRoomIds`.
- **`server`** comes from `connectToConvex`, whose `socket` is `createDroppableSocket(window)`.
- **Show nobody while `peopleOn` gives null.** The list may then hold phones that left long ago.
- **Show `unnamed` phones as someone who hasn't joined.**

## How a phone stays connected

A connection can die without either end knowing, as when a phone moves from Wi-Fi to mobile data. Asking something and waiting for an answer is the only sure test.

| What happens                              | What the phone does                                              |
| :---------------------------------------- | :--------------------------------------------------------------- |
| Every 5 s                                 | Says it's here, which checks the connection                      |
| A request goes 3 s without an answer      | Drops the connection and opens another. The 3 s doubles, to 30 s |
| Someone touches the page                  | Checks, unless it did within 2 s                                 |
| The kind of network changes (not Safari)  | Checks                                                           |
| The page shows again                      | Checks, or opens a connection when there's none                  |
| The phone comes back online               | Opens another connection                                         |
| A connection opens and the pass has ended | Holds it until there's a new pass                                |
| The page closes                           | Takes itself off the list                                        |

## Its parts

- [`hereKeeper.ts`](hereKeeper.ts) says the phone is here, one request at a time.
- [`silenceWatch.ts`](silenceWatch.ts) notices requests that go unanswered.
- [`phoneSignals.ts`](phoneSignals.ts) follows what the browser says about the phone.
- [`droppableSocket.ts`](droppableSocket.ts) drops a connection and has Convex's client open another.
- [`convex/here.ts`](../../convex/here.ts) is the server's side.

## Changing it

- **Keep `GONE_AFTER_MS` in `convex/here.ts` over three times `SAY_EVERY_MS` in `hereKeeper.ts`,** so one lost message takes nobody off.
- **Never call `hurry` for a tap.** Each call starts the 3 s over, so tapping would keep a dead connection.
- **Try a change on two real phones.** Browsers under test say they're online when a phone wouldn't.

The reasons and measurements are in [roomPresence.meta.md](roomPresence.meta.md). Read it only when changing or questioning this module.
