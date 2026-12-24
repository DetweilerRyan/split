# Why the Convex functions are this way

## Who may call them

- **A room's id is all a caller needs.** It's a random UUID that only the room's link carries, so knowing it is having the link.
  - **Option not taken: a pass our server signs for each room,** which Convex checks as a JWT. [#531](https://github.com/DetweilerRyan/split/pull/531) built it: a route, a cookie, a keeper on the phone and a key pair in each of two services, about 820 lines. The route gave a pass to anyone who named a room, so a pass proved only what the id proves.
  - **Cost:** nothing limits how often a caller calls. A pass didn't either: one allowed any number of calls for an hour.
  - **Reopen when:** rooms need to tell people apart, or a caller abuses the functions. Convex's `@convex-dev/rate-limiter` limits calls from inside a function.

## The room's document

- **The server loads the document to merge an update,** with Yjs itself, where it could join the bytes with `Y.mergeUpdates`. Loaded, Yjs says whether an update changed anything and whether it held any of it back, and drops the content of what was deleted.
  - **Cost:** each write loads the whole room. Convex gives a function 1 second.
- **A phone is sent the whole document on each change,** from one subscription.
  - **Option not taken: a count of changes to watch, and a second query that gives a phone only what it lacks.** #531 built it, in about twice the code here and on the phone.
  - **Cost:** bandwidth that grows with the room and the number of phones watching.
  - **Reopen when:** a real receipt's room is measured and is large. Nothing measured one when this was written.
- **A room is held to 768 KiB by a check of ours,** under the 1 MiB Convex takes in one row, so the refusal carries a code a caller can read.
  - **Cost:** anyone with the link can fill a room to the limit, after which nobody can add to it.
- **`create` is apart from `push`,** so a new receipt is never merged into a room that exists.

## Convex's generated code

- **`convex/_generated/` is committed,** as [Convex's documentation](https://docs.convex.dev/understanding/workflow) says to, so a fresh checkout type-checks without running Convex.
  - **Option not taken: leaving it out, and naming each function as text.** #531 did. It lost the types of every call, needed a made-up entry for `convex-test` to find the folder, and ruled out Convex's components, which are reached through generated code.
- **The formatter leaves it alone.** Convex writes it again in its own format on each run.
- **Convex's CLI is told not to write to `AGENTS.md`,** in `convex.json`. It adds a block that points agents at `what-to-use-when.md`, and adds it again whenever it's removed. The rule above points there in the repository's own form.
