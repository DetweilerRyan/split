import { describe, expect, it } from 'vitest';

import { argumentsOf, RUNS, shown, testsIn } from './vitest.ts';

describe('argumentsOf', () => {
  it('runs with coverage off, as the advice shows it, without coverage', () => {
    expect(argumentsOf(RUNS.unit, ['src/a.ts'])).toStrictEqual([
      'related',
      '--run',
      '--project',
      'unit',
      '--project',
      'data-service',
      '--coverage.enabled=false',
      '--passWithNoTests',
      'src/a.ts',
    ]);
    expect(shown(RUNS.unit, ['src/a.ts'])).toStrictEqual(argumentsOf(RUNS.unit, ['src/a.ts']));
  });

  it('turns coverage on, into the folder it names, with arguments the advice doesn’t show', () => {
    expect(
      argumentsOf(RUNS.unit, ['src/a.ts'], { report: '/work/unit', extra: ['--reporter=json'] }),
    ).toStrictEqual([
      'related',
      '--run',
      '--project',
      'unit',
      '--project',
      'data-service',
      '--passWithNoTests',
      '--coverage.reportsDirectory=/work/unit',
      '--reporter=json',
      'src/a.ts',
    ]);
    expect(
      argumentsOf(RUNS.toolingUnit, ['scripts/a.ts'], { report: '/work/tooling' }),
    ).toStrictEqual([
      'related',
      '--run',
      '-c',
      'vitest.tooling.config.ts',
      '--passWithNoTests',
      '--coverage.reportsDirectory=/work/tooling',
      'scripts/a.ts',
    ]);
  });

  it('shows every app run, and the tooling unit run, with coverage off', () => {
    for (const run of [RUNS.unit, RUNS.real, RUNS.beside, RUNS.toolingUnit]) {
      expect(run.args).toContain('--coverage.enabled=false');
    }
  });
});

describe('RUNS', () => {
  // The app's config holds the motion and storybook projects, which a run without `--project` would
  // start. A tooling run names its config instead.
  it('names every run’s projects or config, none of them the motion tests’ or the stories’', () => {
    const chosen = Object.values(RUNS).map(({ args }) =>
      args.filter((_, index) => ['--project', '-c'].includes(args[index - 1] ?? '')),
    );

    expect(chosen).toStrictEqual([
      ['unit', 'data-service'],
      ['real'],
      ['unit', 'data-service', 'browser (chromium)'],
      ['vitest.tooling.config.ts'],
      ['vitest.tooling-real.config.ts'],
      ['vitest.tooling-real.config.ts'],
    ]);
  });
});

describe('testsIn', () => {
  it('gives the test files a JSON report says ran, from the root', () => {
    expect(
      testsIn('/repo', {
        testResults: [
          { name: '/repo/src/a.test.ts' },
          { name: '/repo/app/b.test.ts' },
          { name: 3 },
          null,
        ],
      }),
    ).toStrictEqual(['src/a.test.ts', 'app/b.test.ts']);
  });

  it('skips a result that isn’t an object, and gives a Windows path with `/`', () => {
    expect(
      testsIn('/repo', { testResults: [3, { name: String.raw`/repo/src\a.test.ts` }] }),
    ).toStrictEqual(['src/a.test.ts']);
  });

  it.each([undefined, null, 'report', {}, { testResults: 'none' }])(
    'gives none for %j',
    (report) => {
      expect(testsIn('/repo', report)).toStrictEqual([]);
    },
  );
});
