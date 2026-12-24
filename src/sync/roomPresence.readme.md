# Room presence

[`roomPresence.ts`](roomPresence.ts) keeps a phone on a Convex room's list of who's here, and keeps its connection alive. [`yjsProvider.ts`](yjsProvider.ts) joins it for each room it opens.

## How to use it

```ts
const presence = joinRoomPresence(
  { phone, person: savedPerson },
  { server, page: window, scheduler, onError: reportError },
);
presence.as(person); // once they've joined
server.watchHere(phone, (here) => show(here), reportError);
presence.stop(); // as the room closes, before `server.close()`
```

- **`phone`** is an id made for the list alone, such as a new UUID, of at most 64 characters. The list gives a phone's id only to its own browser.
- **`server`** comes from `connectToConvex`, whose `socket` is `createDroppableSocket(window)`.
- **Show nobody until the list holds the phone's own row,** the one with `mine`. Until then it may hold phones that left long ago.
- **Show each person once,** however many rows name them. A reloaded page is a new phone, and its old row may stay for 25 seconds.
- **A row with `away` is a phone whose page is hidden,** as when it's locked. The server takes it off after 2 minutes of that. [`yjsProvider.ts`](yjsProvider.ts) shows such a person as here.
- **Ask for passes with `requestRoomToken`,** giving it `signal`, and `last` in the header [`LAST_PASS_HEADER`](../domain/room/roomPass.ts) when it isn't null. `newAbort` is `() => new AbortController()`.
- **`stop` takes the phone off once the server has answered what it last said,** or after a second without that answer. A page that closes can't wait, so its phone may stay listed for 25 s, or for 2 minutes if it was hidden first.

## How a phone stays connected

A connection can die without either end knowing, as when a phone moves from Wi-Fi to mobile data. Asking something and waiting for an answer is the only sure test.

| What happens                                           | What the phone does                                                                                    |
| :----------------------------------------------------- | :----------------------------------------------------------------------------------------------------- |
| Every 10 s                                             | Says it's here, which checks the connection                                                            |
| Nothing comes for 3 s while a request waits            | Drops the connection and opens another. The 3 s doubles, to 30 s                                       |
| Answers are slow, or the connection was slow to open   | Waits twice as long as the slowest of the last four, up to 30 s                                        |
| A connection is opening                                | Gives it 10 s, or 3 s once the phone says its network changed                                          |
| It has no pass, and is waiting for one                 | Drops nothing for silence. It ends a request unanswered for 10 s, and asks again                       |
| The page is hidden                                     | Says once that it's away, then nothing until the page shows. The server lists it as away for 2 minutes |
| Someone touches the page                               | Checks, unless it did within 2 s                                                                       |
| The kind of network changes (not Safari)               | Checks                                                                                                 |
| The page shows again                                   | Checks, or opens a connection when there's none and none opening                                       |
| The phone comes back online                            | Opens another connection                                                                               |
| A connection opens with no pass, or one that has ended | Holds it until there's a pass                                                                          |
| The page closes                                        | Takes itself off the list                                                                              |

## Its parts

- [`hereKeeper.ts`](hereKeeper.ts) says the phone is here, one request at a time.
- [`silenceWatch.ts`](silenceWatch.ts) notices requests that go unanswered.
- [`phoneSignals.ts`](phoneSignals.ts) follows what the browser says about the phone.
- [`droppableSocket.ts`](droppableSocket.ts) drops a connection and has Convex's client open another.
- [`convex/here.ts`](../../convex/here.ts) is the server's side.

## Changing it

- **Keep `GONE_AFTER_MS` in `convex/here.ts` over twice `SAY_EVERY_MS` in `hereKeeper.ts`,** so one lost message takes nobody off.
- **Never have a hidden page say it's here on a timer.** A phone's browser stops a hidden page within seconds, so the server keeps the time. A page that's hidden says it's here once, when it opens or says who it is, and then that it's away. Read `document.hidden` before taking any event as the page showing.
- **Look at Convex's issues the sidecar lists before changing a workaround,** and take one out when its issue is fixed.
- **Each wait is up to a fifth longer than the tables say,** so phones cut off together don't come back together.
- **Never call `hurry` for a tap.** Each call starts the 3 s over, so tapping would keep a dead connection.
- **Try a change on two real phones.** Browsers under test say they're online when a phone wouldn't.
- **Run the service tests after any change to how these parts are joined.** They kill and slow real connections to a local backend. The unit tests use fakes, and pass with the parts unjoined.

## What it doesn't do

- **Stop someone with the room's link filling the list.** One holder lists at most 8 phones. But a program that sends no cookie is a new holder each time it asks, and our server gives one IP address 30 passes a minute. A room holds at most 200 phones, so a full one puts nobody new on its list. A phone on it always sees itself, but may miss others past the first 100.
- **Notice a dead connection from a hidden page.** It says nothing while hidden, and checks as soon as it shows.
- **Say who a person is.** A phone says which person it is, and nothing checks it.

The reasons and measurements are in [roomPresence.meta.md](roomPresence.meta.md). Read it only when changing or questioning this module.
