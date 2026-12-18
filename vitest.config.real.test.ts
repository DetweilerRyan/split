import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { hostname, tmpdir } from 'node:os';
import path from 'node:path';

import { describe, expect, it, onTestFinished } from 'vitest';
import { createVitest } from 'vitest/node';
import { z } from 'zod';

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

// Test helpers (`<module>.testing.ts(x)`) are test support code, as tests and stories are, so the
// coverage report leaves them out and oxCrap doesn't score them, as the owner decided on #464.
describe("vitest.config.ts's coverage and .oxcraprc.json", () => {
  it('leave out test helpers, and keep the modules they help test', { timeout: 60_000 }, () => {
    const reports = mkdtempSync(path.join(tmpdir(), 'splitsmart-coverage-test-'));
    onTestFinished(() => rmSync(reports, { recursive: true }));
    // retainedCache.test.ts imports retainedCache.testing.ts.
    const tests = spawnSync(
      process.execPath,
      [
        'node_modules/vitest/vitest.mjs',
        'run',
        '--project',
        'unit',
        `--coverage.reportsDirectory=${reports}`,
        'src/utils/retainedCache.test.ts',
      ],
      { encoding: 'utf8' },
    );
    expect(tests.status, tests.stdout + tests.stderr).toBe(0);
    const report = path.join(reports, 'coverage-final.json');
    const covered = Object.keys(
      z.record(z.string(), z.unknown()).parse(JSON.parse(readFileSync(report, 'utf8'))),
    );
    expect(covered).toContainEqual(path.resolve('src/utils/retainedCache.ts'));
    expect(covered.filter((file) => file.includes('.testing.'))).toStrictEqual([]);

    // A folder named on the command line keeps .oxcraprc.json's `ignorePatterns`.
    const crap = spawnSync(
      process.execPath,
      ['scripts/oxcrap/oxcrap.ts', '--verbose', '--coverage', report, 'src/utils'],
      { encoding: 'utf8' },
    );
    expect(crap.stdout).toContain('src/utils/retainedCache.ts:');
    expect(crap.stdout).not.toContain('.testing.');
  });
});
