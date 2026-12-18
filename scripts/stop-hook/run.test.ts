import { describe, expect, it } from 'vitest';

import type { Stop } from './changes.ts';
import type { Result } from './command.ts';
import { run, type Tools } from './run.ts';
import { repository } from './select.testing.ts';

const passed: Result = { status: 0, stdout: '', output: '' };
const FAIL: Result = { status: 1, stdout: '', output: 'FAIL adds up' };

/** What the fakes were asked to do, and what they answer. */
type Options = {
  /** The repository's files, for the plan. The changed files by default. */
  readonly files?: readonly string[];
  readonly imports?: Readonly<Record<string, readonly string[]>>;
  /** The npm scripts that fail. */
  readonly npmFails?: readonly string[];
  /** Fails a Vitest run whose arguments include this. */
  readonly vitestFails?: string;
  readonly oxcrap?: Result;
  /** The JSON in each file the hook reads: coverage and JSON reports. */
  readonly reports?: Readonly<Record<string, unknown>>;
  readonly recordFails?: boolean;
};

/** Fake tools for a stop whose changes are `changes`, and the calls made to them, in order. */
function fakes(changes: Stop | undefined, options: Options = {}) {
  const calls: string[] = [];
  const files = options.files ?? (changes?.since === undefined ? [] : changes.files);
  const tools: Tools = {
    changes: {
      recordStart: (cwd, session) => {
        calls.push(`record ${cwd} ${String(session)}`);
        if (options.recordFails === true) throw new Error('EEXIST');
      },
      atStop: (cwd, session) => {
        calls.push(`changes ${cwd} ${String(session)}`);
        return changes;
      },
    },
    lookup: () => repository(files, options.imports),
    npm: (_, script) => {
      calls.push(`npm ${script}`);
      return options.npmFails?.includes(script) === true
        ? { ...FAIL, output: `${script} fails` }
        : passed;
    },
    vitest: (_, args) => {
      calls.push(`vitest ${args.join(' ')}`);
      const fails =
        options.vitestFails !== undefined && args.join(' ').includes(options.vitestFails);
      return fails ? FAIL : passed;
    },
    oxcrap: (_, args) => {
      calls.push(`oxcrap ${args.join(' ')}`);
      return options.oxcrap ?? passed;
    },
    folder: () => {
      calls.push('folder');
      return '/work';
    },
    remove: (folder) => calls.push(`remove ${folder}`),
    readJson: (path) => options.reports?.[path],
    realpath: (path) => path,
  };
  return { tools, calls };
}

/** A stop at which `files` changed since the session's last one, in /repo. */
function changed(...files: readonly string[]): Stop {
  return { root: '/repo', since: "this session's last stop, or its start", files };
}

/** A coverage report in which each of `files`, in /repo, ran a line. */
function coverageOf(...files: readonly string[]) {
  return Object.fromEntries(files.map((file) => [`/repo/${file}`, { s: { 0: 1 } }]));
}

const stop = { hook_event_name: 'Stop', stop_hook_active: false, session_id: 'session-1' };
const UNIT =
  'vitest related --run --project unit --passWithNoTests --coverage.reportsDirectory=/work/unit --reporter=default --reporter=json --outputFile.json=/work/unit.json';
const REAL = 'vitest related --run --project real --coverage.enabled=false --passWithNoTests';
const BESIDE =
  'vitest run --project unit --project browser (chromium) --project motion (chromium) --passWithNoTests --coverage.reportsDirectory=/work/browser';
const ENDING =
  "The hook checked only what changed since this session's last stop, or its start; the definition of done runs every check.\nThis is advice; the definition of done fails on each of these.";

describe('run, as a session starts', () => {
  it('records the working copy in the input’s folder, or the hook’s, and says nothing', () => {
    const { tools, calls } = fakes(undefined);

    expect(
      run({ hook_event_name: 'SessionStart', session_id: 's', cwd: '/there' }, '/here', tools),
    ).toStrictEqual({});
    expect(run({ hook_event_name: 'SessionStart' }, '/here', tools)).toStrictEqual({});
    expect(calls).toStrictEqual(['record /there s', 'record /here undefined']);
  });

  it('says why it couldn’t record on standard error, not to Claude', () => {
    const { tools } = fakes(undefined, { recordFails: true });

    expect(run({ hook_event_name: 'SessionStart' }, '/here', tools)).toStrictEqual({
      error: "The Stop hook couldn't run: EEXIST",
    });
  });
});

