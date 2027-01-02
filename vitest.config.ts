import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { storybookTest } from '@storybook/addon-vitest/vitest-plugin';
import react from '@vitejs/plugin-react';
import { playwright } from '@vitest/browser-playwright';
import { type TestProjectInlineConfiguration, configDefaults, defineConfig } from 'vitest/config';

import { depsCachePerRun } from './scripts/deps-cache-per-run';
import { logFailedRequests } from './scripts/log-failed-requests';
import { serveInstalledPackages } from './scripts/serve-installed-packages';

// The app's tests, in projects chosen by file name, and one, `polyfill`, that reruns the domain's,
// sync's and services' unit tests on temporal-polyfill;
// docs/engineering/testing/testing-conventions.md says which a test belongs in.
// `<module>.browser.test.ts(x)` runs in headless Chromium and WebKit through Playwright, and so
// does `<module>.motion.browser.test.ts(x)`, in a project of its own, `motion`, one file at a
// time; `<module>.real.test.ts` and `<module>.real.property.test.ts` run in Node with
// real programs and files, and every other `<module>.test.ts(x)` runs in Node,
// `<module>.property.test.ts` included, apart from those in convex/, which run in a project of their
// own, `data-service`. Only the unit and data-service projects and the browser project's Chromium run count
// towards the coverage report oxCrap reads: `npm test` runs `real`, `polyfill` and the
// WebKit run in a second pass with coverage off, as
// docs/engineering/testing/crap-testing-practices.md says, since V8's coverage reads only
// Chromium. `npm test` leaves out three projects: `motion`, which `npm run test:motion` and
// `npm run test:motion:changed` run, as docs/engineering/testing/motion-testing.md#running-them
// says; `storybook`, the stories, which `npm run test:stories` and `npm run test:stories:changed`
// run, as docs/engineering/stories.md#running-them says; and `service`, `<module>.service.test.ts`, tests against a local copy of a service the
// app's server calls, which `npm run test:service` runs, since they need Docker. The tooling's
// Vitest tests are vitest.tooling.config.ts's and vitest.tooling-real.config.ts's, which `npm run
// test:tooling` runs.
const browserTests = ['**/*.browser.test.ts', '**/*.browser.test.tsx'] as const;
const motionTests = ['**/*.motion.browser.test.ts', '**/*.motion.browser.test.tsx'] as const;
const realTests = ['**/*.real.test.ts', '**/*.real.property.test.ts'] as const;
const serviceTests = ['**/*.service.test.ts'] as const;
// The tests of the data service's functions, in convex/, which run in a project of their own.
const dataServiceTests = ['convex/**/*.test.ts'] as const;
// Branch worktrees live inside the checkout (docs/delivery/starting-work.md). Without this, a
// run from one checkout also runs every worktree's copy of the tests.
const ignored = [
  ...configDefaults.exclude,
  '**/.next/**',
  '**/.claude/worktrees/**',
  // Stryker's sandbox, a copy of the repository while a mutation run is going.
  '**/.stryker-tmp/**',
  // vitest.tooling.config.ts's.
  'scripts/**',
  'rev-dep.config.real.test.ts',
  'oxlintrc.real.test.ts',
  'vitest.config.real.test.ts',
  'e2e/thisMachine.test.ts',
];
// Where each run of the browser projects keeps its own dependency cache, so a second run in this
// checkout can't delete the one a first run is serving from (#227).
const runs = fileURLToPath(new URL('./node_modules/.vite/runs', import.meta.url));

/**
 * A project of the app's tests in headless Chromium and WebKit, as `browser` and `motion` are:
 * `test` names it and says which files it runs, and how. Each browser is an instance of its own,
 * named `<project> (chromium)` and `<project> (webkit)`.
 */
