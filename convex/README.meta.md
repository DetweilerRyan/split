# Why the data service is this way

## Who may call it

- **A room's id is all a caller needs.** It's a random UUID that only the room's link carries, so knowing it is having the link.
  - **Option not taken: a pass our server signs for each room,** which Convex checks as a JWT. [#531](https://github.com/DetweilerRyan/split/pull/531) built it, as read on 2026-12-24: a route, a cookie, a keeper on the phone and a key pair in each of two services, about 820 lines. The route gave a pass to anyone who named a room, so a pass proved only what the id proves.
  - **Cost:** nothing limits how often a caller calls. A pass didn't either: one allowed any number of calls for an hour.
  - **Reopen when:** rooms need to tell people apart, or a caller abuses the functions. Convex's `@convex-dev/rate-limiter` limits calls from inside a function.

## The room's document

- **The server loads the document to merge an update,** with Yjs itself, where it could join the bytes with `Y.mergeUpdates`. Loaded, Yjs says whether an update changed anything and whether it held any of it back, and drops the content of what was deleted.
  - **Cost:** each write loads the whole room. Convex gives a function 1 second, by its limits page read on 2026-12-24. A push of a whole 750 KiB room took 230 to 310 ms on `convex-test` that day, and nothing has timed one on Convex itself.
- **A phone is sent the whole document on each change,** from one subscription.
  - **Option not taken: a count of changes to watch, and a second query that gives a phone only what it lacks.** #531 had it on 2026-12-24, in about twice the code here and on the phone.
  - **Cost:** bandwidth that grows with the room and the number of phones watching.
  - **Reopen when:** a real receipt's room is measured at over about 100 KiB, where a phone on a slow connection would wait a second or more for each change. Nothing had measured one by 2026-12-24.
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
