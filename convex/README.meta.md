# Why the data service is this way

## Who may call it

- **A room's id is all a caller needs.** It's a random UUID that only the room's link carries, so knowing it is having the link.
  - **Option not taken: a pass our server signs for each room,** which Convex checks as a JWT. [#531](https://github.com/DetweilerRyan/split/pull/531) built it, as read on 2026-12-24: a route, a cookie, a keeper on the phone and a key pair in each of two services, about 820 lines. The route gave a pass to anyone who named a room, so a pass proved only what the id proves.
  - **Cost:** nothing limits how often a caller calls. A pass didn't either: one allowed any number of calls for an hour.
  - **Reopen when:** rooms need to tell people apart, or a caller abuses the functions. Convex's `@convex-dev/rate-limiter` limits calls from inside a function.

## Who's in a room

- **Convex's presence component keeps the list.** Convex's guide named it for a list of who's online when read on 2026-12-24, and Convex's team maintains it.
  - **Option not taken: tables and functions of our own.** [#531](https://github.com/DetweilerRyan/split/pull/531) had them on 2026-12-24, in about 600 lines with their client: heartbeats, a sweep of quiet phones, a cap for each browser and a room limit. It lost as code to keep that the component's maintainers keep for us.
  - **Option not taken: Yjs's awareness,** which Liveblocks carried. It needs a transport of our own over Convex, which is most of what #531 wrote.
  - **Cost:** a person is counted by the id their phone gives, which nothing checks. The component's limits are its own: 104 people listed unless a caller asks for more, which `list` doesn't, and a person counted offline after two and a half intervals.
  - **Reopen when:** the list must hold more than the component can, or must be trusted.
- **No limit on how many may be in a room.** The component has none of its own to enforce.
- **`heartbeat` checks its arguments, where the component's README passes them straight on.** The component (0.4.1, read on 2026-12-24) checks none. An interval of `Infinity` or `NaN` made its one worker throw about once a minute for good on `convex-test` that day, and a person in another room then took 32 to 57 seconds to go offline, where 25 is right.
  - **Cost:** a phone can't choose an interval outside 1 to 60 seconds, or an id over 300 characters. On 2026-12-29 a person's id was 53 characters, and a browser's anonymous id 59.
  - **Not tested:** that the interval given is the one the component uses. Seeing a person go offline needs Vitest's fake timers, which the repository's lint refuses.

## The room's document

- **The server loads the document to merge an update,** with Yjs itself, where it could join the bytes with `Y.mergeUpdates`. Loaded, Yjs says whether an update changed anything and whether it held any of it back, and drops the content of what was deleted.
  - **Cost:** each write loads the whole room. Convex gives a function 1 second, by its limits page read on 2026-12-24. A push of a whole 750 KiB room took 230 to 310 ms on `convex-test` that day, and nothing has timed one on Convex itself.
- **A phone is sent the whole document on each change,** from one subscription. Convex sends a changed query's whole result, never a difference: its wire message carries the new value, read in convex 1.52.0 on 2026-12-30.
  - **Measured on 2026-12-30,** with the server's own merge. Once everyone had claimed, a room of 8 items and 3 people was 2.3 KB, one of 25 items and 6 people 8.3 KB, and one of 60 items and 12 people 28 KB. 500 more taps on claims took them to 7, 19 and 35 KB, since Yjs keeps a marker for each claim undone. One tap, sent as an update, was about 80 bytes.
  - **Option not taken: a number to watch, and a second query that gives a phone only what it lacks,** which Yjs's `diffUpdate` works out from the stored bytes without loading them, in 0.2 ms on a 19 KB room that day. Convex's ProseMirror component watches a number this way. Every answer carries the room's whole list of deletions, and each change costs each phone a second call. #531 had a form of it on 2026-12-24, in about twice the code here and on the phone.
  - **Option not taken: a row for each change and a snapshot,** with phones asking for the rows after a sequence number, as the `y-convex` package does (version 2.1.0, one author, read on 2026-12-30). A write then costs what the change does. It needs the rows folded into the snapshot from time to time, and a rule for a phone whose place is older than the snapshot.
  - **Why neither:** both are written against Yjs's update format, and Yjs is to be replaced by a CRDT of the project's own, where each change has an identity and a phone can say exactly which it holds. Sending a phone only what it lacks is to be designed once, for that, since either option here would be rewritten then.
  - **Cost:** bandwidth that grows with the room and the number of phones watching: in the middle room above, about 8 KB to each of six phones for one tap.
  - **Reopen when:** a real receipt's room is measured at over about 100 KiB, where a phone on a slow connection would wait a second or more for each change, or Yjs is to stay.
- **A room is held to `MOST_ROOM_BYTES` by a check of ours,** under the 1 MiB Convex takes in one row (its limits page, read on 2026-12-24), so the refusal carries a code a caller can read.
  - **Cost:** anyone with the link can fill a room to the limit. Nobody can add to it until enough is deleted, and a deletion's own marker can be refused in a room at the limit, as a review found on 2026-12-29.
- **`push` makes a room that isn't there,** so a phone's first edit to a room it holds, and the server doesn't, is kept. A phone can hold such a room from before the server did, or from a time the server lost it.
  - **Option not taken: refusing a push to an id no room has.** That phone's edits would then never leave it.
  - **Cost:** anyone can make rooms, each up to the size limit, with no limit on how many.
- **`create` is apart from `push`,** so a new receipt is never merged into a room that exists.
- **What the server decides gives its answer as a value,** where it could throw Convex's error, so `model/rooms.ts` has no Convex in it and is read and tested without it. [Convex](../docs/engineering/convex.meta.md#writing-a-function) has why it's in `model/`.
  - **Cost:** a step in `rooms.ts` that turns a refusal into Convex's error.
- **The codes a refusal carries are beside the code that gives them.** No phone or route reads one on 2026-12-29.
  - **Reopen when:** a caller outside this folder reads a code. `src/` can't import this folder, so the codes move to where both can reach them.
- **A malformed room id throws a plain error, with no code.** The app sends only ids it made, so no caller needs to tell it from another failure.
- **A forged update can make the server discard a phone's later edits, and bytes in Yjs's second encoding count as no change.** Both follow from taking any bytes Yjs accepts. A review showed each on 2026-12-29: one forged struct of 38 bytes, and `encodeStateAsUpdateV2`'s output.
  - **Option not taken: checks of our own on an update's structure.** They would need Yjs's internals, and anyone with the link can already write anything.
  - **Reopen when:** a caller of ours sends the second encoding, or rooms tell callers apart.
