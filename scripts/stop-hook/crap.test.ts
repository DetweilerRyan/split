import { describe, expect, it } from 'vitest';

import { CONFIGS, crap, loadedIn, scoredBy, scores, unscored } from './crap.ts';

/** The repository's app config, as it was on 2026-12-18. */
const APP = `{
  // Comments and trailing commas, as oxCrap reads them.
  "files": ["src/**/*.{ts,tsx}", "app/**/*.{ts,tsx}"],
  "ignorePatterns": ["node_modules/", ".*/", "*.test.*", "*.spec.*", "*.stories.*", "*.testing.*",],
}`;
/** oxCrap's own config, as it was on 2026-12-18. */
const TOOLING = `{
  "files": ["**/*.ts"],
  "ignorePatterns": ["node_modules/", ".*/", "*.test.*", "*.spec.*", "features/"],
}`;

describe('scores', () => {
  it('scores what the config’s files match and its ignore patterns don’t', () => {
    const app = scores(CONFIGS.app, APP);

    expect(
      [
        'src/grade.ts',
        'app/r/[room]/Card.tsx',
        'src/grade.test.ts',
        'src/Card.stories.tsx',
        'src/list.testing.ts',
        'src/.hidden/rate.ts',
        'src/grade.js',
        'scripts/tool.ts',
      ].filter(app),
    ).toStrictEqual(['src/grade.ts', 'app/r/[room]/Card.tsx']);
  });

  it('reads a config’s paths from its own folder', () => {
    const tooling = scores(CONFIGS.tooling, TOOLING);

    expect(
      [
        'scripts/oxcrap/check.ts',
        'scripts/oxcrap/sub/deep.ts',
        'scripts/oxcrap/check.test.ts',
        'scripts/oxcrap/features/steps.ts',
        'scripts/tool.ts',
        'src/grade.ts',
      ].filter(tooling),
    ).toStrictEqual(['scripts/oxcrap/check.ts', 'scripts/oxcrap/sub/deep.ts']);
  });

  it('takes oxCrap’s defaults for what a config doesn’t set', () => {
    const app = scores(CONFIGS.app, '{}');

    expect(['src/a.js', 'src/a.test.ts', '.cache/a.ts', 'README.md'].filter(app)).toStrictEqual([
      'src/a.js',
    ]);
  });

  it('scores nothing without the config', () => {
    expect(scores(CONFIGS.app, undefined)('src/grade.ts')).toBe(false);
  });

  it('refuses a config that isn’t JSON, or whose lists aren’t of strings', () => {
    expect(() => scores(CONFIGS.app, '{ "files": [')).toThrow(".oxcraprc.json isn't valid JSON.");
    expect(() => scores(CONFIGS.tooling, '{ "files": "**/*.ts" }')).toThrow(
      `scripts/oxcrap/.oxcraprc.json's "files" isn't a list of strings.`,
    );
    expect(() => scores(CONFIGS.app, '{ "ignorePatterns": [1] }')).toThrow(
      `.oxcraprc.json's "ignorePatterns" isn't a list of strings.`,
    );
  });
});

describe('scoredBy', () => {
  it('says which config scores a file, from each config’s text', () => {
    const configs: Readonly<Record<string, string>> = {
      '.oxcraprc.json': APP,
      'scripts/oxcrap/.oxcraprc.json': TOOLING,
    };
    const scored = scoredBy((path) => configs[path]);

    expect(
      ['src/grade.ts', 'scripts/oxcrap/check.ts', 'scripts/tool.ts'].map(scored),
    ).toStrictEqual(['app', 'tooling', undefined]);
  });
});

describe('loadedIn', () => {
  it('counts a file loaded when the report shows any of its statements run', () => {
    const loaded = loadedIn(
      {
        '/repo/src/run.ts': { s: { 0: 0, 1: 2 } },
        '/repo/src/idle.ts': { s: { 0: 0 } },
        '/repo/src/odd.ts': { s: 'none' },
        '/repo/src/bare.ts': 3,
      },
      (file) => `/repo/${file}`,
    );

    expect(
      ['src/run.ts', 'src/idle.ts', 'src/odd.ts', 'src/bare.ts', 'src/gone.ts'].filter(loaded),
    ).toStrictEqual(['src/run.ts']);
  });

  it('matches a report’s Windows path written with either separator', () => {
    const loaded = loadedIn(
      { 'C:/repo/src/run.ts': { s: { 0: 1 } } },
      () => String.raw`C:\repo\src\run.ts`,
    );

    expect(loaded('src/run.ts')).toBe(true);
  });

  it.each([undefined, null, 'report'])('counts nothing loaded with no report, %j', (report) => {
    expect(loadedIn(report, (file) => file)('src/run.ts')).toBe(false);
  });
});

describe('crap', () => {
  const findings = { status: 1, stdout: '', output: 'CRAP findings:\nsrc/a.ts:1:8: a: CRAP 56' };
  const passing = { status: 0, stdout: '', output: 'No CRAP findings.' };

  it('runs oxCrap on the loaded files alone, naming them on its command line after the config and report', () => {
    const runs: (readonly string[])[] = [];

    const sections = crap(
      (args) => {
        runs.push(args);
        return findings;
      },
      CONFIGS.tooling,
      '/work/tooling/coverage-final.json',
      ['scripts/oxcrap/a.ts', 'scripts/oxcrap/b.ts'],
      (file) => file.endsWith('a.ts'),
    );

    expect(runs).toStrictEqual([
      [
        'scripts/oxcrap/oxcrap.ts',
        '-c',
        'scripts/oxcrap/.oxcraprc.json',
        '--coverage',
        '/work/tooling/coverage-final.json',
        'scripts/oxcrap/a.ts',
      ],
    ]);
    expect(sections).toStrictEqual([
      "oxCrap reports on the changed files, with the coverage of only the tests the hook ran; `npm run test:tooling && npm run oxcrap:tooling` scores them with every test's:\nCRAP findings:\nsrc/a.ts:1:8: a: CRAP 56",
      'No test this stop ran loads scripts/oxcrap/b.ts; `npm run test:tooling && npm run oxcrap:tooling` scores it.',
    ]);
  });

  it('says nothing when oxCrap finds nothing', () => {
    expect(
      crap(
        () => passing,
        CONFIGS.app,
        '/r.json',
        ['src/a.ts'],
        () => true,
      ),
    ).toStrictEqual([]);
  });

  it('runs no oxCrap when no file was loaded', () => {
    const sections = crap(
      () => {
        throw new Error('oxCrap ran');
      },
      CONFIGS.app,
      '/r.json',
      ['src/a.ts'],
      () => false,
    );

    expect(sections).toStrictEqual([
      'No test this stop ran loads src/a.ts; `npm test && npm run oxcrap:app` scores it.',
    ]);
  });
});

describe('unscored', () => {
  it('says why only when a test failed and there were files to score', () => {
    expect(unscored(['src/a.ts'], false)).toStrictEqual([
      "oxCrap didn't score src/a.ts, since a test this stop ran fails. It scores it at the next stop whose tests all pass.",
    ]);
    expect(unscored(['src/a.ts'], true)).toStrictEqual([]);
    expect(unscored([], false)).toStrictEqual([]);
  });
});
