# `convexBackend`: reasons

Why [`convexBackend.ts`](convexBackend.ts), and `npm run convex` in [`package.json`](../package.json), are as they are.

- **The backend and the app start as two commands,** in development and in the end-to-end tests, where `convex dev --start <command>` would start both.
  - **Option not taken: `--start`.** Convex's CLI (1.51.2, tried on 2026-12-24) starts that command in a process group of its own and doesn't stop it when it's stopped itself. The app's server outlived an end-to-end run, and Playwright then waited on it for good.
- **Each backend's ports are fixed:** 3220 and 3221 for the tests, 3210 and 3211 for `npm run convex`, set with `--local-cloud-port` and `--local-site-port`, which the CLI takes and doesn't list in its help.
  - **Why the tests':** their browsers may reach only named hosts and ports, so the port can't be left to the CLI to choose.
  - **Why development's:** the CLI remembers the ports it last used and prefers them, so after a test run `npm run convex` would otherwise come up on the tests' ports, where the README's published port isn't.
  - **Cost:** an update of `convex` could drop the options, and both would then fail to start.
- **The tests and `npm run convex` share one backend's data, and can't run at once.** The CLI keeps one local deployment for a project, in `.convex/local/default/`, and has no setting for a second: its source says "one deployment per project". Starting one while the other runs fails with "A local backend is still running".
  - **Cost:** `npm run convex` has to be stopped for an end-to-end run, and rooms made by either show in both. Liveblocks' dev server ran as a container apiece, so both could run.
  - **Reopen when:** the CLI takes a deployment's name or folder for an anonymous backend, or stopping development for a test run becomes a nuisance. Running the tests' backend from a copy of the project in a scratch folder would separate them.
- **Running the end-to-end tests rewrites `.env.local`,** since Convex's CLI writes its backend's address there each time it starts one. `npm run convex` writes its own back when it's next started.
