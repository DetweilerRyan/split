import { describe, expect, it } from 'vitest';

import {
  advice,
  crapFindings,
  entryImportsFail,
  failure,
  lintFails,
  notLoaded,
  testsFail,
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
  it('gives each section in order, lint first and the entry imports check last, then what it compared with', () => {
    expect(
      advice(
        {
          lint: ['lint'],
          tests: ['unit', 'browser'],
          unscored: ['unscored'],
          crap: ['crap'],
          entryImports: ['entry imports'],
        },
        'the branch left main',
      ),
    ).toBe(
      `lint\n\nunit\n\nbrowser\n\nunscored\n\ncrap\n\nentry imports\n\n${ending('the branch left main')}`,
    );
  });

  it('says nothing without a section', () => {
    expect(
      advice(
        { lint: [], tests: [], unscored: [], crap: [], entryImports: [] },
        'the branch left main',
      ),
    ).toBeUndefined();
  });
});

describe('the sections', () => {
  it('shows the last 40 lines of lint and of the entry imports check', () => {
    expect(lintFails(lines(41))).toBe(
      `\`npm run lint\` fails. Fix it first:\n${lines(41).slice('line 1\n'.length)}`,
    );
    expect(entryImportsFail('app/page.tsx imports zod statically')).toBe(
      '`npm run check:entry-imports` fails:\napp/page.tsx imports zod statically',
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
    expect(testsFail('Tests', ['run'], lines(61))).toBe(
      `Tests fail. Run them again with \`npx vitest run\`:\n${lines(61).slice('line 1\n'.length)}`,
    );
  });

  it('says why oxCrap didn’t score files, and which no test loaded', () => {
    expect(unscored(['src/a.ts', 'app/r/[room]/b.ts'])).toBe(
      'oxCrap didn\'t score src/a.ts, "app/r/[room]/b.ts", since a test run that fails writes no coverage report.',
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
