# `convexBackend`: reasons

Why [`convexBackend.ts`](convexBackend.ts) is as it is. Why `npm run data-service` is as it is, is in [Convex's sidecar](../docs/engineering/convex.meta.md#running-the-data-service-on-this-machine).

- **The backend and the app start as two commands,** in development and in the end-to-end tests, where `convex dev --start <command>` would start both.
  - **Option not taken: `--start`.** Convex's CLI (1.51.2, tried on 2026-12-24) starts that command in a process group of its own and doesn't stop it when it's stopped itself. The app's server outlived an end-to-end run, and Playwright then waited on it for good.
- **The tests' backend takes ports of its own,** 3220 and 3221, with the two options `npm run data-service` uses. The tests' browsers may reach only named hosts and ports, so the port can't be left to the CLI to choose.
- **The tests and `npm run data-service` share one backend's data, and can't run at once.** The CLI keeps one local deployment for a project, in `.convex/local/default/`, and has no setting for a second: its source says "one deployment per project". Starting one while the other runs fails with "A local backend is still running".
  - **Cost:** `npm run data-service` has to be stopped for an end-to-end run, and rooms made by either show in both. Liveblocks' dev server ran as a container apiece, so both could run.
  - **Reopen when:** the CLI takes a deployment's name or folder for an anonymous backend, or stopping development for a test run becomes a nuisance. Running the tests' backend from a copy of the project in a scratch folder would separate them.
- **Running the end-to-end tests rewrites `.env.local`,** since Convex's CLI writes its backend's address there each time it starts one. `npm run data-service` writes its own back when it's next started.
