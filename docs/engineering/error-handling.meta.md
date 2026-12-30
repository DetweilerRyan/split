# Error handling: reasons and sources

Why [error-handling.md](error-handling.md)'s principles are as they are. Read it only when changing or questioning a rule there.

## The document

- **Its own document,** as the owner proposed on [#243](https://github.com/DetweilerRyan/split/pull/243#issuecomment-7498158674), 2026-12-07: "the error handling doc and hold the fail fast principle (and leave room for future ones) and the deployment doc can reference the fail fast princple".
  - **Not chosen:** `failing-fast.md`, which the owner found "too specific". Alone, `environments.md` or `configuration.md`.
  - **Before that,** the deploy rule had gone into [Types and schemas](types-and-schemas.md), which the owner said "is about how to use typescript types and zod schemas" ([comment](https://github.com/DetweilerRyan/split/pull/243#issuecomment-7497948577)).

## Fail fast

- **The owner's preference,** in [review on #243](https://github.com/DetweilerRyan/split/pull/243#issuecomment-7496331908) on 2026-12-07: "i prefer a fail early and crash apporach. there's no reason for the app to succesffuly deploy if it can't function. prefer failing the build or crashing early when running in preview or production environments".
- **An earlier case of it:** the owner chose "Fail the build" for a malformed variable on [#183](https://github.com/DetweilerRyan/split/issues/183#issuecomment-7331304415). Not chosen then: falling back to the defaults with a console warning. Its other reasons are in [types-and-schemas.meta.md](types-and-schemas.meta.md#the-environment).
- **Why only the app's own setup:** a room's data is read leniently on purpose, so what people wrote stays visible and the receipt's math still has values. Those decisions are in [types-and-schemas.meta.md](types-and-schemas.meta.md#values-with-rules). A broken setup gains nothing from carrying on: nothing works until it's fixed.
- **Refined after research** the owner asked for on 2026-12-07, adding three rules ([decision](https://github.com/DetweilerRyan/split/pull/243#issuecomment-7498619589)):
  - **"Visibly" and "let a failure reach someone who can fix it":** Jim Shore's ["Fail Fast"](https://martinfowler.com/ieeeSoftware/failFast.pdf), IEEE Software, 2004: "A system that fails fast does exactly the opposite: when a problem occurs, it fails immediately and visibly." He warns that catch-all handlers "prevent exceptions from reaching your global handler."
  - **Degrading on a service the app can do without:** [AWS Well-Architected REL05-BP01](https://docs.aws.amazon.com/wellarchitected/latest/framework/rel_mitigate_interaction_failure_graceful_degradation.html) turns such hard dependencies into soft ones. Google's [graceful degradation](https://docs.cloud.google.com/architecture/framework/reliability/graceful-degradation) guide says the same. Exchange rates are soft here: checked in the code on 2026-12-11, a room still split a receipt without them.
  - **Checking before starting work:** Michael Nygard's [_Release It!_](https://www.oreilly.com/library/view/release-it-2nd/9781680504552/f_0047.xhtml) has Fail Fast as a stability pattern: an operation that can tell it will fail should fail before doing the work. On 2026-12-08, the MCP route already checked the secret key before creating a room.
  - **Not taken:** a check when the server starts, in `instrumentation.ts`. On 2026-12-08, the build check already stopped the same failures on Vercel.
- **Shore's objection, answered:** he warns "We don't want the application to crash just because there's a typo in a configuration file" once it's deployed. Here the build fails instead, so the broken version never reaches people.
- **Fallbacks are rarely tested:** Amazon's Builders' Library, [Avoiding fallback in distributed systems](https://aws.amazon.com/builders-library/avoiding-fallback-in-distributed-systems), says fallback paths rarely run in production, so they hide faults. That backs giving a setting a default only when the app works fully without it.
- **What would reopen it:** a service the app needs that it could work around without hiding the failure.

## Error classes and messages

- **Settled on [#380](https://github.com/DetweilerRyan/split/issues/380),** after the [research](https://github.com/DetweilerRyan/split/issues/380#issuecomment-7657119870) the owner asked for, by the [owner's decisions](https://github.com/DetweilerRyan/split/issues/380#issuecomment-7657600344) of 2026-12-12. The research comment holds the sources this section doesn't quote.
- **Where it started:** a draft rule on [#377](https://github.com/DetweilerRyan/split/pull/377#issuecomment-7656764652): "An error keeps the values it's about as readonly fields, names them in its message in quotes, and keeps what it caught as `cause`." The owner split it out to #380 on [2026-12-12](https://github.com/DetweilerRyan/split/pull/377#issuecomment-7657053080). Its two reviews there were read as material, not decisions.
- **Scope: all the repository's code, with `scripts/` differing in one rule.**
  - **Option not taken: a list of the folders the rules cover.** The rules named `app/` and `src/` until 2026-12-30, when three errors written in `convex/`, a folder newer than that list, named none of their values. A list has to be kept, and fails the same way for the next folder.
  - **The one exception, `scripts/`:** an error there stays a plain `Error` with its values quoted, and gets no new class. A dev tool's error reaches only a developer's terminal, with no production log and nobody affected.
  - **Cost:** nothing was swept when the scope widened. The rules apply when an error is written or changed, so an older one elsewhere may still name no value.
  - **Not chosen:** the draft's "every error about a value" gets a class.
  - **"When you write or change" an error,** the session's call from the review of 13a0366, so the errors already in `scripts/` aren't wrong at once. [#383](https://github.com/DetweilerRyan/split/issues/383) quoted the thrown ones on 2026-12-13. Its pull request lists those it left, and why. The wrong example, a new class in a script, records the decision.
  - **The two classes in `scripts/oxcrap/`,** `ConfigError` and `ParseError` on 2026-12-12, stayed, and gained a `name`, as the decisions' "still to do" asked.
- **When to define a class:** the research found a class earns its place when something tells it apart: a handler's `instanceof`, or a tracker's grouping and filtering. Joyent's split of operational and programmer errors, via [Node Best Practices 2.3](https://github.com/goldbergyoni/nodebestpractices#2-error-handling-practices), and [Effect](https://effect.website/docs/error-management/two-error-types/)'s failures and defects draw the same line.
  - **Not taken:** a `Result` type, such as [neverthrow](https://github.com/supermacro/neverthrow), which would be a dependency. Returning `null` or a refusal value already does the same without one.
  - **No `code` field** until something reads one.
  - **Why values go in fields:** a caller reads them now, and a tracker could group on them later. On 2026-12-12, the server's log line held an error's name, message and stack, not its fields. The review of 13a0366 asked for this reason in place of grouping in a log.
- **A fixed `name`:** it becomes the error's type in a tracker. OTel records it as `exception.type`, and says [`error.type`](https://opentelemetry.io/docs/specs/semconv/registry/attributes/error/) "SHOULD be predictable, and SHOULD have low cardinality."
- **A private field behind a getter,** the owner's decision on [#377](https://github.com/DetweilerRyan/split/pull/377#issuecomment-7656862903), on the comment "we should probably use the javascript readonly syntax so that it's actually readonly at runtime". TypeScript's `readonly` is erased at runtime.
- **`cause`, a library's included,** the owner's reversal on [#382](https://github.com/DetweilerRyan/split/pull/382#issuecomment-7657961902), 2026-12-12: "we should be attaching errors as causes so that we preserve the original stack trace." It withdrew a session draft, from the review of 13a0366, that kept a library error that can name a room out of `cause`. [Observability's sidecar](observability.meta.md#room-ids-in-logs-decided-then-reversed) records the reversal. Sentry's [LinkedErrors](https://docs.sentry.io/platforms/javascript/configuration/integrations/linkederrors/) follows `error.cause` up to 5 levels, so a dropped `cause` loses the root error.
- **Values in quotes:** with a stack trace, [Sentry](https://docs.sentry.io/concepts/data-management/event-grouping/) groups by the stack, so quoted values don't split an issue. Quotes show where a value starts and ends.
- **A value from outside the app is cut at 80 characters by `quoted`.** A quoted value goes to a log whole, and nothing limits one a caller sent: a function on the data service takes arguments of up to 16 MiB, by Convex's limits page read on 2026-12-24.
  - **Where it came from:** three errors in `convex/` on 2026-12-30, which anyone who knows a room's id can make happen with any value.
  - **Why the rule is here and its helper in `src/utils/`,** though only `convex/` used it that day: every author is told to name a value in quotes, so every author can write the fault. Of the 18 places in `app/`, `src/` and `e2e/` that quoted a value then, two quoted another service's answer whole.
  - **Cost:** two values that differ only after their 80th character read the same in a log, apart from their lengths.
- **What to do,** the owner's decision 2: "a message names what to do only where a person, an agent or the screen acts on the error. An unexpected failure that wraps a `cause` may say only what went wrong."
  - **Not chosen:** "what to do" on every error, which _Deep modules_ said before #380. That principle now links here.
  - **Why:** none of the research's sources requires one on every error. An internal error that code catches needs what failed, on which values, and its `cause`.
- **The screen's own words:** from the draft rule on #377, and [Wording](../user-experience/wording.md#messages) owns how they're worded. Next also replaces a server error's message with a generic one in production (`01-app/03-api-reference/03-file-conventions/error.md`, Next 16.4.5).
- **#379's errors, re-judged on #380,** 2026-12-12:
  - The plain `Error` for a token Liveblocks didn't issue already kept `cause` on 2026-12-12, from 429ef7c.
  - The owner then asked, on [#382](https://github.com/DetweilerRyan/split/pull/382#issuecomment-7657878947): "i want to make sure the status isn't lost. do some research on the types of status' that liveblocks returns and consider making a custom error for each one."

## Liveblocks' statuses

- **One `RoomServiceError` with the status as a field, not a class per status,** the session's call on #380's pull request, 2026-12-12, after the research the owner asked for. No SDK it read makes a class per status: Stripe, AWS, Octokit and Google each keep the status as a field. The owner confirmed it on [#382](https://github.com/DetweilerRyan/split/pull/382#issuecomment-7665614068), 2026-12-12: "Yes, keep it".
- **A refused key stays a `ServerNotSetUpError`,** since the routes answer it differently. Its `cause` is the `RoomServiceError` carrying the 401 or 403.
- **Every other status Liveblocks answers becomes a `RoomServiceError`,** from the token issuer and from the provisioner, with Liveblocks' error or body in its message, and the `LiveblocksError` or network error as its `cause`.
- **A timeout or a failed connection with no status passes through as it is,** the session's call: it has no status to keep, and the routes already treat it as any other failure. The token issuer first wrapped a failed connection in a `RoomServiceError` with Liveblocks' 503; the round-2 review of 4f91360 had it rethrow the error, as the provisioner does.
- **`ServerNotSetUpError` keeps taking its message whole,** the session's call after the round-2 review. Its two callers give different reasons: a setting the environment's parser refused, or Liveblocks' refusal of the key. It holds no values of its own to build a message from, and the MCP route already wraps its message in a sentence of its own.
- **The routes' answers didn't change:** not set up gives 500, and anything else 503. They never pass on a 401 or 403, since the browser's client stops retrying on those.
- **Known limits,** checked in `@liveblocks/node` on 2026-12-12:
  - its `authorize()`, which issues a token, turns every 5xx into 503, so the issuer's errors can't tell them apart;
  - it returns no headers, so `Retry-After` is lost.
