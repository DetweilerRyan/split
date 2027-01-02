# Dev container: reasons and decisions

Why [the dev container README](README.md) says what it does. Read this only when changing or questioning it.

## The container has no Docker

- **The container has no Docker CLI or socket of its own,** and is kept for editing and the quick checks. The service tests start Liveblocks' dev server in Docker, and the workflow lint runs two images, so both run in the sandbox.
  - **Option not taken: Docker outside of Docker,** the dev container feature that shares the daemon's socket. A container it starts runs beside the dev container, so its published port isn't on the dev container's `localhost`.
  - **Option not taken: a Docker Compose dev container,** with the dev server as a second service, as CI runs it. The devcontainers spec supports it (`dockerComposeFile`, `service`, `runServices`).
  - **Reopen when:** running the service tests inside the container is worth a change to `devcontainer.json`. The Compose sidecar is the likely choice.

## The end-to-end tests run in the sandbox

- **The end-to-end tests stay in the sandbox, though they no longer need Docker.** They start the data service, and the container's setup doesn't fetch the program that runs it.
  - **Option not taken: fetching the program in the container's setup too.** An agent works in a sandbox, so it can't try a run of the tests in the container.
  - **Reopen when:** running the end-to-end tests or the app inside the container is wanted. `npm run data-service`, which the app needs running, starts the same program.