function inBrowsers(test: {
  readonly name: string;
  readonly include: readonly string[];
  readonly exclude: readonly string[];
  readonly fileParallelism?: boolean;
  readonly sequence?: { readonly groupOrder: number };
  /** The browser's reduced-motion setting each test file starts with. */
  readonly reducedMotion: 'reduce' | 'no-preference';
}): TestProjectInlineConfiguration {
  const { reducedMotion, ...options } = test;
  return {
    extends: true,
    // There is no `process` in the browser. Next replaces each `process.env.NEXT_PUBLIC_*` the
    // app reads with its value when it builds, so the room's composition root can run here. It
    // won't start without the data service's address, so it gets one nothing answers: browsers
    // refuse to connect to port 1. The rest are as if unset, which leaves the tap guard on.
    // The home page renders on the server, where Vercel sets the production host; unset, it
    // shows a local build's MCP address.
    define: {
      'process.env.NEXT_PUBLIC_CONVEX_URL': JSON.stringify('http://127.0.0.1:1'),
      'process.env.NEXT_PUBLIC_LIVEBLOCKS_BASE_URL': 'undefined',
      'process.env.NEXT_PUBLIC_TAP_GUARD': 'undefined',
      'process.env.VERCEL_PROJECT_PRODUCTION_URL': 'undefined',
    },
    // Logs each request the test server fails, so a test file that fails to import says why (#227).
    plugins: [logFailedRequests(), depsCachePerRun(runs)],
    // Bundle these before the first test. Found partway through a run instead, Vite
    // reloads the page and loads a second copy of React. Each run's cache folder starts empty
    // (`depsCachePerRun`), but a reused process number finds a dead run's, which can lack a
    // package a new import needs. `force` rebuilds it, as CI's empty cache does, for about 0.2 s.
    optimizeDeps: {
      force: true,
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-dev-runtime',
        'lucide-react',
        'next/link',
      ],
    },
    test: {
      ...options,
      include: [...test.include],
      exclude: [...test.exclude],
      // Loads the app's stylesheet once, for every test, so visibility reflects the real styles.
      setupFiles: ['app/browser-tests.setup.ts'],
      browser: {
        enabled: true,
        headless: true,
        // The same locale and time zone on every machine, so a test can expect a time written
        // as the person reads it, such as "2:05 PM", from a fixed instant. `reducedMotion` is the
        // project's: `browser` runs under reduced motion and `motion` without it (#438).
        provider: playwright({
          contextOptions: { locale: 'en-US', timezoneId: 'UTC', reducedMotion },
        }),
        // WebKit is Playwright's Linux build, not Safari: it catches the engine's own bugs, not an
        // iPhone's (docs/engineering/testing/testing-conventions.md#which-browsers-the-tests-run-in).
        instances: [{ browser: 'chromium' }, { browser: 'webkit' }],
        // Lets a test turn the browser's reduced-motion setting on and off, to check what
        // changes instantly under it. app/browser-commands.d.ts declares it for the tests.
        commands: {
          emulateReducedMotion: async ({ page }, reduce: boolean) => {
            await page.emulateMedia({ reducedMotion: reduce ? 'reduce' : 'no-preference' });
          },
          // Holds a key down as a keyboard repeats it, at a common default: a repeat 500 ms after
          // the press, then one 33 ms after each, `repeats` in all, then lets it go.
          holdKey: async ({ page }, key: string, repeats: number) => {
            try {
              await page.keyboard.down(key);
              await delay(500);
              for (let repeat = 0; repeat < repeats; repeat += 1) {
                await page.keyboard.down(key);
                await delay(33);
              }
            } finally {
              await page.keyboard.up(key);
            }
          },
        },
      },
    },
  };
}

