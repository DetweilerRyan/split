# `convexRoom`: reasons

Why [`convexRoom.ts`](convexRoom.ts) is as it is.

- **The browser's `online` and `offline` events decide whether a phone counts as connected,** with what Convex's client says. In Chromium on 2026-12-24, with the network cut by Playwright, the client still called its socket open 17 seconds later: it hears nothing until the server has been quiet for a minute. Edits made meanwhile arrived within 10 ms of the network's return.
  - **Cost:** a phone whose Wi-Fi stays up while the internet behind it drops fires no such event, and shows as online for up to that minute.
  - **Reopen when:** a real phone is measured losing its signal. Closing and reopening the client when a heartbeat goes unanswered is the next step.
- **A read Convex fails is reported, and the room goes on showing what it has.** Convex's client (1.51.2) throws a failed query's error from `localQueryResult`, inside the loop that calls every listener, with nothing to catch it: the throw would skip the tab's other listeners.
  - **Cost:** a person sees no message. A room whose reads fail keeps showing the phone's saved copy, as one that's offline does.
- **Its two return types are written out here,** where `src/sync/` has the same shapes, since only a composition root may import that layer.
