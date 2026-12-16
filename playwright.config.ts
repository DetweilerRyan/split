import { defineConfig } from '@playwright/test';
import { defineBddConfig } from 'playwright-bdd';

import type { CastOptions } from './e2e/screenplay/fixtures';
import { hostResolverRules } from './e2e/thisMachine';
import {
  LIVEBLOCKS_DEV_SECRET_KEY,
  LIVEBLOCKS_DEV_SERVER_IMAGE,
  LIVEBLOCKS_DEV_SERVER_PORT,
  LIVEBLOCKS_TEST_SERVER_PORT,
  liveblocksDevServerIsExternal,
  liveblocksDevServerUrl,
} from './test-environment/liveblocksDevServer';

// End-to-end acceptance tests: Gherkin features in e2e/features, run by Playwright Test through
// playwright-bdd. docs/engineering/testing/end-to-end-testing.md says how to write them. The app and
// the Liveblocks dev server it syncs through stay on this machine, so a run makes no request to the
// internet.
const appPort = 3100;
const appUrl = `http://localhost:${appPort}`;
const liveblocksContainer = 'splitsmart-e2e-liveblocks';

// Liveblocks' dev server, in Docker. CI runs it as a service instead. docker run passes the stop
// signal on to the container; --init lets the server, which would otherwise be its process 1 and
// ignore the signal, stop on it; and --rm then removes the container.
const liveblocksDevServer = {
  command:
    `exec docker run --rm --init --pull never --name ${liveblocksContainer} ` +
    `-p ${LIVEBLOCKS_TEST_SERVER_PORT}:${LIVEBLOCKS_DEV_SERVER_PORT} ${LIVEBLOCKS_DEV_SERVER_IMAGE}`,
  url: `${liveblocksDevServerUrl}/health`,
  timeout: 120_000,
  gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
  reuseExistingServer: false,
} as const;

const app = {
  // Built here rather than reused: NEXT_PUBLIC_ variables are fixed at build time, and a server
  // already listening could be an older build pointing at Liveblocks itself.
  command: `npm run build && npm run start -- --port ${appPort}`,
  // A production build doesn't read .env.development, so the dev server and its key are set here.
  // The build would otherwise send Next.js's telemetry, which CI's job turns off for every step.
  env: {
    NEXT_PUBLIC_LIVEBLOCKS_BASE_URL: liveblocksDevServerUrl,
    LIVEBLOCKS_SECRET_KEY: LIVEBLOCKS_DEV_SECRET_KEY,
    NEXT_TELEMETRY_DISABLED: '1',
    // The tap guard off: Playwright taps as soon as a control stops moving, which the guard would
    // ignore. Component and motion tests cover it (docs/engineering/testing/end-to-end-testing.md).
    NEXT_PUBLIC_TAP_GUARD: 'off',
  },
  url: appUrl,
  timeout: 240_000,
  reuseExistingServer: false,
} as const;

const testDir = defineBddConfig({
  features: 'e2e/features/*.feature',
  steps: ['e2e/screenplay/fixtures.ts', 'e2e/steps/*.ts'],
});

export default defineConfig<object, CastOptions>({
  testDir,
  outputDir: 'test-results/e2e',
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: {
    baseURL: appUrl,
    // The cast's own option: the tests read the dev server's address from here, not by import.
    liveblocksDevServerUrl,
    trace: 'retain-on-failure',
    // What e2e/screenplay/actor.ts's routes don't see. The resolver rules fail every lookup but
    // the app's and the dev server's, which stops a worker's WebSocket, WebTransport and WebRTC
    // over TCP. They don't stop WebRTC sending UDP to an IP address, which the policy stops.
    launchOptions: {
      args: [
        `--host-resolver-rules=${hostResolverRules([appUrl, liveblocksDevServerUrl])}`,
        '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
      ],
    },
  },
  projects: [
    { name: 'chromium' },
    // Every scenario that opens the app again, in a browser without `Temporal`, as on an iPhone,
    // so the app's polyfill path (src/polyfills/temporal.ts) runs end to end on every run. A
    // scenario tagged @no-browser opens no browser, so a second run would check nothing new.
    {
      name: 'without-temporal',
      use: { browserLacksTemporal: true },
      grepInvert: /@no-browser/,
    },
    // The check that an actor's browser reaches no server but the app and the dev server, by host
    // and port, by any way a page has. It's a tooling test (docs/engineering/testing/tooling-testing.md), run here
    // because it needs the real browser, the actors and the app.
    { name: 'offline', testDir: 'e2e', testMatch: 'offline.spec.ts' },
  ],
  webServer: [...(liveblocksDevServerIsExternal ? [] : [liveblocksDevServer]), app],
});
