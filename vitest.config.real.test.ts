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
    // The config reads it as it loads, in this process: set, it would leave WebKit out.
    const quick = process.env.SPLITSMART_QUICK_TESTS;
    delete process.env.SPLITSMART_QUICK_TESTS;
    onTestFinished(() => {
      if (quick !== undefined) process.env.SPLITSMART_QUICK_TESTS = quick;
    });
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

/** The lines `vitest list --filesOnly` prints for `project`, with SPLITSMART_QUICK_TESTS set to `quick`. */
function listed(project: string, quick: string) {
  const result = spawnSync(
    process.execPath,
    [
      'node_modules/vitest/vitest.mjs',
      'list',
      '--project',
      project,
      '--filesOnly',
      // As above: Vitest refuses V8's coverage for the WebKit instance.
      '--coverage.enabled=false',
    ],
    { encoding: 'utf8', env: { ...process.env, SPLITSMART_QUICK_TESTS: quick } },
  );
  return result.stdout.split('\n');
}

// The Stop hook leaves the motion tests and WebKit out by setting SPLITSMART_QUICK_TESTS=1 (#409),
// which only a fresh load of the config reads, so these list files in a Vitest of their own.
describe("vitest.config.ts's motion project", () => {
  it('runs no files when SPLITSMART_QUICK_TESTS is 1, and every motion file otherwise', () => {
    function motionFiles(quick: string) {
      return listed('motion', quick).filter((line) => line.includes('.motion.browser.test.'));
    }
    expect(motionFiles('1')).toStrictEqual([]);
    expect(motionFiles('')).toContainEqual(
      expect.stringContaining('JoiningScreen.motion.browser.test.tsx'),
    );
  });
});

describe("vitest.config.ts's browser project", () => {
  it('runs in Chromium only when SPLITSMART_QUICK_TESTS is 1, and in WebKit too otherwise', () => {
    function sheet(quick: string) {
      return listed('browser', quick).filter((line) => line.endsWith('Sheet.browser.test.tsx'));
    }
    expect(sheet('1')).toStrictEqual([
      '[browser (chromium)] src/components/ui/Sheet.browser.test.tsx',
    ]);
    expect(sheet('').toSorted()).toStrictEqual([
      '[browser (chromium)] src/components/ui/Sheet.browser.test.tsx',
      '[browser (webkit)] src/components/ui/Sheet.browser.test.tsx',
    ]);
  });
});
