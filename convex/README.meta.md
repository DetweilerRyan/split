# Why the Convex functions are this way

- **Convex was approved by the owner** on [#448](https://github.com/DetweilerRyan/split/pull/448), on 2026-12-17: "1. i approve". The approval covers `convex` 1.51.2, for a working copy of the room. It doesn't cover `@convex-dev/presence`.
- **Room passes, issued by our server, were the owner's choice** on 2026-12-17: "ok, let's do option b first". The options were the link alone, passes, changes each phone signs, and sign-in.
  - **They stop calls to Convex that skip our server,** so its rate limit holds. They don't stop someone with the link, who can ask for a pass.
  - **Signed changes are left for when phones sync directly,** since the server can't check those.
- **A pass is a JWT that Convex checks itself,** its [custom JWT](https://docs.convex.dev/auth/advanced/custom-jwt) support, not a signature our functions check. Convex then also refuses a pass that ends while a phone is connected, and its client gets the next.
- **Signed by our own 40 lines over Web Crypto,** not a library such as `jose`, the session's choice: we only sign, with one algorithm, and Convex does the checking.
- **The keeper asks until it gets a pass,** because `convex` 1.51.2's client stops for good when given null, and hangs when asking fails. Read in its `authentication_manager.ts` on 2026-12-17.
- **One connection for each room,** since Convex's client holds one pass at a time.
- **A phone that wakes with an expired pass recovers,** checked once on 2026-12-17 in Chromium and WebKit, against the local backend. The service tests can't: Node 26's own WebSocket dropped Convex's "Token expired" message in 6 of 6 tries, so the client never asked again. Browsers got it in 12 of 12.
- **Existing Yjs rooms are left behind,** by the owner's answer that day: "2: yes, leave em". Nothing converts them.
- **A phone watches the version, not the room.** Watching the room would send all of it to every phone at each change. The version is small, and the phone then asks for only what it lacks.
- **Each change also has a row of its own,** so the server reads only those a phone lacks. The room's row alone would be enough to send whole rooms.
- **Rows a whole room replaces are left in place.** `message` never reads them. Phones don't drop their logs today, so there are none.
- **500 changes is a guess,** well inside Convex's limits on what one query reads. Measure it before launch.
- **`temporal-polyfill/global` is imported first,** because the domain's date schemas use `Temporal`, which Convex's runtime isn't known to have.
- **The service tests run Convex's released program,** pinned by SHA-256. Its Docker image, `ghcr.io/get-convex/convex-backend`, refused a pull without an account on 2026-12-17.
  - The CLI needs no Convex account for it: the tests make a key at run time.
  - A deploy to it made no outside request on 2026-12-17, checked by pointing the CLI at a logging proxy.
