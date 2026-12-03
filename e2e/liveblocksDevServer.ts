// The Liveblocks dev server the end-to-end and service tests use, so a run never reaches
// Liveblocks itself. playwright.config.ts and app/service-tests.global-setup.ts each start one in
// Docker, unless CI already runs it as a service and names it in LIVEBLOCKS_DEV_SERVER_URL.

/**
 * The dev server's image, pinned by digest. CI's service in .github/workflows/ci.yml and the
 * `liveblocks` script in package.json must name the same image; update all three together.
 */
export const LIVEBLOCKS_DEV_SERVER_IMAGE =
  'ghcr.io/liveblocks/dev-server@sha256:6195ea758462aeb9abc53e310179cdad59502ee267c00db3a3cff3a4b103eabc';

/** The port the image listens on. */
export const LIVEBLOCKS_DEV_SERVER_PORT = 1153;

/**
 * The port the tests publish the dev server on, on this machine: not the image's own, so a dev
 * server `npm run liveblocks` left running doesn't stop the tests starting theirs.
 */
export const LIVEBLOCKS_TEST_SERVER_PORT = 1154;

/**
 * The port the service tests publish their dev server on: neither the end-to-end tests' nor the
 * image's own, so each can run while the others do.
 */
export const LIVEBLOCKS_SERVICE_TEST_SERVER_PORT = 1155;

/** The public key the dev server accepts, which the app is built with for the tests. */
export const LIVEBLOCKS_DEV_PUBLIC_KEY = 'pk_localdev';

/** The secret key the dev server accepts, which the app's server creates rooms with. */
export const LIVEBLOCKS_DEV_SECRET_KEY = 'sk_localdev';

/** What LIVEBLOCKS_DEV_SERVER_URL names; a blank value names nothing. */
const configuredUrl = process.env.LIVEBLOCKS_DEV_SERVER_URL?.trim() ?? '';
/** The dev server CI runs as a service, when it names one. */
export const liveblocksDevServerExternalUrl: string | undefined =
  configuredUrl === '' ? undefined : configuredUrl;

/**
 * Where the end-to-end tests' dev server is: CI's service when it names one, otherwise the one
 * playwright.config.ts starts.
 */
export const liveblocksDevServerUrl: string =
  liveblocksDevServerExternalUrl ?? `http://localhost:${LIVEBLOCKS_TEST_SERVER_PORT}`;

/** Whether CI already runs the dev server, so the tests mustn't start one. */
export const liveblocksDevServerIsExternal: boolean = liveblocksDevServerExternalUrl !== undefined;
