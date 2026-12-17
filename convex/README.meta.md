# Why the Convex functions are this way

- **Convex was approved by the owner** on [#448](https://github.com/DetweilerRyan/split/pull/448), on 2026-12-17: "1. i approve". The approval covers `convex` 1.51.2, for a working copy of the room. It doesn't cover `@convex-dev/presence`.
- **Existing Yjs rooms are left behind,** by the owner's answer that day: "2: yes, leave em". Nothing converts them.
- **A phone watches the version, not the room.** Watching the room would send all of it to every phone at each change. The version is small, and the phone then asks for only what it lacks.
- **Each change also has a row of its own,** so the server reads only those a phone lacks. The room's row alone would be enough to send whole rooms.
- **Rows a whole room replaces are left in place.** `message` never reads them. Phones don't drop their logs today, so there are none.
- **500 changes is a guess,** well inside Convex's limits on what one query reads. Measure it before launch.
- **`temporal-polyfill/global` is imported first,** because the domain's date schemas use `Temporal`, which Convex's runtime isn't known to have.
- **The service tests run Convex's released program,** pinned by SHA-256. Its Docker image, `ghcr.io/get-convex/convex-backend`, refused a pull without an account on 2026-12-17.
  - The CLI needs no Convex account for it: the tests make a key at run time.
  - A deploy to it made no outside request on 2026-12-17, checked by pointing the CLI at a logging proxy.
