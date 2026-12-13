# Observability: reasons and sources

Why [observability.md](observability.md)'s rules are as they are. Read it only when changing or questioning a rule there.

## The document

- **Its own document,** the owner's decision 7 on [#380](https://github.com/DetweilerRyan/split/issues/380#issuecomment-7657600344), 2026-12-12: "The logging and identity rules go in a new `docs/engineering/observability.md`, with its own engineering-index row". The error-class rules went to [error-handling.md](error-handling.md#error-classes-and-messages).
- **The research behind it** is the [research comment on #380](https://github.com/DetweilerRyan/split/issues/380#issuecomment-7657119870), 2026-12-12, which holds the sources this sidecar doesn't quote.
- **It started on [#377](https://github.com/DetweilerRyan/split/pull/377)** as part of a draft rule for what an error holds. The owner split it out to #380 on [2026-12-12](https://github.com/DetweilerRyan/split/pull/377#issuecomment-7657053080).

## Room IDs in logs: decided, then reversed

- **First decided:** the owner's decision 3 on [#380](https://github.com/DetweilerRyan/split/issues/380#issuecomment-7657600344), 2026-12-12: "our own log lines carry no room IDs, tokens or request bodies." The owner's decision on [#382](https://github.com/DetweilerRyan/split/pull/382#issuecomment-7657878947) then dropped Liveblocks' response body from the token route's log.
- **Reversed** the same day, in a Claude Code session, recorded on [#382](https://github.com/DetweilerRyan/split/pull/382#issuecomment-7657961902), replacing both: "we should be attaching errors as causes so that we preserve the original stack trace. let's not go overboard to cover our id leaking tracks at the risk of sacraficing our ability to actually diagnose errors and bugs. let's drop the rules regarding not logging room ids for now. we are still in alpha afterall. instead, once we move to beta we can investigate Data loss prevention strategies but we don't need to hamstring ourselves"
- **What went with it:**
  - the rules against room IDs, request paths, URLs and bodies in server logs, and against a room ID in an error's message;
  - the session's draft rule, from the review of 13a0366, against passing a library error that can name a room as `cause`;
  - naming a room by an HMAC keyed with a server secret, the owner's decision 5;
  - the token route dropping Liveblocks' response body;
  - the rule that the browser's console may name a room, which nothing restricts now.
- **Read wider, as the session's call,** after the round-2 review of 4f91360: request paths and bodies may be logged too, since the reversal's reason, diagnosing bugs, covers them. Headers may not, since a header can carry a token, which stays banned.
- **Logs may name a room by its ID,** the rule that states the reversal. Its wrong examples, a hashed room and one left out, came from the round-2 review, which found the reversal had none.
- **Deferred to beta:** data loss prevention, masking room IDs and other sensitive values, in [#384](https://github.com/DetweilerRyan/split/issues/384). Its sources are in the research comment: OWASP's Logging Cheat Sheet, the W3C TAG on capability URLs, and Sentry's scrubbing hooks.
- **What would reopen it:** moving to beta, or a reader of the logs other than the owner.

## Server logs

- **Never a token or a secret key:** first the session's call on #380's pull request, kept through the reversal, since they're credentials, not identifiers, and a logged one grants access until it's rotated. The owner confirmed it on [#382](https://github.com/DetweilerRyan/split/pull/382#issuecomment-7665614068), 2026-12-12: "Keep it".
- **`onRequestError`,** the owner's decision 4: "not now. Use Next's built-in `onRequestError` so server errors are logged the same way each time, with no new dependency."
  - Next's guide is `01-app/03-api-reference/03-file-conventions/instrumentation.md`, Next 16.4.5. It gives the hook the error, the request's path, method and headers, and the route's file path.
  - **The request's path without its query, and the route's file path,** the session's call after the round-2 review of 4f91360, so a line shows which room failed. The query is left out since it can carry what a form sent. On 2026-12-12, a route that threw in `next start` logged `"routePath":"/api/<route>"`.
  - **No headers,** since a header can carry a token.
  - **One line of JSON,** since Vercel's free-text search covers only a log's message, and one line keeps each error in one entry.
  - **Every `cause`, in order,** so the root error's stack survives, as the owner's reversal asks. A tracker such as Sentry follows `error.cause` too ([LinkedErrors](https://docs.sentry.io/platforms/javascript/configuration/integrations/linkederrors/)).
  - **The digest,** since Next gives a server error's browser copy a generic message and the same digest (`01-app/03-api-reference/03-file-conventions/error.md`). From #380's pull request on 2026-12-12, the app's error screen logged it in the browser's console, so the two could be matched.
  - **Next logs the error too.** On 2026-12-12, `next start` printed a route's thrown error itself, with its cause, then this hook's line, so each error got two lines.
  - **The wrong example, a route's own log format,** records "logged the same way each time". The review of 13a0366 found the decision had no wrong example.

## Sending a value off the device

- **No tracker yet,** the owner's decision 4. Its wrong example, adding a tracker's package, came from the review of 13a0366. The research named `@sentry/nextjs` on its free plan as a candidate, and compared no alternatives.
- **Telling affected people,** the owner's decision 6: "decide later. Leave it out of #380." The rule asks the owner first, matching the tracker rule, as the review of 13a0366 suggested. Its wrong example, a notice shown without asking, came from the round-2 review. The research found an in-app notice on the device the only channel, since the app has no accounts or email.

## Naming a person

- **The owner's decision 5:** "identify the person by `SessionUserId`, the random ID per device". The reversal kept it.
- **The wrong example, a log line naming a person by name,** came from the round-2 review of 4f91360.
- **Why not by name:** on 2026-12-12, participant IDs were derived from the names people typed. A `SessionUserId` is random, made once per phone, and grants nothing without a room ID.
- **GDPR:** a pseudonymous ID that can be linked back to a person is still personal data ([EDPB Guidelines 01/2025](https://edpb.europa.eu/news/news/2025/edpb-adopts-pseudonymisation-guidelines-and-paves-way-improve-cooperation_en)). A tracker that holds `SessionUserId` brings that into scope.
- **What would reopen it:** accounts, which would give a person an ID of their own.
