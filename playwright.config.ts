import { defineConfig } from '@playwright/test';
import { defineBddConfig } from 'playwright-bdd';

import type { CastOptions } from './e2e/screenplay/fixtures';
import { hostResolverRules } from './e2e/thisMachine';
import { CONVEX_E2E_PORT } from './test-environment/convexBackend';

// End-to-end acceptance tests: Gherkin features in e2e/features, run by Playwright Test through
// playwright-bdd. docs/engineering/testing/end-to-end-testing.md says how to write them. The app and
// the Convex backend it syncs through stay on this machine, so a run makes no request to the
// internet.
const appPort = 3100;
const appUrl = `http://localhost:${appPort}`;
const roomServerUrl = `http://127.0.0.1:${CONVEX_E2E_PORT}`;

const app = {
  // The app beside a Convex backend of this run's own, which it starts first. Built here rather
  // than reused: NEXT_PUBLIC_ variables are fixed at build time, and a server already listening
  // could be an older build pointing at another backend.
  command: `node test-environment/appWithConvex.ts start --port ${appPort}`,
  // The build would otherwise send Next.js's telemetry, which CI's job turns off for every step.
  env: {
    NEXT_TELEMETRY_DISABLED: '1',
    // The tap guard off: Playwright taps as soon as a control stops moving, which the guard would
    // ignore. Component and motion tests cover it (docs/engineering/testing/end-to-end-testing.md).
    NEXT_PUBLIC_TAP_GUARD: 'off',
  },
  url: appUrl,
  timeout: 240_000,
  // Asked to stop, so it stops its backend and deletes what that stored.
  gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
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
    // The cast's own option: the tests read the backend's address from here, not by import.
    roomServerUrl,
    trace: 'retain-on-failure',
    // What e2e/screenplay/actor.ts's routes don't see. The resolver rules fail every lookup but
    // the app's and the backend's, which stops a worker's WebSocket, WebTransport and WebRTC
    // over TCP. They don't stop WebRTC sending UDP to an IP address, which the policy stops.
    launchOptions: {
      args: [
        `--host-resolver-rules=${hostResolverRules([appUrl, roomServerUrl])}`,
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
    // The check that an actor's browser reaches no server but the app and the backend, by host
    // and port, by any way a page has. It's a tooling test (docs/engineering/testing/tooling-testing.md), run here
    // because it needs the real browser, the actors and the app.
    { name: 'offline', testDir: 'e2e', testMatch: 'offline.spec.ts' },
  ],
  webServer: [app],
});
