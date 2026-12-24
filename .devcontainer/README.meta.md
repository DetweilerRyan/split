# Dev container: reasons and decisions

Why [the dev container README](README.md) says what it does. Read this only when changing or questioning it.

## The container has no Docker

- **The container has no Docker CLI or socket of its own,** though the sandbox's daemon runs it. It's kept for editing and the quick checks, and what needs Docker runs in the sandbox.
  - **Option not taken, for now: Docker outside of Docker,** the dev container feature that shares the daemon's socket. A container it starts runs beside the dev container, so its published port isn't on the dev container's `localhost`.
  - **Cost:** `npm run lint:workflows`, which runs its tools' images, runs in the sandbox, not the container.
  - **Reopen when:** running the app or the end-to-end tests inside the container is worth a change to its setup. On 2026-12-24 they needed no Docker, only the Convex backend, which the container's setup didn't download.
