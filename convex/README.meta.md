# Why the Convex functions are this way

- **Convex was approved by the owner** on [#448](https://github.com/DetweilerRyan/split/pull/448), on 2026-12-17: "1. i approve". The approval covers `convex` 1.51.2, for a working copy of the room. It doesn't cover `@convex-dev/presence`.
- **Room passes, issued by our server, were the owner's choice** on 2026-12-17: "ok, let's do option b first". The options were the link alone, passes, changes each phone signs, and sign-in.
  - **They stop calls to Convex that skip our server,** so its rate limit holds. They don't stop someone with the link, who can ask for a pass.
  - **Signed changes are left for when phones sync directly,** since the server can't check those.
- **A pass is a JWT that Convex checks itself,** its [custom JWT](https://docs.convex.dev/auth/advanced/custom-jwt) support, not a signature our functions check. Convex then also refuses a pass that ends while a phone is connected, and its client gets the next.
- **Signed by our own 40 lines over Web Crypto,** not a library such as `jose`, the session's choice: we only sign, with one algorithm, and Convex does the checking.
- **The keeper asks until it gets a pass,** because `convex` 1.51.2's client stops for good when given null, and hangs when asking fails. Read in its `authentication_manager.ts` on 2026-12-17.
- **One connection for each room,** since Convex's client holds one pass at a time.
- **A new connection waits while the pass is expired,** since 2026-12-17. The server hangs up on an expired pass, and `convex` 1.51.2's client then waits up to 24 s to try again. On the trial page of [#462](https://github.com/DetweilerRyan/split/pull/462), a phone that woke past its pass took up to 26 s in Chromium. It now takes 0.1 to 0.3 s.
- **Who's here is kept in two tables.** `here` changes only when someone comes, goes or joins, so a phone that says it's still here sends the others nothing.
- **A phone that speaks takes quiet ones off,** rather than a scheduled job. While nobody speaks, nobody's looking.
- **Existing Yjs rooms are left behind,** by the owner's answer that day: "2: yes, leave em". Nothing converts them.
- **A phone watches the version, not the room.** Watching the room would send all of it to every phone at each change. The version is small, and the phone then asks for only what it lacks.
- **Each change also has a row of its own,** so the server reads only those a phone lacks. The room's row alone would be enough to send whole rooms.
- **Rows a whole room replaces are left in place.** `message` never reads them. Phones don't drop their logs today, so there are none.
- **500 changes is a guess,** well inside Convex's limits on what one query reads. Measure it before launch.
- **`temporal-polyfill/global` is imported first,** because the domain's date schemas use `Temporal`, which Convex's runtime isn't known to have.
- **The service tests run Convex's released program,** pinned by SHA-256. Its Docker image, `ghcr.io/get-convex/convex-backend`, refused a pull without an account on 2026-12-17.
  - The CLI needs no Convex account for it: the tests make a key at run time.
  - A deploy to it made no outside request on 2026-12-17, checked by pointing the CLI at a logging proxy.

## Testing a function

- **The functions' rules are unit-tested on `convex-test`, Convex's own mock backend.** Until then their only tests ran on a real backend in real time. On 2026-12-22 the service tests took 162 s, and two waited 26 s each for the 25 s limit on a quiet phone.
  - **Evidence:** on 2026-12-22, 31 unit tests of `here.ts` and `rooms.ts` ran in under a second. With each of 18 rules broken in turn, a test failed.
  - **Option not taken: plain functions that take the time, with the handlers left untested.** That tests each rule's arithmetic. The handlers' logic is in their queries and indexes, which it wouldn't run.
  - **Option not taken: the service tests alone.** They keep the waits, and their coverage can't count, since a test on real time is no unit test.
  - **Cost:** it's a mock. It enforces none of Convex's limits, runs no cron job, and words its errors differently. It was at version 0.0.76, so its interface may change.
  - **Reopen when:** a rule passes on the mock and fails on Convex.
- **A service test reads when the backend last heard a phone,** through the export only a deployment's admin may call. The unit tests show each time limit on a clock they move, so what's left to show is that the deployed functions read the real one.
  - **Option not taken: waiting out the limit.** Two service tests did, 26 s each, on 2026-12-22.
  - **Cost:** it reads one page of the `heard` table, and fails when a run stores more rows than a page holds.
- **The service tests keep what only Convex shows:** a pass checked, a watching phone sent each change, two messages taken at once, and that 100 phones' changes and 500 changes fit its limits. The server's own rules moved to the unit tests.
  - **Cost:** a rule the mock gets wrong would pass. On 2026-12-22 the 14 service tests that moved had each passed on both.
- **`schema.testing.ts` gives the mock a made-up `_generated` entry.** `convex-test` 0.0.76 finds a project's folder by the code Convex generates there, which this repository doesn't commit.
  - **Cost:** it leans on how the library finds the folder, so an update may break it. Its error then names the `_generated` directory.
- **A function takes the time as an argument.** `convex-test`'s documentation moves time with Vitest's fake timers, which lint refuses here. `schema.testing.ts` swaps in `here.ts`'s functions built on its own clock.
  - **Option not taken: stubbing `Temporal.Now`.** It worked in a trial on 2026-12-22, but it replaces a global every module shares.
- **The tests run in Vitest's `edge-runtime` environment,** which needs `@edge-runtime/vm`, because [Convex's documentation](https://docs.convex.dev/testing/convex-test) asks for it "to better match the Convex runtime".
  - **What it changed,** on 2026-12-22 under Vitest 5.0.5: it added an `EdgeRuntime` global. `process`, `Buffer` and `node:` imports were still there, so a function that uses one still passes.
  - **Cost:** `@edge-runtime/vm`'s last release was on 2024-12-02, and it has one maintainer.
  - **Reopen when:** it stops working with a Vitest update. The same tests passed in the `node` environment on 2026-12-22.
- **Each handler is a named function,** since oxCrap gave one built inside `hereFunctions` that function's whole complexity: 22, against a limit of 10, on 2026-12-22.
