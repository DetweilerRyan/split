import { spawnSync } from 'node:child_process';
import { hostname } from 'node:os';
import path from 'node:path';

import { describe, expect, it, onTestFinished } from 'vitest';
import { createVitest } from 'vitest/node';

// vitest.config.ts's browser projects must each keep their dependency cache in this run's own
// folder (#227). Storybook's addon sets a `cacheDir` of its own, so this fails if the addon's comes
// to win over scripts/deps-cache-per-run.ts's.
describe('vitest.config.ts', () => {
  it("keeps each browser project's dependency cache in this run's own folder", async () => {
    const vitest = await createVitest(
      {
        config: 'vitest.config.ts',
        project: ['browser', 'motion', 'storybook'],
        watch: false,
        // Vitest refuses V8's coverage for a WebKit instance, as `npm test`'s second pass runs them.
        coverage: { enabled: false },
      },
      { logLevel: 'silent' },
    );
    onTestFinished(async () => {
      await vitest.close();
    });
    const own = path.resolve('node_modules/.vite/runs', `${hostname()}-${String(process.pid)}`);
    const caches = Object.fromEntries(
      vitest.projects.map((project) => [
        project.name,
        path.dirname(path.dirname(project.vite.config.cacheDir)),
      ]),
    );
    expect(caches).toStrictEqual({
      'browser (chromium)': own,
      'browser (webkit)': own,
      'motion (chromium)': own,
      'motion (webkit)': own,
      'storybook (chromium)': own,
    });
  });
});

// The Stop hook leaves the motion tests out by setting SPLITSMART_SKIP_MOTION=1 (#409), which only
// a fresh load of the config reads, so this lists the motion project's files in a Vitest of its own.
describe("vitest.config.ts's motion project", () => {
  /** The motion files Vitest finds, with SPLITSMART_SKIP_MOTION set to `skip`. */
  function motionFiles(skip: string) {
    const result = spawnSync(
      process.execPath,
      [
        'node_modules/vitest/vitest.mjs',
        'list',
        '--project',
        'motion',
        '--filesOnly',
        // As above: Vitest refuses V8's coverage for the WebKit instance.
        '--coverage.enabled=false',
      ],
      { encoding: 'utf8', env: { ...process.env, SPLITSMART_SKIP_MOTION: skip } },
    );
    return result.stdout.split('\n').filter((line) => line.includes('.motion.browser.test.'));
  }

  it('runs no files when SPLITSMART_SKIP_MOTION is 1, and every motion file otherwise', () => {
    expect(motionFiles('1')).toStrictEqual([]);
    expect(motionFiles('')).toContainEqual(
      expect.stringContaining('JoiningScreen.motion.browser.test.tsx'),
    );
  });
});
