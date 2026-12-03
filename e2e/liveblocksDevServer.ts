// The Liveblocks dev server the end-to-end tests sync rooms through, so a run never reaches
// Liveblocks itself. playwright.config.ts starts it in Docker, unless CI already runs it as a
// service and names it in LIVEBLOCKS_DEV_SERVER_URL.

/**
 * The dev server's image, pinned by digest. CI's service in .github/workflows/ci.yml must name the
 * same image; update them together.
 */
export const LIVEBLOCKS_DEV_SERVER_IMAGE =
  'ghcr.io/liveblocks/dev-server@sha256:6195ea758462aeb9abc53e310179cdad59502ee267c00db3a3cff3a4b103eabc';

/** The port the image listens on. */
export const LIVEBLOCKS_DEV_SERVER_PORT = 1153;

/** The public key the dev server accepts, which the app is built with for the tests. */
export const LIVEBLOCKS_DEV_PUBLIC_KEY = 'pk_localdev';

/** The dev server CI runs as a service, when it names one; a blank value names none. */
const configuredUrl = process.env.LIVEBLOCKS_DEV_SERVER_URL?.trim() ?? '';
const externalUrl: string | undefined = configuredUrl === '' ? undefined : configuredUrl;

/** Where the dev server is: CI's service when it names one, otherwise the one started here. */
export const liveblocksDevServerUrl: string =
  externalUrl ?? `http://localhost:${LIVEBLOCKS_DEV_SERVER_PORT}`;

/** Whether CI already runs the dev server, so the tests mustn't start one. */
export const liveblocksDevServerIsExternal: boolean = externalUrl !== undefined;
