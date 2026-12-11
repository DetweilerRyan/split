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
