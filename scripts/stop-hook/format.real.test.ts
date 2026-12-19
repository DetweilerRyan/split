import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { describe, expect, it, onTestFinished } from 'vitest';

import { format } from './format.ts';

/** A folder holding `files`, deleted after the test. */
function folder(files: Readonly<Record<string, string>>) {
  const root = mkdtempSync(join(tmpdir(), 'splitsmart-stop-hook-test-'));
  onTestFinished(() => rmSync(root, { recursive: true }));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}

const MESSY = 'export const grade=1\n';
const TIDY = 'export const grade = 1;\n';
const MESSY_FEATURE = 'Feature: Grades\nScenario: One\nGiven a grade\n';

// Each test runs the repository's own oxfmt and format-features.ts.
describe('format', { timeout: 60_000 }, () => {
  it('formats the files it’s given in place, `.feature` files too, and names only those it changed', () => {
    const root = folder({
      'src/messy.ts': MESSY,
      'src/tidy.ts': TIDY,
      'src/other.ts': MESSY,
      'e2e/grade.feature': MESSY_FEATURE,
    });

    expect(format(root, ['e2e/grade.feature', 'src/messy.ts', 'src/tidy.ts'])).toStrictEqual({
      reformatted: ['e2e/grade.feature', 'src/messy.ts'],
      failures: [],
    });
    expect(readFileSync(join(root, 'src/messy.ts'), 'utf8')).toBe(TIDY);
    expect(readFileSync(join(root, 'src/other.ts'), 'utf8')).toBe(MESSY);
    expect(readFileSync(join(root, 'e2e/grade.feature'), 'utf8')).toMatch(
      /^Feature: Grades\n\n? +Scenario: One\n +Given a grade\n$/,
    );
  });

  it('skips a deleted file, a folder and a symlink, whose target stays as it is', () => {
    const root = folder({ 'src/target.ts': MESSY, 'src/folder.ts/inside.ts': MESSY });
    symlinkSync('target.ts', join(root, 'src/link.ts'));

    expect(format(root, ['src/gone.ts', 'src/folder.ts', 'src/link.ts'])).toStrictEqual({
      reformatted: [],
      failures: [],
    });
    expect(readFileSync(join(root, 'src/target.ts'), 'utf8')).toBe(MESSY);
    expect(readFileSync(join(root, 'src/folder.ts/inside.ts'), 'utf8')).toBe(MESSY);
    expect(lstatSync(join(root, 'src/link.ts')).isSymbolicLink()).toBe(true);
  });

  it('looks for no formatter when nothing is left to format, so a missing one can’t stop the checks', () => {
    const root = folder({});

    expect(
      format(root, ['src/gone.ts'], () => {
        throw new Error("Cannot find module 'oxfmt/package.json'");
      }),
    ).toStrictEqual({ reformatted: [], failures: [] });
  });

  it('gives the output of a formatter that fails, and formats the other files', () => {
    const root = folder({ 'src/broken.ts': 'export const = ;\n', 'src/messy.ts': MESSY });

    const { reformatted, failures } = format(root, ['src/broken.ts', 'src/messy.ts']);

    expect(reformatted).toStrictEqual(['src/messy.ts']);
    expect(failures).toHaveLength(1);
    expect(failures[0]).toContain('src/broken.ts');
    expect(readFileSync(join(root, 'src/broken.ts'), 'utf8')).toBe('export const = ;\n');
  });
});
