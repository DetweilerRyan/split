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
  - **Cost:** a person is counted by the id their phone gives. Its form is checked, and whether it's theirs isn't. The component's limits are its own: 104 people listed unless a caller asks for more, which `list` doesn't, and a person counted offline after two and a half intervals.
  - **Reopen when:** the list must hold more than the component can, or must be trusted.
- **No limit on how many may be in a room.** The component has none of its own to enforce.
- **`heartbeat` checks what's the app's, where the component's README passes every argument straight on.** The component (0.4.1, read on 2026-12-24) checks none.
  - **Each check is a schema from `src/domain/`,** so a rule for an id is written once. Until 2026-12-30 the function had rules of its own, a 300-character limit on ids and an interval of 1 to 60 seconds, which no other code shared.
  - **The interval is the one the app uses, and no other.** An interval of `Infinity` or `NaN` made the component's one worker throw about once a minute for good on `convex-test` on 2026-12-24, and a person in another room then took 32 to 57 seconds to go offline, where 25 is right.
    - **Cost:** the app's hook and `HEARTBEAT_MS` must agree. The hook's default was 10 seconds in 0.4.1. If they differ every heartbeat is refused, which the end-to-end tests show once the app uses the hook.
- **`sessionId` is passed on unread, as the component's opaque key.** Its hook makes it, as `JSON.stringify` of a random UUID, the room and the user in 0.4.1, and the app can't supply its own.
  - **Option not taken: a schema for that JSON,** which would check the ids inside it too. It would state a format the hook keeps private, so an upgrade could have every heartbeat refused. The room and the user arrive as arguments of their own, and are checked there.
  - **Option not taken: a hook of our own, sending an id the domain defines.** It means owning the heartbeat timer, the pause while a tab is hidden and the sign-off as a page closes, which the component's hook does in 213 lines.
  - **Its length is limited, to `MOST_KEY`,** though it's the component's. The component's worker reads 64 stored keys at once to find the phones that went quiet (0.4.1, read on 2026-12-30), and Convex lets a function read 16 MiB, by its limits page that day. About 17 keys near the 1 MiB a row takes would stop the worker, and nobody in any room would go offline again.
    - **Cost:** a hook whose key grew past the limit would have every heartbeat refused. It was 156 characters at most in 0.4.1.
  - **Reopen when:** the app needs to tell one open view of a room from another itself.
- **A phone uses the component's `usePresence` hook,** in the room's composition root, which copies who's online into the room's store.
  - **Option not taken: a module of ours calling the same three functions,** outside React, where the rest of the room's connection lives. One was written, 99 lines, and reviewed on 2026-12-24. It kept heartbeating on a hidden page, showed a returning phone as offline for up to an interval, swallowed every error, and kept a session token the component had replaced. The hook does each of those right.
  - **Cost:** the hook reads the browser's timers itself, so only the end-to-end tests run it. It needs an id before a person joins, so a phone is listed under its browser's anonymous id until then, and the room leaves out any id that isn't a person on the receipt.
- **A person on two phones is listed once,** since the component lists people, where Liveblocks listed phones.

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
