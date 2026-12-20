import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it, onTestFinished } from 'vitest';

import { REPORT_VARIABLE } from './reporter.ts';
import { type TryReport, reportLineSchema } from './summary.ts';

const vitest = fileURLToPath(new URL('../../node_modules/.bin/vitest', import.meta.url));
const reporter = fileURLToPath(new URL('./reporter.ts', import.meta.url));

/** What the reporter writes when Vitest runs a test file holding `code`, in a project named `notes`. */
function reportOn(code: string): TryReport {
  const root = mkdtempSync(join(tmpdir(), 'test-flaky-reporter-'));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(
    join(root, 'vitest.config.mjs'),
    "export default { test: { name: 'notes', globals: true } };\n",
  );
  writeFileSync(join(root, 'notes.test.js'), code);
  const report = join(root, 'report.json');
  spawnSync(vitest, ['run', `--reporter=${reporter}`], {
    cwd: root,
    env: { ...process.env, [REPORT_VARIABLE]: report },
  });
  return reportLineSchema.parse(JSON.parse(readFileSync(report, 'utf8'))).report;
}

function result(test: string, ...messages: readonly string[]) {
  return { project: 'notes', test, failed: messages.length > 0, messages };
}

describe('reporter, in Vitest', () => {
  it('reports what passed and failed, and leaves out a skipped test', () => {
    const code = `
      describe('Note', () => {
        it('opens', () => {});
        it('saves', () => { throw new Error('too late'); });
        it.skip('prints', () => {});
      });
    `;
    expect(reportOn(code)).toEqual({
      results: [result('Note > opens'), result('Note > saves', 'too late')],
      errors: [],
    });
  });

  it('counts a pass on a retry as a failure', () => {
    const code = `
      let tries = 0;
      it('saves', { retry: 2 }, () => { tries += 1; if (tries < 2) throw new Error('too late'); });
      it('opens', { retry: 2 }, () => {});
    `;
    expect(reportOn(code)).toEqual({
      results: [result('saves', 'It passed only on a retry.', 'too late'), result('opens')],
      errors: [],
    });
  });

  it("reports a describe's failed beforeAll, whose tests then don't run", () => {
    const code = `
      describe('Note', () => {
        beforeAll(() => { throw new Error('no ink'); });
        it('opens', () => {});
      });
    `;
    expect(reportOn(code)).toEqual({
      results: [result('(outside any test)', 'Note: no ink')],
      errors: [],
    });
  });

  it("reports a describe's failed afterAll beside a failed test", () => {
    const code = `
      describe('Note', () => {
        afterAll(() => { throw new Error('no ink'); });
        it('saves', () => { throw new Error('too late'); });
      });
    `;
    expect(reportOn(code)).toEqual({
      results: [result('Note > saves', 'too late'), result('(outside any test)', 'Note: no ink')],
      errors: [],
    });
  });
});
