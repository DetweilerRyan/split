# Room presence

[`roomPresence.ts`](roomPresence.ts) keeps a phone on a Convex room's list of who's here, and keeps its connection alive. It's a spike, and no screen uses it yet.

## How to use it

```ts
const presence = joinRoomPresence(
  { phone, person: savedPerson },
  { server, page: window, scheduler, onError: reportError },
);
presence.as(person); // once they've joined
server.watchHere(phone, (here) => show(peopleOn(here)), reportError);
presence.stop(); // as the room closes, before `server.close()`
```

- **`phone`** is the id the room's copy was opened with, from `sharedRoomIds`.
- **`server`** comes from `connectToConvex`, whose `socket` is `createDroppableSocket(window)`.
- **Show nobody while `peopleOn` gives null.** The list may then hold phones that left long ago.
- **Show `unnamed` phones as someone who hasn't joined.**
- **`stop` takes the phone off once the server has answered what it last said,** or after a second without that answer. A page that closes can't wait, so its phone may stay listed for 18 s.

## How a phone stays connected

A connection can die without either end knowing, as when a phone moves from Wi-Fi to mobile data. Asking something and waiting for an answer is the only sure test.

| What happens                                           | What the phone does                                              |
| :----------------------------------------------------- | :--------------------------------------------------------------- |
| Every 5 s                                              | Says it's here, which checks the connection                      |
| Nothing comes for 3 s while a request waits            | Drops the connection and opens another. The 3 s doubles, to 30 s |
| Answers are slow, or the connection was slow to open   | Waits twice as long as the slowest of the last four, up to 30 s  |
| A connection is opening                                | Gives it 10 s, or 3 s once the phone says its network changed    |
| It has no pass, and is waiting for one                 | Drops nothing for silence. It asks again after 10 s unanswered   |
| The page has been hidden for 2 minutes                 | Stops saying it's here, so the server takes it off 18 s later    |
| Someone touches the page                               | Checks, unless it did within 2 s                                 |
| The kind of network changes (not Safari)               | Checks                                                           |
| The page shows again                                   | Checks, or opens a connection when there's none and none opening |
| The phone comes back online                            | Opens another connection                                         |
| A connection opens with no pass, or one that has ended | Holds it until there's a pass                                    |
| The page closes                                        | Takes itself off the list                                        |

## Its parts

- [`hereKeeper.ts`](hereKeeper.ts) says the phone is here, one request at a time.
- [`silenceWatch.ts`](silenceWatch.ts) notices requests that go unanswered.
- [`phoneSignals.ts`](phoneSignals.ts) follows what the browser says about the phone.
- [`droppableSocket.ts`](droppableSocket.ts) drops a connection and has Convex's client open another.
- [`convex/here.ts`](../../convex/here.ts) is the server's side.

## Changing it

- **Keep `GONE_AFTER_MS` in `convex/here.ts` over three times `SAY_EVERY_MS` in `hereKeeper.ts`,** so one lost message takes nobody off.
- **Each wait is up to a fifth longer than the tables say,** so phones cut off together don't come back together.
- **Never call `hurry` for a tap.** Each call starts the 3 s over, so tapping would keep a dead connection.
- **Try a change on two real phones.** Browsers under test say they're online when a phone wouldn't.
- **Run the service tests after any change to how these parts are joined.** They kill and slow real connections to a local backend. The unit tests use fakes, and pass with the parts unjoined.

## What it doesn't do

- **Stop someone with the room's link filling the list.** One holder lists at most 8 phones. But a program that sends no cookie is a new holder each time it asks, and our server gives one IP address 30 passes a minute. A phone always sees itself, but may miss others past the first 100.
- **Say who a person is.** A phone says which person it is, and nothing checks it.

The reasons and measurements are in [roomPresence.meta.md](roomPresence.meta.md). Read it only when changing or questioning this module.