export default defineConfig({
  // Compile components and hooks with the React Compiler, as next.config.ts does for the app
  // (`reactCompiler: true`), so tests see the same memoization users get. The compiler has to
  // run first; plugins listed here run before plugin-react's own transforms.
  // `serveInstalledPackages` lets the browser projects' server serve packages from a `node_modules`
  // outside this checkout, as a worktree without its own uses (#445).
  plugins: [
    react({ babel: { plugins: ['babel-plugin-react-compiler'] } }),
    serveInstalledPackages(),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
    dedupe: ['yjs'],
  },
  test: {
    // A run with coverage writes coverage/coverage-final.json, which `npm run oxcrap` reads to score
    // each function in src/, app/ and convex/. A run whose tests fail writes no report, and the folder is
    // emptied at the start of each run, so a report never outlives the run that made it.
    coverage: {
      enabled: true,
      provider: 'v8',
      reporter: ['json'],
      reportsDirectory: 'coverage',
      // Code only. Vitest's coverage provider transforms each included file no test loaded, so a
      // wider glob would take in the Markdown beside the code, which its parser fails on, printing
      // an error for each file (#423). These are the globs of .oxcraprc.json's `files`, so the
      // report holds what oxCrap scores.
      include: ['src/**/*.{ts,tsx}', 'app/**/*.{ts,tsx}', 'convex/**/*.ts'],
      // Stories aren't tests of themselves, and their project runs with coverage off. Test helpers
      // (`<module>.testing.ts(x)`) are test support code, as tests are, so .oxcraprc.json doesn't
      // score them either.
      // convex/_generated/ is written by a tool, and holds no function of ours.
      exclude: [
        '**/*.test.ts',
        '**/*.test.tsx',
        '**/*.stories.tsx',
        '**/*.testing.*',
        'convex/_generated/**',
      ],
    },
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          environment: 'node',
          include: ['**/*.test.ts', '**/*.test.tsx'],
          exclude: [
            ...ignored,
            ...browserTests,
            ...realTests,
            ...serviceTests,
            ...dataServiceTests,
          ],
          // Soaks property tests when PROPERTY_SOAK_SECONDS is set, and replays an input when
          // PROPERTY_SEED is; otherwise does nothing.
          // docs/engineering/testing/property-testing.md says when to soak;
          // scripts/property-soak/README.md, how.
          setupFiles: ['scripts/property-soak/property-soak.setup.ts'],
        },
      },
      {
        extends: true,
        test: {
          // The tests of the data service's functions, in the environment their guide names
          // (docs/engineering/convex.md).
          name: 'data-service',
          environment: 'edge-runtime',
          include: [...dataServiceTests],
          exclude: ignored,
          setupFiles: ['scripts/property-soak/property-soak.setup.ts'],
        },
      },
      {
        extends: true,
        test: {
          // The domain's, sync's and services' tests again, with temporal-polyfill's `Temporal` in
          // place of Node's, as on an iPhone. `npm test` runs it with `real`, since its coverage repeats `unit`'s.
          name: 'polyfill',
          environment: 'node',
          include: [
            'src/domain/**/*.test.ts',
            'src/sync/**/*.test.ts',
            'src/services/**/*.test.ts',
          ],
          exclude: [...ignored, ...browserTests, ...realTests, ...serviceTests],
          setupFiles: [
            'scripts/property-soak/property-soak.setup.ts',
            'src/polyfills/temporal.setup.ts',
          ],
        },
      },
      {
        extends: true,
        test: {
          name: 'real',
          environment: 'node',
          include: [...realTests],
          exclude: ignored,
          setupFiles: ['scripts/property-soak/property-soak.setup.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'service',
          environment: 'node',
          include: [...serviceTests],
          exclude: ignored,
          // Starts Liveblocks' dev server in Docker, unless CI names its own.
          globalSetup: ['app/service-tests.global-setup.ts'],
        },
      },
      inBrowsers({
        name: 'browser',
        include: [...browserTests],
        exclude: [...ignored, ...motionTests],
        // Under reduced motion, as a person can choose, so nothing a test checks waits for an
        // animation, a sheet's rise or a smooth scroll. Only the motion project plays motion, on
        // real time (#438, docs/engineering/testing/testing-conventions.md).
        reducedMotion: 'reduce',
      }),
      inBrowsers({
        name: 'motion',
        include: [...motionTests],
        exclude: ignored,
        // A motion test times what the page plays over windows of real time, so a busy machine can
        // make it miss a frame. Its files run one at a time, one browser after the other, and after
        // any other project in the same run, so no other test file of the run shares the machine
        // with it.
        fileParallelism: false,
        sequence: { groupOrder: 1 },
        reducedMotion: 'no-preference',
      }),
      {
        extends: true,
        // Each story in .storybook/main.ts's `stories` as a test: it renders, its `play` passes,
        // and axe finds no violation. docs/engineering/stories.md says what they're for.
        // `depsCachePerRun` comes after the addon, so its `cacheDir` replaces the addon's.
        // `logFailedRequests` is here for the reason given at the browser projects.
        plugins: [
          storybookTest({ configDir: fileURLToPath(new URL('./.storybook', import.meta.url)) }),
          logFailedRequests(),
          depsCachePerRun(runs),
        ],
        // This project's dependency cache folder is apart from the browser project's, so that
        // project's `force` doesn't reach it. It's here for the reason given there.
        optimizeDeps: { force: true },
        test: {
          name: 'storybook',
          // The framework's Vitest aliases send `react` to Next's own copy of React by prefix, which
          // breaks the compiler's `react/compiler-runtime` import. This sends it to that copy too.
          alias: {
            'react/compiler-runtime': fileURLToPath(
              import.meta.resolve('next/dist/compiled/react/compiler-runtime.js'),
            ),
          },
          browser: {
            enabled: true,
            headless: true,
            // The browser project's locale and time zone, so a story shows the same text everywhere.
            provider: playwright({ contextOptions: { locale: 'en-US', timezoneId: 'UTC' } }),
            instances: [{ browser: 'chromium' }],
          },
        },
      },
    ],
  },
});
