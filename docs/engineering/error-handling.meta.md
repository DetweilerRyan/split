# Error handling: reasons and sources

Why [error-handling.md](error-handling.md)'s principles are as they are. Read it only when changing or questioning a rule there.

## The document

- **Its own document,** as the owner proposed on [#243](https://github.com/DetweilerRyan/split/pull/243#issuecomment-7498158674), 2026-12-07: "the error handling doc and hold the fail fast principle (and leave room for future ones) and the deployment doc can reference the fail fast princple".
  - **Not chosen:** `failing-fast.md`, which the owner found "too specific". Alone, `environments.md` or `configuration.md`.
  - **Before that,** the deploy rule had gone into `types-and-schemas.md`, which the owner said "is about how to use typescript types and zod schemas" ([comment](https://github.com/DetweilerRyan/split/pull/243#issuecomment-7497948577)).

## Fail fast

- **The owner's preference,** on [#243](https://github.com/DetweilerRyan/split/pull/243#issuecomment-7496331908): "i prefer a fail early and crash apporach. there's no reason for the app to succesffuly deploy if it can't function. prefer failing the build or crashing early when running in preview or production environments".
- **An earlier case of it:** the owner chose "Fail the build" for a malformed variable on [#183](https://github.com/DetweilerRyan/split/issues/183#issuecomment-7331304415). Not chosen then: falling back to the defaults with a console warning. Its other reasons are in [types-and-schemas.meta.md](types-and-schemas.meta.md#the-environment).
- **Why only the app's own setup:** a room's data is read leniently on purpose, so what people wrote stays visible and the receipt's math still has values. Those decisions are in [types-and-schemas.meta.md](types-and-schemas.meta.md#values-with-rules). A broken setup gains nothing from carrying on: nothing works until it's fixed.
- **What would reopen it:** a setup failure the app could work around without hiding it, such as an optional service that's down.
