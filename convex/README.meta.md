# Why the Convex functions are this way

## Who may call them

- **A room's id is all a caller needs.** It's a random UUID that only the room's link carries, so knowing it is having the link.
  - **Option not taken: a pass our server signs for each room,** which Convex checks as a JWT. [#531](https://github.com/DetweilerRyan/split/pull/531) built it, as read on 2026-12-24: a route, a cookie, a keeper on the phone and a key pair in each of two services, about 820 lines. The route gave a pass to anyone who named a room, so a pass proved only what the id proves.
  - **Cost:** nothing limits how often a caller calls. A pass didn't either: one allowed any number of calls for an hour.
  - **Reopen when:** rooms need to tell people apart, or a caller abuses the functions. Convex's `@convex-dev/rate-limiter` limits calls from inside a function.

## Who's in a room

- **Convex's presence component keeps the list.** Convex's guide named it for a list of who's online when read on 2026-12-24, and Convex's team maintains it.
  - **Option not taken: tables and functions of our own.** [#531](https://github.com/DetweilerRyan/split/pull/531) had them on 2026-12-24, in about 600 lines with their client: heartbeats, a sweep of quiet phones, a cap for each browser and a room limit. It lost as code to keep that the component's maintainers keep for us.
  - **Option not taken: Yjs's awareness,** which Liveblocks carried. It needs a transport of our own over Convex, which is most of what #531 wrote.
  - **Cost:** a person is counted by the id their phone gives, which nothing checks. The component's limits are its own: 104 people listed, and a person counted offline after two and a half intervals.
  - **Reopen when:** the list must hold more than the component can, or must be trusted.
- **No limit on how many may be in a room.** The component has none of its own to enforce.
- **`heartbeat` checks its arguments, where the component's README passes them straight on.** The component (0.4.1, read on 2026-12-24) checks none. An interval of `Infinity` or `NaN` made its one worker throw about once a minute for good on `convex-test` that day, and a person in another room then took 32 to 57 seconds to go offline, where 25 is right.
  - **Cost:** a phone can't choose an interval outside 1 to 60 seconds, or an id over 300 characters. The app's ids are 53.
  - **Not tested:** that the interval given is the one the component uses. Seeing a person go offline needs Vitest's fake timers, which the repository's lint refuses.

- **A phone uses the component's `usePresence` hook,** in the room's composition root, which copies who's online into the room's store.
  - **Option not taken: a module of ours calling the same three functions,** outside React, where the rest of the room's connection lives. One was written, 99 lines, and reviewed on 2026-12-24. It kept heartbeating on a hidden page, showed a returning phone as offline for up to an interval, swallowed every error, and kept a session token the component had replaced. The hook does each of those right.
  - **Cost:** the hook reads the browser's timers itself, so only the end-to-end tests run it. It needs an id before a person joins, so a phone is listed under its browser's anonymous id until then, and the room leaves out any id that isn't a person on the receipt.
- **A person on two phones is listed once,** since the component lists people, where Liveblocks listed phones.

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

## Running it beside the app

- **The browser's `online` and `offline` events decide whether a phone counts as connected,** with what Convex's client says. In Chromium on 2026-12-24, with the network cut by Playwright, the client still called its socket open 17 seconds later: it hears nothing until the server has been quiet for a minute. Edits made meanwhile arrived within 10 ms of the network's return.
  - **Cost:** a phone whose Wi-Fi stays up while the internet behind it drops fires no such event, and shows as online for up to that minute.
  - **Reopen when:** a real phone is measured losing its signal. Closing and reopening the client when a heartbeat goes unanswered is the next step.
- **The backend and the app start as two commands,** in development and in the end-to-end tests, where `convex dev --start <command>` would start both.
  - **Option not taken: `--start`.** Convex's CLI (1.51.2, tried on 2026-12-24) starts that command in a process group of its own and doesn't stop it when it's stopped itself. The app's server outlived an end-to-end run, and Playwright then waited on it for good.
- **The end-to-end tests' backend listens on 3220,** set with `--local-cloud-port`, which the CLI takes and doesn't list in its help. The tests' browsers may reach only named hosts and ports, so the port can't be left to the CLI to choose.
  - **Cost:** an update of `convex` could drop the option, and the tests would then fail to start.
- **Running the end-to-end tests rewrites `.env.local`,** since Convex's CLI writes its backend's address there each time it starts one. `npm run convex` writes its own back when it's next started.
