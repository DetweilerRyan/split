# Why the Convex functions are this way

## Who may call them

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
  - **Reopen when:** a real receipt's room is measured and is large. Nothing had measured one by 2026-12-24.
- **A room is held to 768 KiB by a check of ours,** under the 1 MiB Convex takes in one row (its limits page, read on 2026-12-24), so the refusal carries a code a caller can read.
  - **Cost:** anyone with the link can fill a room to the limit. Nobody can add to it until something is deleted.
- **`push` makes a room that isn't there,** as opening a link to an id no room has gives an empty room on Liveblocks.
  - **Cost:** anyone can make rooms, of up to 768 KiB each, with no limit on how many. The Liveblocks route that let a phone into a room limited calls from one address, and nothing here does.
- **`create` is apart from `push`,** so a new receipt is never merged into a room that exists.

## Convex's generated code

- **`convex/_generated/` is committed,** as [Convex's documentation](https://docs.convex.dev/understanding/workflow) said to on 2026-12-24, so a fresh checkout type-checks without running Convex.
  - **Option not taken: leaving it out, and naming each function as text.** #531 did, on 2026-12-24. It lost the types of every call, needed a made-up entry for `convex-test` to find the folder, and ruled out Convex's components, which are reached through generated code.
- **The formatter leaves it alone.** Convex writes it again in its own format on each run.
- **`convex/tsconfig.json` extends the repository's,** where Convex's own template stands alone. Convex bundles the functions with the nearest `tsconfig.json`, and so does the type-aware lint: standing alone, it lost the `@/` alias and the stricter checks the rest of the code is held to. Convex's CLI writes its template whenever the file is missing, so it can't be left out.
- **Convex's CLI is told not to write to `AGENTS.md`,** in `convex.json`. It adds a block that points agents at `what-to-use-when.md`, and adds it again whenever it's removed. The readme's first rule points there in the repository's own form.
