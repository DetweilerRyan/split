import { describe, expect, it } from 'vitest';

import {
  advice,
  crapFindings,
  failure,
  formatFails,
  GATED,
  GATED_AGAIN,
  lintFails,
  NONE,
  notLoaded,
  reformatted,
  testsFail,
  typecheckFails,
  unscored,
} from './advice.ts';

/** `count` numbered lines, from 1. */
function lines(count: number) {
  return Array.from({ length: count }, (_, index) => `line ${String(index + 1)}`).join('\n');
}

/** The advice's last two lines, comparing with `since`. */
function ending(since: string) {
  return `The hook checked only what changed since ${since}; the definition of done runs every check.\nThis is advice; the definition of done fails on each of these.`;
}

describe('advice', () => {
  it('gives each section in the order a stop runs its checks, formatting first and oxCrap’s last, then what it compared with', () => {
    expect(
      advice(
        {
          crap: ['crap'],
          unscored: ['unscored'],
          tests: ['unit', 'browser'],
          gated: ['gated'],
          typecheck: ['typecheck'],
          lint: ['lint'],
          format: ['format'],
          reformatted: ['reformatted'],
          interrupted: ['interrupted'],
        },
        'the branch left main',
      ),
    ).toBe(
      `interrupted\n\nreformatted\n\nformat\n\nlint\n\ntypecheck\n\ngated\n\nunit\n\nbrowser\n\nunscored\n\ncrap\n\n${ending('the branch left main')}`,
    );
  });

  it('says nothing without a section, or with only the files it reformatted, which are no failure', () => {
    expect(advice(NONE, 'the branch left main')).toBeUndefined();
    expect(
      advice({ ...NONE, reformatted: ['reformatted'] }, 'the branch left main'),
    ).toBeUndefined();
  });

  it('says a stop was interrupted beside one other section', () => {
    expect(
      advice({ ...NONE, interrupted: ['interrupted'], lint: ['lint'] }, 'the branch left main'),
    ).toBe(`interrupted\n\nlint\n\n${ending('the branch left main')}`);
  });
});

describe('the sections', () => {
  it('names the files the hook reformatted, and shows the last 40 lines of a formatter that fails', () => {
    expect(reformatted(['src/a.ts', 'app/r/[room]/b.ts'])).toBe(
      'The hook formatted src/a.ts, "app/r/[room]/b.ts" in place, as `npm run format` would.',
    );
    expect(formatFails(lines(41))).toBe(
      `Formatting fails, so the files it names stay as they are:\n${lines(41).slice('line 1\n'.length)}`,
    );
  });

  it('shows the last 40 lines of lint and of the type check, and says the tests wait for both', () => {
    expect(lintFails(lines(41))).toBe(
      `\`npm run lint\` fails. Fix it first:\n${lines(41).slice('line 1\n'.length)}`,
    );
    expect(typecheckFails(lines(41))).toBe(
      `\`npm run typecheck\` fails. Fix it first:\n${lines(41).slice('line 1\n'.length)}`,
    );
    expect(GATED).toBe(
      "The tests and oxCrap didn't run, since lint or the type check fails. Once you've fixed it, the hook runs them all when you stop.",
    );
    expect(GATED_AGAIN).toBe(
      "The tests and oxCrap didn't run, since lint or the type check still fails. They run at your next stop after this turn that changes a file.",
    );
  });

  it('shows a failing Vitest run as Claude can run it again, quoting what a shell needs quoted, without the JSON report line', () => {
    expect(
      testsFail(
        'The tests beside the changes',
        ['run', '--project', 'browser (chromium)', 'app/r/[room]/Card.browser.test.tsx'],
        'JSON report written to /tmp/unit.json\nFAIL adds up\n',
      ),
    ).toBe(
      'The tests beside the changes fail. Run them again with `npx vitest run --project "browser (chromium)" "app/r/[room]/Card.browser.test.tsx"`:\nFAIL adds up',
    );
    // A test's own output keeps the same words partway through a line.
    expect(testsFail('Tests', ['run'], 'saw JSON report written to a.json')).toBe(
      'Tests fail. Run them again with `npx vitest run`:\nsaw JSON report written to a.json',
    );
    expect(testsFail('Tests', ['run'], lines(61))).toBe(
      `Tests fail. Run them again with \`npx vitest run\`:\n${lines(61).slice('line 1\n'.length)}`,
    );
  });

  it('says why oxCrap didn’t score files, and which no test loaded', () => {
    expect(unscored(['src/a.ts', 'app/r/[room]/b.ts'])).toBe(
      'oxCrap didn\'t score src/a.ts, "app/r/[room]/b.ts", since a test this stop ran fails. It scores them at the next stop whose tests all pass.',
    );
    expect(unscored(['src/a.ts'])).toBe(
      "oxCrap didn't score src/a.ts, since a test this stop ran fails. It scores it at the next stop whose tests all pass.",
    );
    expect(notLoaded(['src/a.ts'], 'npm run full')).toBe(
      'No test this stop ran loads src/a.ts; `npm run full` scores it.',
    );
    expect(notLoaded(['src/a.ts', 'src/b.ts'], 'npm run full')).toBe(
      'No test this stop ran loads src/a.ts, src/b.ts; `npm run full` scores them.',
    );
  });

  it('gives the last 80 lines of oxCrap’s findings, saying their coverage is partial', () => {
    expect(crapFindings('npm run full', lines(81))).toBe(
      `oxCrap reports on the changed files, with the coverage of only the tests the hook ran; \`npm run full\` scores them with every test's:\n${lines(81).slice('line 1\n'.length)}`,
    );
  });

  it('says why the hook couldn’t run, from an error or anything else thrown', () => {
    expect(failure(new Error('git failed'))).toBe("The Stop hook couldn't run: git failed");
    expect(failure('no git')).toBe("The Stop hook couldn't run: no git");
    expect(failure(null)).toBe("The Stop hook couldn't run: null");
  });

  it.each(['ERR_MODULE_NOT_FOUND', 'MODULE_NOT_FOUND'])(
    'says to run `npm ci` when a package is missing, as %s says',
    (code) => {
      const missing = Object.assign(new Error("Cannot find package 'ignore'"), { code });

      expect(failure(missing)).toBe(
        "The Stop hook couldn't run: Cannot find package 'ignore'\nRun `npm ci` to install the packages it needs.",
      );
    },
  );

  it('says nothing of `npm ci` for an error with another code', () => {
    const failed = Object.assign(new Error('EEXIST: file already exists'), { code: 'EEXIST' });

    expect(failure(failed)).toBe("The Stop hook couldn't run: EEXIST: file already exists");
  });
});
