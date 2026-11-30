import { defineConfig } from '@playwright/test';
import { defineBddConfig } from 'playwright-bdd';
import type { CastOptions } from './e2e/screenplay/fixtures';

// End-to-end acceptance tests: Gherkin features in e2e/features, run by Playwright Test through
// playwright-bdd. docs/engineering/testing/end-to-end-testing.md says how to write them. Both servers
// are started here and stay on this machine, so a run makes no request to the internet.
const appPort = 3100;
const signalingPort = 4455;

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
    baseURL: `http://localhost:${appPort}`,
    trace: 'retain-on-failure',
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
  ],
  webServer: [
    {
      // y-webrtc's own signaling server, so peers find each other without the public ones.
      command: 'node node_modules/y-webrtc/bin/server.js',
      env: { PORT: String(signalingPort) },
      url: `http://localhost:${signalingPort}`,
      reuseExistingServer: false,
    },
    {
      // Built here rather than reused: NEXT_PUBLIC_ variables are fixed at build time, and a
      // server already listening could be an older build pointing at the public servers.
      command: `npm run build && npm run start -- --port ${appPort}`,
      env: { NEXT_PUBLIC_WEBRTC_SIGNALING_URLS: `ws://localhost:${signalingPort}` },
      url: `http://localhost:${appPort}`,
      timeout: 240_000,
      reuseExistingServer: false,
    },
  ],
});
