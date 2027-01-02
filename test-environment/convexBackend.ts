// The Convex backend the end-to-end tests run on this machine: Convex's own, which its CLI
// downloads once and runs with no account. A fact about it belongs here, as
// docs/engineering/code-layout.md says, since no one suite owns it. convexBackend.meta.md has the
// reasons; read it only when changing or questioning this file.

/**
 * The ports the tests' backend listens on, for calls and for HTTP actions. Not `npm run data-service`'s
 * 3210 and 3211, so a published port of development's never reaches the tests' backend.
 */
const CONVEX_TEST_PORT = 3220;
const CONVEX_TEST_SITE_PORT = 3221;

/** Where the tests' backend is. An IP address, as Convex's CLI names it to the app. */
export const convexTestUrl = `http://127.0.0.1:${CONVEX_TEST_PORT}`;

/**
 * Starts the tests' backend and deploys convex/'s functions to it, and keeps running. `TZ` is
 * unset, since the backend won't start with it, and the sandbox sets it. The two ports are options
 * Convex's CLI has but doesn't list in its help. It writes no generated code, so a run changes no
 * file git tracks.
 */
export const convexBackendCommand =
  'env -u TZ CONVEX_AGENT_MODE=anonymous npx --no-install convex dev --codegen disable --tail-logs disable ' +
  `--local-cloud-port ${CONVEX_TEST_PORT} --local-site-port ${CONVEX_TEST_SITE_PORT}`;

/** What Convex's CLI prints, on its error stream, once the functions are deployed. */
export const convexBackendIsReady = /Convex functions ready/;
