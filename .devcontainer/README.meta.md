# Dev container: reasons and decisions

Why [the dev container README](README.md) says what it does. Read this only when changing or questioning it.

## The container has no Docker

Decided by the owner on 2026-12-03, on [#239](https://github.com/DetweilerRyan/split/pull/239#issuecomment-7364101050).

- **Why:** #239 made `npm run test:e2e` start Liveblocks' dev server in Docker. On 2026-12-03, the container ran on the sandbox's daemon, but had no Docker CLI or socket of its own. The owner chose to keep the container for editing and the quick checks, and to run e2e in the sandbox.
- **Not taken, for now:**
  - **Docker outside of Docker,** the dev container feature that shares the daemon's socket. A container it starts runs beside the dev container, so its published port isn't on the dev container's `localhost`.
  - **A Docker Compose dev container,** with the dev server as a second service, as CI runs it. The devcontainers spec supports it (`dockerComposeFile`, `service`, `runServices`).
- **Reopen when:** running e2e or the app inside the container is worth a change to `devcontainer.json`. The Compose sidecar is the likely choice.
