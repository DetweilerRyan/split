import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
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

// A till's module, its test helper, and a test that loads both: the fixture the two configs run on.
const till = `export function change(paid: number, owed: number): number {
  return paid - owed;
}
`;
const tillHelper = `export function sale() {
  return { paid: 500, owed: 350 };
}
`;
const tillTest = `import { expect, it } from 'vitest';

import { change } from './till';
import { sale } from './till.testing';

it('gives change', () => {
  const { paid, owed } = sale();
  expect(change(paid, owed)).toBe(150);
});
`;

/**
 * A temporary root for vitest.config.ts and .oxcraprc.json, holding the till in a folder both
 * cover: the repository's packages, the setup file at the path the `unit` project's `setupFiles`
 * names, a copy of .oxcraprc.json, since a config covers only its own folder, and the help file it
 * names, which oxCrap refuses to run without.
 */
function project() {
  const cwd = realpathSync(mkdtempSync(path.join(tmpdir(), 'splitsmart-coverage-test-')));
  onTestFinished(() => rmSync(cwd, { recursive: true }));
  symlinkSync(path.resolve('node_modules'), path.join(cwd, 'node_modules'), 'dir');
  mkdirSync(path.join(cwd, 'scripts'));
  symlinkSync(
    path.resolve('scripts/property-soak'),
    path.join(cwd, 'scripts/property-soak'),
    'dir',
  );
  copyFileSync('.oxcraprc.json', path.join(cwd, '.oxcraprc.json'));
  mkdirSync(path.join(cwd, 'docs/engineering/testing'), { recursive: true });
  writeFileSync(path.join(cwd, 'docs/engineering/testing/crap-testing-practices.md'), '');
  mkdirSync(path.join(cwd, 'src'));
  writeFileSync(path.join(cwd, 'src/till.ts'), till);
  writeFileSync(path.join(cwd, 'src/till.testing.ts'), tillHelper);
  writeFileSync(path.join(cwd, 'src/till.test.ts'), tillTest);
  return cwd;
}

// Test helpers (`<module>.testing.ts(x)`) are test support code, as tests and stories are, so the
// coverage report leaves them out and oxCrap doesn't score them, as the owner decided on #464.
describe("vitest.config.ts's coverage and .oxcraprc.json", () => {
  it('leave out test helpers, and keep the modules they help test', { timeout: 60_000 }, () => {
    const cwd = project();
    const tests = spawnSync(
      process.execPath,
      [
        path.resolve('node_modules/vitest/vitest.mjs'),
        'run',
        '--config',
        path.resolve('vitest.config.ts'),
        '--root',
        cwd,
        '--project',
        'unit',
      ],
      { cwd, encoding: 'utf8' },
    );
    expect(tests.status, tests.stdout + tests.stderr).toBe(0);
    const report = path.join(cwd, 'coverage/coverage-final.json');
    const covered = Object.keys(
      z.record(z.string(), z.unknown()).parse(JSON.parse(readFileSync(report, 'utf8'))),
    );
    expect(covered).toStrictEqual([path.join(cwd, 'src/till.ts')]);

    // As `npm run oxcrap:app` runs it: the config's `files`, scored against the report it names.
    const crap = spawnSync(
      process.execPath,
      [path.resolve('scripts/oxcrap/oxcrap.ts'), '--verbose'],
      // Colour off, whatever the shell sets, since this reads all that oxCrap prints. With both
      // variables on, Node itself warns on standard error.
      { cwd, encoding: 'utf8', env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' } },
    );
    expect({ status: crap.status, stdout: crap.stdout, stderr: crap.stderr }).toStrictEqual({
      status: 0,
      stdout: `CRAP scores:
src/till.ts:1:8: change: CRAP 1, complexity 1, coverage 100%

No CRAP findings.
`,
      stderr: '',
    });
  });
});