describe('run, as a session stops', () => {
  it('says nothing, and runs nothing, when Claude is already continuing because of a stop hook', () => {
    const { tools, calls } = fakes(changed('src/grade.ts'));

    expect(run({ stop_hook_active: true }, '/repo', tools)).toStrictEqual({});
    expect(calls).toStrictEqual([]);
  });

  it('says nothing outside a repository, and when nothing in the app or tooling changed', () => {
    const outside = fakes(undefined);
    const docs = fakes(changed('README.md', 'docs/guide.test.ts'));

    expect(run(stop, '/repo', outside.tools)).toStrictEqual({});
    expect(run(stop, '/repo', docs.tools)).toStrictEqual({});
    expect(docs.calls).toStrictEqual(['changes /repo session-1']);
  });

  it('says it has nothing to compare with, and runs nothing', () => {
    const { tools, calls } = fakes({ root: '/repo', since: undefined });

    expect(run(stop, '/repo', tools)).toStrictEqual({
      advice: "The Stop hook couldn't find origin/main or main to compare with.",
    });
    expect(calls).toStrictEqual(['changes /repo session-1']);
  });

  it('runs lint, the tests a changed module affects, oxCrap on it with their coverage, and the entry imports check', () => {
    const { tools, calls } = fakes(changed('src/grade.ts'), {
      reports: { '/work/unit/coverage-final.json': coverageOf('src/grade.ts') },
    });

    expect(run(stop, '/repo', tools)).toStrictEqual({});
    expect(calls).toStrictEqual([
      'changes /repo session-1',
      'npm lint',
      'folder',
      `${UNIT} src/grade.ts`,
      `${REAL} src/grade.ts`,
      'oxcrap scripts/oxcrap/oxcrap.ts --coverage /work/unit/coverage-final.json src/grade.ts',
      'remove /work',
      'npm check:entry-imports',
    ]);
  });

  it('runs the unit tests again with the browser tests, so oxCrap reads one report of both', () => {
    const { tools, calls } = fakes(changed('app/card/Card.tsx'), {
      files: ['app/card/Card.tsx', 'app/card/Card.browser.test.tsx', 'app/card/Card.stories.tsx'],
      reports: {
        '/work/unit.json': { testResults: [{ name: '/repo/app/card/useCard.test.ts' }] },
        '/work/browser/coverage-final.json': coverageOf('app/card/Card.tsx'),
      },
    });

    run(stop, '/repo', tools);

    expect(calls.filter((call) => /^(vitest|oxcrap)/.test(call))).toStrictEqual([
      `${UNIT} app/card/Card.tsx`,
      `${REAL} app/card/Card.tsx`,
      `${BESIDE} app/card/Card.browser.test.tsx app/card/useCard.test.ts`,
      'vitest run --project storybook --coverage.enabled=false --passWithNoTests app/card/Card.stories.tsx',
      'oxcrap scripts/oxcrap/oxcrap.ts --coverage /work/browser/coverage-final.json app/card/Card.tsx',
    ]);
  });

  it('doesn’t run the unit tests again when nothing beside the change is scored', () => {
    const { tools, calls } = fakes(changed('app/card/Card.testing.ts'), {
      files: ['app/card/Card.testing.ts', 'app/card/Card.browser.test.tsx'],
      reports: { '/work/unit.json': { testResults: [{ name: '/repo/app/card/useCard.test.ts' }] } },
    });

    run(stop, '/repo', tools);

    expect(calls).toContain(`${BESIDE} app/card/Card.browser.test.tsx`);
    expect(calls.filter((call) => call.startsWith('oxcrap'))).toStrictEqual([]);
  });

  it('gives lint’s failure first, then the tests’, why oxCrap didn’t score, and the entry imports check’s last', () => {
    const { tools, calls } = fakes(changed('src/grade.ts'), {
      npmFails: ['lint', 'check:entry-imports'],
      vitestFails: '--project unit',
    });

    expect(run(stop, '/repo', tools)).toStrictEqual({
      advice:
        '`npm run lint` fails. Fix it first:\nlint fails\n\n' +
        'The unit tests the changes affect fail. Run them again with `npx vitest related --run --project unit --coverage.enabled=false --passWithNoTests src/grade.ts`:\nFAIL adds up\n\n' +
        "oxCrap didn't score src/grade.ts, since a test run that fails writes no coverage report.\n\n" +
        '`npm run check:entry-imports` fails:\ncheck:entry-imports fails\n\n' +
        ENDING,
    });
    expect(calls.filter((call) => call.startsWith('oxcrap'))).toStrictEqual([]);
  });

  it('runs no oxCrap when a browser test beside the change fails, and says why', () => {
    const { tools, calls } = fakes(changed('app/card/Card.tsx'), {
      files: ['app/card/Card.tsx', 'app/card/Card.browser.test.tsx'],
      vitestFails: 'browser (chromium)',
    });

    const { advice } = run(stop, '/repo', tools);

    expect(advice).toContain(
      'The tests beside the changes fail. Run them again with `npx vitest run --project unit --project "browser (chromium)" --project "motion (chromium)" --coverage.enabled=false --passWithNoTests app/card/Card.browser.test.tsx`:\nFAIL adds up',
    );
    expect(advice).toContain(
      "oxCrap didn't score app/card/Card.tsx, since a test run that fails writes no coverage report.",
    );
    expect(calls.filter((call) => call.startsWith('oxcrap'))).toStrictEqual([]);
  });

  it('gives oxCrap’s findings on the changed files it loaded, and names those it didn’t', () => {
    const { tools } = fakes(changed('src/grade.ts', 'app/room/usePeople.ts'), {
      reports: { '/work/unit/coverage-final.json': coverageOf('src/grade.ts') },
      oxcrap: { status: 1, stdout: '', output: 'CRAP findings:\nsrc/grade.ts:1:8: grade: CRAP 56' },
    });

    expect(run(stop, '/repo', tools)).toStrictEqual({
      advice:
        "oxCrap reports on the changed files, with the coverage of only the tests the hook ran; `npm test && npm run oxcrap:app` scores them with every test's:\nCRAP findings:\nsrc/grade.ts:1:8: grade: CRAP 56\n\n" +
        'No test this stop ran loads app/room/usePeople.ts; `npm test && npm run oxcrap:app` scores it.\n\n' +
        ENDING,
    });
  });

  it('runs the tooling tests, and oxCrap with its own config on its own code, with no entry imports check', () => {
    const { tools, calls } = fakes(
      changed('scripts/oxcrap/check.ts', 'scripts/tool.real.test.ts'),
      {
        reports: { '/work/tooling/coverage-final.json': coverageOf('scripts/oxcrap/check.ts') },
      },
    );

    expect(run(stop, '/repo', tools)).toStrictEqual({});
    expect(calls).toStrictEqual([
      'changes /repo session-1',
      'npm lint',
      'folder',
      'vitest related --run -c vitest.tooling.config.ts --passWithNoTests --coverage.reportsDirectory=/work/tooling scripts/oxcrap/check.ts scripts/tool.real.test.ts',
      'vitest related --run -c vitest.tooling-real.config.ts --passWithNoTests scripts/oxcrap/check.ts scripts/tool.real.test.ts',
      'oxcrap scripts/oxcrap/oxcrap.ts -c scripts/oxcrap/.oxcraprc.json --coverage /work/tooling/coverage-final.json scripts/oxcrap/check.ts',
      'remove /work',
    ]);
  });

  it('says oxCrap didn’t score its own code when the tooling unit tests fail', () => {
    const { tools, calls } = fakes(changed('scripts/oxcrap/check.ts'), {
      vitestFails: '-c vitest.tooling.config.ts',
    });

    expect(run(stop, '/repo', tools).advice).toContain(
      "oxCrap didn't score scripts/oxcrap/check.ts, since a test run that fails writes no coverage report.",
    );
    expect(calls.filter((call) => call.startsWith('oxcrap'))).toStrictEqual([]);
  });

  it('runs the tooling real tests beside a root file by name', () => {
    const { tools, calls } = fakes(changed('.oxlintrc.json'), {
      files: ['.oxlintrc.json', 'oxlintrc.real.test.ts'],
    });

    run(stop, '/repo', tools);

    expect(calls.filter((call) => call.startsWith('vitest'))).toStrictEqual([
      'vitest run --project unit --project browser (chromium) --project motion (chromium) --passWithNoTests --coverage.reportsDirectory=/work/browser oxlintrc.real.test.ts',
      'vitest run -c vitest.tooling-real.config.ts --passWithNoTests oxlintrc.real.test.ts',
    ]);
  });

  it('deletes its folder, and says why it couldn’t run, when a step throws', () => {
    const { tools, calls } = fakes(changed('src/grade.ts'));
    const throwing: Tools = {
      ...tools,
      vitest: () => {
        throw new Error("Couldn't run npm: ENOENT");
      },
    };

    expect(run(stop, '/repo', throwing)).toStrictEqual({
      advice: "The Stop hook couldn't run: Couldn't run npm: ENOENT",
    });
    expect(calls.slice(-1)).toStrictEqual(['remove /work']);
  });
});
