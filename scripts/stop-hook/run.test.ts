import { describe, expect, it } from 'vitest';

import type { Stop } from './changes.ts';
import type { Result } from './command.ts';
import type { Formatted } from './format.ts';
import type { HookInput } from './input.ts';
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
  /** The files formatting changes, and the output of each formatter run that fails. */
  readonly formats?: Formatted;
  /** Whether the session's last stop ended at the gate. */
  readonly gated?: boolean;
  /** Fails a Vitest run whose arguments include this. */
  readonly vitestFails?: string;
  readonly oxcrap?: Result;
  /** The JSON in each file the hook reads: coverage and JSON reports. */
  readonly reports?: Readonly<Record<string, unknown>>;
};

/** Fake tools for a stop whose changes are `changes`, and the calls made to them, in order. */
function fakes(changes: Stop | undefined, options: Options = {}) {
  const calls: string[] = [];
  const files = options.files ?? (changes?.since === undefined ? [] : changes.files);
  const tools: Tools = {
    changes: {
      atStop: (cwd, session) => {
        calls.push(`changes ${cwd} ${String(session)}`);
        return changes;
      },
      formatted: (_, session, formatted) => calls.push(`formatted ${formatted.join(' ')}`.trim()),
      passed: (_, session) => calls.push(`passed ${String(session)}`),
      gated: (_, session) => calls.push(`gated ${String(session)}`),
      finished: (_, session) => calls.push(`finished ${String(session)}`),
      wasGated: (cwd, session) => {
        calls.push(`wasGated ${cwd} ${String(session)}`);
        return options.gated === true;
      },
    },
    format: (_, formatting) => {
      calls.push(`format ${formatting.join(' ')}`);
      return options.formats ?? { reformatted: [], failures: [] };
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
function changed(...files: readonly string[]): Extract<Stop, { readonly since: string }> {
  return {
    root: '/repo',
    since: "this session's last stop, or its start",
    files,
    recent: files,
    pulled: false,
    interrupted: false,
  };
}

/** A coverage report in which each of `files`, in /repo, ran a line. */
function coverageOf(...files: readonly string[]) {
  return Object.fromEntries(files.map((file) => [`/repo/${file}`, { s: { 0: 1 } }]));
}

const stop: HookInput = { event: 'Stop', stop_hook_active: false, session_id: 'session-1' };
const UNIT =
  'vitest related --run --project unit --passWithNoTests --coverage.reportsDirectory=/work/unit --reporter=default --reporter=json --outputFile.json=/work/unit.json';
const REAL = 'vitest related --run --project real --coverage.enabled=false --passWithNoTests';
const BESIDE =
  'vitest run --project unit --project browser (chromium) --project motion (chromium) --passWithNoTests --coverage.reportsDirectory=/work/browser';
const ENDING =
  "The hook checked only what changed since this session's last stop, or its start; the definition of done runs every check.\nThis is advice; the definition of done fails on each of these.";

describe('run, as a session stops', () => {
  it('says nothing, and runs nothing, when Claude is already continuing because of a stop hook, unless the stop before ended at the gate', () => {
    const { tools, calls } = fakes(changed('src/grade.ts'));

    expect(run({ ...stop, stop_hook_active: true }, '/repo', tools)).toStrictEqual({});
    expect(calls).toStrictEqual(['wasGated /repo session-1']);
  });

  it('runs every check once more at a follow-up stop after the gate, but records no gate then, so the turn gets no further round', () => {
    const gatedAgain = fakes(changed('src/grade.ts'), { gated: true, npmFails: ['typecheck'] });
    const passing = fakes(changed('src/grade.ts'), {
      gated: true,
      reports: { '/work/unit/coverage-final.json': coverageOf('src/grade.ts') },
    });

    expect(run({ ...stop, stop_hook_active: true }, '/repo', gatedAgain.tools)).toStrictEqual({
      advice: `\`npm run typecheck\` fails. Fix it first:\ntypecheck fails\n\nThe tests and oxCrap didn't run, since lint or the type check still fails. They run at your next stop after this turn that changes a file.\n\n${ENDING}`,
    });
    expect(gatedAgain.calls.filter((call) => call.startsWith('gated'))).toStrictEqual([]);
    expect(run({ ...stop, stop_hook_active: true }, '/repo', passing.tools)).toStrictEqual({});
    expect(passing.calls).toContain(`${UNIT} src/grade.ts`);
    expect(passing.calls.slice(-3)).toStrictEqual([
      'remove /work',
      'passed session-1',
      'finished session-1',
    ]);
  });

  it('says nothing outside a repository, and when nothing in the app or tooling changed', () => {
    const outside = fakes(undefined);
    const docs = fakes(changed('README.md', 'docs/guide.test.ts'));

    expect(run(stop, '/repo', outside.tools)).toStrictEqual({});
    expect(run(stop, '/repo', docs.tools)).toStrictEqual({});
    expect(docs.calls).toStrictEqual([
      'changes /repo session-1',
      'format README.md docs/guide.test.ts',
      'formatted',
      'passed session-1',
      'finished session-1',
    ]);
  });

  it('says once that the last stop didn’t finish, beside other advice or alone', () => {
    const reports = { '/work/unit/coverage-final.json': coverageOf('src/grade.ts') };
    const alone = fakes({ ...changed(), interrupted: true });
    const beside = fakes({ ...changed('src/grade.ts'), interrupted: true }, { reports });
    const failing = fakes(
      { ...changed('src/grade.ts'), interrupted: true },
      { npmFails: ['lint'] },
    );
    const note =
      "The hook's last stop didn't finish, so it may have reached its 180 s time limit. This stop checks only what changed since then; the definition of done checks the rest.";

    expect(run(stop, '/repo', alone.tools).advice).toBe(`${note}\n\n${ENDING}`);
    expect(alone.calls).toStrictEqual(['changes /repo session-1']);
    expect(run(stop, '/repo', beside.tools).advice).toBe(`${note}\n\n${ENDING}`);
    expect(run(stop, '/repo', failing.tools).advice).toMatch(
      /^The hook's last stop didn't finish[^]*\n\n`npm run lint` fails\./,
    );
  });

  it('says nothing, and formats nothing, when nothing changed since the last stop, and leaves what it left to check waiting', () => {
    const { tools, calls } = fakes(changed());

    expect(run(stop, '/repo', tools)).toStrictEqual({});
    expect(calls).toStrictEqual(['changes /repo session-1']);
  });

  it('runs lint and the type check only after a pull that brought no change of the session’s own, and says what they find', () => {
    const pull = { ...changed(), pulled: true };
    const clean = fakes(pull);
    const failing = fakes(pull, { npmFails: ['typecheck'] });
    const docs = fakes({ ...changed('README.md'), pulled: true });

    expect(run(stop, '/repo', clean.tools)).toStrictEqual({});
    expect(clean.calls).toStrictEqual([
      'changes /repo session-1',
      'formatted',
      'npm lint',
      'npm typecheck',
      'passed session-1',
      'finished session-1',
    ]);
    expect(run(stop, '/repo', failing.tools).advice).toMatch(/^`npm run typecheck` fails\./);
    expect(failing.calls).toContain('gated session-1');
    expect(failing.calls).not.toContain('passed session-1');
    run(stop, '/repo', docs.tools);
    expect(docs.calls.filter((call) => call.startsWith('npm'))).toStrictEqual([
      'npm lint',
      'npm typecheck',
    ]);
  });

  it('looks for changes in the input’s folder, or without one in the hook’s', () => {
    const { tools, calls } = fakes(undefined);

    run({ ...stop, cwd: '/there' }, '/here', tools);
    run({ event: 'Stop' }, '/here', tools);

    expect(calls).toStrictEqual(['changes /there session-1', 'changes /here undefined']);
  });

  it('says it has nothing to compare with, and runs nothing', () => {
    const { tools, calls } = fakes({ root: '/repo', since: undefined });

    expect(run(stop, '/repo', tools)).toStrictEqual({
      advice: "The Stop hook couldn't find origin/main or main to compare with.",
    });
    expect(calls).toStrictEqual(['changes /repo session-1']);
  });

  it('formats the changed files, then runs lint, the type check, the tests a changed module affects, and oxCrap on it with their coverage, and no entry imports check', () => {
    const { tools, calls } = fakes(changed('src/grade.ts'), {
      reports: { '/work/unit/coverage-final.json': coverageOf('src/grade.ts') },
    });

    expect(run(stop, '/repo', tools)).toStrictEqual({});
    expect(calls).toStrictEqual([
      'changes /repo session-1',
      'format src/grade.ts',
      'formatted',
      'npm lint',
      'npm typecheck',
      'folder',
      `${UNIT} src/grade.ts`,
      `${REAL} src/grade.ts`,
      'oxcrap scripts/oxcrap/oxcrap.ts --coverage /work/unit/coverage-final.json src/grade.ts',
      'remove /work',
      'passed session-1',
      'finished session-1',
    ]);
  });

  it('formats only the files changed since the last stop, and records what it reformatted, though it checks everything since the last stop that passed', () => {
    const { tools, calls } = fakes(
      { ...changed('src/grade.ts', 'src/rate.ts'), recent: ['src/rate.ts'] },
      { formats: { reformatted: ['src/rate.ts'], failures: [] } },
    );

    run(stop, '/repo', tools);

    expect(calls.slice(1, 3)).toStrictEqual(['format src/rate.ts', 'formatted src/rate.ts']);
    expect(calls).toContain(`${UNIT} src/grade.ts src/rate.ts`);
  });

  it('formats nothing when nothing is recent, as at a first stop with no record', () => {
    const { tools, calls } = fakes({ ...changed('src/grade.ts'), recent: [] });

    run(stop, '/repo', tools);

    expect(calls.slice(1, 3)).toStrictEqual(['formatted', 'npm lint']);
  });

  it('names the files it reformatted only beside another section, since they’re no failure', () => {
    const formats = { reformatted: ['README.md', 'src/grade.ts'], failures: [] };
    const reports = { '/work/unit/coverage-final.json': coverageOf('src/grade.ts') };
    const quiet = fakes(changed('src/grade.ts', 'README.md'), { formats, reports });
    const failing = fakes(changed('src/grade.ts', 'README.md'), {
      formats,
      npmFails: ['lint'],
    });

    expect(run(stop, '/repo', quiet.tools)).toStrictEqual({});
    expect(run(stop, '/repo', failing.tools).advice).toMatch(
      /^The hook formatted README\.md, src\/grade\.ts in place, as `npm run format` would\.\n\n`npm run lint` fails\./,
    );
  });

  it('says formatting fails, and carries on with lint, the type check and the tests', () => {
    const { tools, calls } = fakes(changed('src/grade.ts'), {
      formats: { reformatted: [], failures: ['src/grade.ts: Expected `)` but found `EOF`'] },
      reports: { '/work/unit/coverage-final.json': coverageOf('src/grade.ts') },
    });

    expect(run(stop, '/repo', tools).advice).toBe(
      'Formatting fails, so the files it names stay as they are:\nsrc/grade.ts: Expected `)` but found `EOF`\n\n' +
        ENDING,
    );
    expect(calls).toContain('npm typecheck');
    expect(calls).toContain(`${UNIT} src/grade.ts`);
  });

  it.each([
    [['lint'], '`npm run lint` fails. Fix it first:\nlint fails\n\n'],
    [['typecheck'], '`npm run typecheck` fails. Fix it first:\ntypecheck fails\n\n'],
    [
      ['lint', 'typecheck'],
      '`npm run lint` fails. Fix it first:\nlint fails\n\n`npm run typecheck` fails. Fix it first:\ntypecheck fails\n\n',
    ],
  ])(
    'stops when %j fails: runs both, but neither the tests nor oxCrap, and records the gate, not a pass',
    (failing, failures) => {
      const { tools, calls } = fakes(changed('src/grade.ts'), { npmFails: failing });

      expect(run(stop, '/repo', tools)).toStrictEqual({
        advice: `${failures}The tests and oxCrap didn't run, since lint or the type check fails. Once you've fixed it, the hook runs them all when you stop.\n\n${ENDING}`,
      });
      expect(calls).toStrictEqual([
        'changes /repo session-1',
        'format src/grade.ts',
        'formatted',
        'npm lint',
        'npm typecheck',
        'gated session-1',
        'finished session-1',
      ]);
    },
  );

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

  it('doesn’t run failing unit tests again with the browser tests', () => {
    const { tools, calls } = fakes(changed('app/card/Card.tsx'), {
      files: ['app/card/Card.tsx', 'app/card/Card.browser.test.tsx'],
      vitestFails: 'related --run --project unit',
      reports: { '/work/unit.json': { testResults: [{ name: '/repo/app/card/useCard.test.ts' }] } },
    });

    run(stop, '/repo', tools);

    expect(calls).toContain(`${BESIDE} app/card/Card.browser.test.tsx`);
  });

  it('runs no browser tests when the change has none beside it, though its unit tests ran', () => {
    const { tools, calls } = fakes(changed('src/grade.ts'), {
      reports: {
        '/work/unit.json': { testResults: [{ name: '/repo/src/grade.test.ts' }] },
        '/work/unit/coverage-final.json': coverageOf('src/grade.ts'),
      },
    });

    run(stop, '/repo', tools);

    expect(calls.filter((call) => /^(vitest|oxcrap)/.test(call))).toStrictEqual([
      `${UNIT} src/grade.ts`,
      `${REAL} src/grade.ts`,
      'oxcrap scripts/oxcrap/oxcrap.ts --coverage /work/unit/coverage-final.json src/grade.ts',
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

  it('reads no coverage report when oxCrap scores none of the changed files', () => {
    const { tools, calls } = fakes(changed('src/grade.test.ts'));
    const unreadable: Tools = {
      ...tools,
      readJson: (path) => {
        throw new Error(`${path} isn't JSON`);
      },
    };

    expect(run(stop, '/repo', unreadable)).toStrictEqual({});
    expect(calls).toContain(`${UNIT} src/grade.test.ts`);
  });

  it('gives the tests’ failures, then why oxCrap didn’t score, and doesn’t record the stop as passed', () => {
    const { tools, calls } = fakes(changed('src/grade.ts'), { vitestFails: '--project unit' });

    expect(run(stop, '/repo', tools)).toStrictEqual({
      advice:
        'The unit tests the changes affect fail. Run them again with `npx vitest related --run --project unit --coverage.enabled=false --passWithNoTests src/grade.ts`:\nFAIL adds up\n\n' +
        "oxCrap didn't score src/grade.ts, since a test this stop ran fails. It scores it at the next stop whose tests all pass.\n\n" +
        ENDING,
    });
    expect(calls.filter((call) => /^(oxcrap|passed)/.test(call))).toStrictEqual([]);
  });

  it.each([
    ['a real test', '--project real', ['src/grade.ts', 'scripts/oxcrap/check.ts']],
    ['a story', '--project storybook', ['app/card/Card.tsx', 'app/card/Card.stories.tsx']],
    ['a tooling real test', 'vitest.tooling-real.config.ts', ['scripts/oxcrap/check.ts']],
  ])(
    'scores nothing with oxCrap when %s fails, though it writes no coverage',
    (_, failing, files) => {
      const { tools, calls } = fakes(changed(...files), {
        vitestFails: failing,
        reports: {
          '/work/unit/coverage-final.json': coverageOf('src/grade.ts', 'app/card/Card.tsx'),
          '/work/tooling/coverage-final.json': coverageOf('scripts/oxcrap/check.ts'),
        },
      });

      const { advice } = run(stop, '/repo', tools);

      expect(advice).toContain('since a test this stop ran fails. It scores');
      expect(calls.filter((call) => /^(oxcrap|passed)/.test(call))).toStrictEqual([]);
    },
  );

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
      "oxCrap didn't score app/card/Card.tsx, since a test this stop ran fails. It scores it at the next stop whose tests all pass.",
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

  it('runs the tooling tests, and oxCrap with its own config on its own code', () => {
    const { tools, calls } = fakes(
      changed('scripts/oxcrap/check.ts', 'scripts/tool.real.test.ts'),
      {
        reports: { '/work/tooling/coverage-final.json': coverageOf('scripts/oxcrap/check.ts') },
      },
    );

    expect(run(stop, '/repo', tools)).toStrictEqual({});
    expect(calls).toStrictEqual([
      'changes /repo session-1',
      'format scripts/oxcrap/check.ts scripts/tool.real.test.ts',
      'formatted',
      'npm lint',
      'npm typecheck',
      'folder',
      'vitest related --run -c vitest.tooling.config.ts --passWithNoTests --coverage.reportsDirectory=/work/tooling scripts/oxcrap/check.ts scripts/tool.real.test.ts',
      'vitest related --run -c vitest.tooling-real.config.ts --passWithNoTests scripts/oxcrap/check.ts scripts/tool.real.test.ts',
      'oxcrap scripts/oxcrap/oxcrap.ts -c scripts/oxcrap/.oxcraprc.json --coverage /work/tooling/coverage-final.json scripts/oxcrap/check.ts',
      'remove /work',
      'passed session-1',
      'finished session-1',
    ]);
  });

  it('says oxCrap didn’t score its own code when the tooling unit tests fail', () => {
    const { tools, calls } = fakes(changed('scripts/oxcrap/check.ts'), {
      vitestFails: '-c vitest.tooling.config.ts',
    });

    expect(run(stop, '/repo', tools).advice).toContain(
      "oxCrap didn't score scripts/oxcrap/check.ts, since a test this stop ran fails. It scores it at the next stop whose tests all pass.",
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

  it('deletes its folder, says why it couldn’t run, and records the stop as passed, so the crash can’t repeat at every stop, when a step throws', () => {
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
    expect(calls.slice(-3)).toStrictEqual([
      'remove /work',
      'passed session-1',
      'finished session-1',
    ]);
  });
});
