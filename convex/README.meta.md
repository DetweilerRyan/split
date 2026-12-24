# Why the Convex functions are this way

## Who may open a room

- **Only the `convex` package is used.** A further one, such as `@convex-dev/presence`, is a dependency of its own to approve.
- **A phone needs a pass that our server issues for the room.** A call to Convex that skips our server would skip its rate limit. With passes, every phone goes through our server.
  - **Option not taken: the room's link alone.** Convex would then answer anyone who called it directly.
  - **Options not taken yet: sign-in, and changes each phone signs.** Passes first is a preference. Signed changes are for when phones sync directly, since no server checks those.
  - **Cost:** a pass doesn't stop someone with the link, who can ask for one.
- **A pass is a JWT that Convex checks itself,** through its [custom JWT](https://docs.convex.dev/auth/advanced/custom-jwt) support, not a signature our functions check. Convex then also refuses a pass that ends while a phone is connected, and its client gets the next.
- **Our own code over Web Crypto signs a pass, not a library such as `jose`.** We only sign, with one algorithm, and Convex does the checking.

## A phone's connection

- **The keeper asks until it gets a pass.** `convex` 1.51.2's client stops for good when given null, and hangs when asking fails. Read in its `authentication_manager.ts` on 2026-12-17.
- **One connection for each room,** since Convex's client holds one pass at a time.
- **A new connection waits while the pass is expired.** The server hangs up on an expired pass, and `convex` 1.51.2's client then waits up to 24 s to try again.
  - **Evidence:** on the trial page of [#462](https://github.com/DetweilerRyan/split/pull/462), on 2026-12-17, a phone that woke past its pass took up to 26 s to reconnect in Chromium without the wait, and 0.1 to 0.3 s with it.

## Who's here

- **Who's here is kept in two tables.** `here` changes only when someone comes, goes or joins, so a phone that says it's still here sends the others nothing.
- **A phone that speaks takes quiet ones off,** rather than a scheduled job. While nobody speaks, nobody's looking. The hourly job is only for phones nobody was left to take off, as [presence's sidecar](../src/sync/roomPresence.meta.md#whose-row-it-is) says.

## The room's copy

- **The room is still a Yjs document,** and Convex only stores and relays it. Convex replaces Liveblocks as the transport, and nothing else changes: the document's layout, its rules and the screens stay as [Sync](../docs/engineering/sync.md) has them.
  - **Option not taken: merge rules of our own,** as [#448](https://github.com/DetweilerRyan/split/pull/448) tried. They're a larger change, to be made apart from the move to Convex.
- **The server loads the document to merge an update,** with Yjs itself, where it could join the bytes with `Y.mergeUpdates`.
  - **Loaded, it can tell whether an update changed anything,** since Yjs then says so. Joined bytes can differ for the same document, and every needless write sends each watching phone to fetch.
  - **Loaded, Yjs also drops the content of what was deleted,** which joined bytes keep.
  - **Cost:** each write loads the whole room. Convex gives a function 1 second, and a room is at most 1 MiB.
- **A phone watches a count of changes, `rev`, beside the state vector.** A Yjs state vector counts what each client wrote, and a deletion writes nothing new, so the vector alone would leave a deletion unannounced.
- **A phone watches the version, not the room.** The version is small, and the phone then asks for only what it lacks.
  - **Option not taken: watching the room.** That sends all of it to every phone at each change.
- **A phone sends the whole difference from the server's state vector,** never each edit alone, as [`yjsRoomSync.ts`](../src/sync/yjsRoomSync.ts) does. A request that's lost is then made good by the next, and the server never holds an edit without the ones before it.
  - **Cost:** each send carries the document's whole record of deletions, since no vector says which of them the server has.
- **`take` refuses an update that leaves Yjs holding edits back.** A phone sends everything the server's state vector lacks, so an honest update never does.
  - **Evidence:** on 2026-12-24 a review sent one edit that merges with 200 kB that depended on an edit never sent. The row kept the 200 kB, and each phone's next fetch and next send carried it.
  - **It also makes a phone send again when the server's copy went backwards,** as when a local backend restarts with a tab open. `take` once answered success there and stored nothing.
- **A room is held to 768 KiB by a check of ours,** under the 1 MiB Convex takes in one row, so the refusal carries a code a caller can read.
  - **Cost:** anyone with the link can still fill a room to the limit, in one call or many. A pass says only that a phone has the link.
  - **Reopen when:** a real receipt's room comes near it.
- **A refusal a caller acts on is a `ConvexError` with a code,** not an error's text. Convex gives a production caller "Server Error" for any other, read in its error-handling documentation on 2026-12-24.
- **Each update isn't kept in a row of its own.** The room's row is enough to answer `missing`, which reads the bytes without loading the document.
- **The app's server makes a room in one call, `rooms:create`, with a pass it signs for itself.** It needs no key of Convex's, and a room is never left half-made.
  - **Option not taken: a deploy key, or an internal function.** Either gives the app's server more than the one thing it does.
  - **Cost:** anyone with a pass for a room id nobody has used can make that room. A pass is given for any room id, so this lets them do nothing `take` doesn't.
- **A room's list holds 200 phones,** a limit of ours against a list grown without end. Liveblocks' plan held a room to 10 connections.
  - **A full list refuses a phone with an error it can tell apart,** so the screen that says a room is full still has something to show. The room's document still syncs to that phone.
- **Rooms kept on Liveblocks aren't moved.** A phone that still holds one in its IndexedDB sends it to Convex when it next opens the room, since it sends whatever the server lacks.

## The service tests' copy of Convex

- **The service tests run Convex's released program,** pinned by SHA-256.
  - **Option not taken: its Docker image,** `ghcr.io/get-convex/convex-backend`. It refused a pull without an account on 2026-12-17.
  - **It needs no Convex account:** the tests make a key at run time. A deploy to it made no outside request on 2026-12-17, checked by pointing the CLI at a logging proxy.

## Testing a function

- **The functions' rules are unit-tested on `convex-test`, Convex's own mock backend.** A test on a real backend waits in real time. On 2026-12-22 the service tests took 162 s, and two waited 26 s each for the 25 s limit on a quiet phone.
  - **Evidence:** on 2026-12-22, the unit tests of `here.ts` ran in under a second. With each of its rules broken in turn, a test failed.
  - **Evidence:** on 2026-12-24 a review planted 118 bugs in `rooms.ts`, `pass.ts` and the phone's sync modules. Of those, 107 failed a test, and the 2 real gaps in `rooms.ts`, a stale state vector stored by `take` and by `create`, each now fail one.
  - **A test of who owns a row names its holders,** in an order it chooses. A holder made at random for each browser never put one holder in two rooms, and left a search by phone alone finding the right row by luck.
  - **Option not taken: plain functions that take the time, with the handlers left untested.** That tests each rule's arithmetic. The handlers' logic is in their queries and indexes, which it wouldn't run.
  - **Option not taken: the service tests alone.** They keep the waits, and their coverage can't count, since a test on real time is no unit test.
  - **Cost:** it's a mock. It enforces none of Convex's limits, runs no cron job, and words its errors differently. It was at version 0.0.76, so its interface may change.
  - **Reopen when:** a rule passes on the mock and fails on Convex.
- **A service test reads when the backend last heard a phone,** through the export only a deployment's admin may call. The unit tests show each time limit on a clock they move, so what's left to show is that the deployed functions read the real one.
  - **Option not taken: waiting out the limit.** Two service tests did, 26 s each, on 2026-12-22.
  - **It speaks twice, 1.5 s apart, and the stored time must move.** Convex keeps a module between calls, so a clock read once as the module loaded is wrong there, and a single reading taken within a second of the deploy passed with one, on 2026-12-23.
  - **Cost:** it reads one page of the `heard` table, 1,024 rows on 2026-12-23, and fails when a run stores more.
- **The service tests keep what only Convex shows:** a pass checked, a watching phone sent each change, an update taken twice at once, and Yjs run in Convex's runtime. The server's own rules are in the unit tests.
  - **Cost:** a rule the mock gets wrong would pass. On 2026-12-22 the 14 service tests the unit tests replaced had each passed on both.
  - **Gap:** no service test takes a quiet phone off, or runs the hourly sweep, since each needs a row older than 25 s. The mock refuses a search that skips a field of its index, and Convex refuses to deploy a cron job whose function is missing.
  - **Gap:** the tests of one suite run at once, and on a quarter of one core 1 run in 6 failed on timing, on 2026-12-23. Each of 19 runs under heavier, likelier load passed.
- **`schema.testing.ts` gives the mock a made-up `_generated` entry.** `convex-test` 0.0.76 finds a project's folder by the code Convex generates there, which this repository doesn't commit.
  - **Cost:** it leans on how the library finds the folder, so an update may break it. Its error then names the `_generated` directory.
- **A function takes the time as an argument.** `convex-test`'s documentation moves time with Vitest's fake timers, which lint refuses here. `schema.testing.ts` swaps in `here.ts`'s functions built on its own clock.
  - **Option not taken: stubbing `Temporal.Now`.** It worked in a trial on 2026-12-22, but it replaces a global every module shares.
- **The tests run in Vitest's `edge-runtime` environment,** which needs `@edge-runtime/vm`, because [Convex's documentation](https://docs.convex.dev/testing/convex-test) asks for it "to better match the Convex runtime".
  - **What it changed,** on 2026-12-22 under Vitest 5.0.5: it added an `EdgeRuntime` global. `process`, `Buffer` and `node:` imports were still there, so a function that uses one still passes.
  - **Why it hides nothing,** measured on 2026-12-23. Alone, the package runs code in a sandbox with 60 web globals and no `process`, `Buffer` or `require`. Vitest's environment builds that sandbox, then copies its globals onto Node's and runs the test in Node. In Vitest's `vmThreads` pool the test runs inside the sandbox, but Vitest adds `process` and `Buffer` back, and a `node:` import still loads.
  - **Cost:** `@edge-runtime/vm`'s last release was on 2024-12-02, and it has one maintainer.
  - **Reopen when:** it stops working with a Vitest update. The same tests passed in the `node` environment on 2026-12-22.
- **Each handler is a named function,** since oxCrap gave one built inside `hereFunctions` that function's whole complexity: 22, against a limit of 10, on 2026-12-22.
- **Lint refuses Node's modules and globals in a function,** since nothing else local does: the unit tests run in Node, whatever their environment.
  - **Option not taken: the service tests and Convex's deploy alone.** Both refuse a Node import, but only after a deploy.
  - **`process` is refused whole, with a disabled line where `process.env` is read.** `no-restricted-globals` can't allow one property, and a list of `process`'s other properties would miss some.
  - **Cost:** each read of an environment variable needs a disabled line. There was one on 2026-12-23, in `auth.config.ts`.
  - **Cost:** the list of globals is ours, of the eight a function is likeliest to reach for. `import/no-nodejs-modules` keeps its own list of modules.
  - **The tests are left out,** `*.test.ts` and `*.testing.ts`, which Convex doesn't deploy: it skips a file with more than one dot in its name.
  - **The modules a function loads from outside the folder are named one by one,** for the Node-module rule, since Convex bundles them. A test compares the list with what the functions load, so it can't go stale.
  - **Gap:** those modules keep the globals list of `src/`, which refuses `process` and `globalThis` but not `Buffer`, `require` or the other five. A list is replaced whole by an override, so adding them there means repeating all of `src/`'s.
  - **Gap:** in the folder itself, `globalThis.Buffer` passes.
