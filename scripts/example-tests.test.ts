import { describe, expect, it } from 'vitest';

import { exampleRuns, moduleTests, vitestArgs } from './example-tests.ts';

describe('moduleTests', () => {
  it('sorts the files beside a module into its example, browser, real and property tests', () => {
    const names = [
      'grade.ts',
      'grade.test.ts',
      'grade.browser.test.tsx',
      'grade.real.test.ts',
      'grade.property.test.ts',
      'grade.real.property.test.ts',
    ];
    expect(moduleTests('src/marks/grade.ts', names)).toEqual({
      examples: ['src/marks/grade.test.ts'],
      browserExamples: ['src/marks/grade.browser.test.tsx'],
      realExamples: ['src/marks/grade.real.test.ts'],
      properties: ['src/marks/grade.property.test.ts'],
    });
  });

  it('counts a browser test with a topic of its own among the browser tests', () => {
    const names = [
      'Dialog.tsx',
      'Dialog.browser.test.tsx',
      'Dialog.escape.browser.test.tsx',
      'Dialog.escape.focus.browser.test.tsx',
      'DialogBox.escape.browser.test.tsx',
      'Dialig.browser.test.tsx',
      'Dialig.escape.browser.test.tsx',
    ];
    expect(moduleTests('app/Dialog.tsx', names).browserExamples).toEqual([
      'app/Dialog.browser.test.tsx',
      'app/Dialog.escape.browser.test.tsx',
    ]);
  });

  it("leaves out another module's tests, even one whose name starts with this one's", () => {
    const names = ['grade.ts', 'gradeBook.test.ts', 'upgrade.test.ts', 'grade.helpers.ts'];
    expect(moduleTests('src/marks/grade.ts', names)).toEqual({
      examples: [],
      browserExamples: [],
      realExamples: [],
      properties: [],
    });
  });

  it('finds the tests of a .tsx module, and reads a dot in its name literally', () => {
    const names = ['Grade.v2.tsx', 'Grade.v2.test.tsx', 'GradeXv2.test.tsx'];
    expect(moduleTests('src/marks/Grade.v2.tsx', names).examples).toEqual([
      'src/marks/Grade.v2.test.tsx',
    ]);
  });
});

describe('exampleRuns', () => {
  const tests = {
    examples: ['x/grade.test.ts'],
    browserExamples: ['x/grade.browser.test.ts'],
    realExamples: ['x/grade.real.test.ts'],
    properties: ['x/grade.property.test.ts'],
  };

  it("runs an app module's example tests in one run of the root config, which holds every project", () => {
    expect(exampleRuns('src/grade.ts', tests)).toEqual([
      {
        config: undefined,
        files: ['x/grade.test.ts', 'x/grade.browser.test.ts', 'x/grade.real.test.ts'],
      },
    ]);
  });

  it("runs a tooling module's real tests under the tooling-real config, and the rest under the tooling config", () => {
    expect(exampleRuns('scripts/grade.ts', tests)).toEqual([
      {
        config: 'vitest.tooling.config.ts',
        files: ['x/grade.test.ts', 'x/grade.browser.test.ts'],
      },
      { config: 'vitest.tooling-real.config.ts', files: ['x/grade.real.test.ts'] },
    ]);
  });

  it("runs a Stop hook module's unit and real tests under the one config that keeps its mutants out of the system's temporary folder", () => {
    expect(exampleRuns('scripts/stop-hook/grade.ts', tests)).toEqual([
      {
        config: 'scripts/stop-hook/vitest.mutation.config.ts',
        files: ['x/grade.test.ts', 'x/grade.real.test.ts'],
      },
    ]);
  });

  it('leaves out a run with no files, so Vitest never reports finding none', () => {
    const none = { examples: [], browserExamples: [], realExamples: [], properties: [] };
    expect(exampleRuns('scripts/grade.ts', { ...none, examples: ['x/grade.test.ts'] })).toEqual([
      { config: 'vitest.tooling.config.ts', files: ['x/grade.test.ts'] },
    ]);
    expect(exampleRuns('src/grade.ts', none)).toEqual([]);
    expect(exampleRuns('scripts/stop-hook/grade.ts', none)).toEqual([]);
  });
});

describe('vitestArgs', () => {
  it('names the config when the run has one, and turns coverage off', () => {
    expect(vitestArgs({ config: 'vitest.tooling.config.ts', files: ['a.test.ts'] })).toEqual([
      'run',
      'a.test.ts',
      '--coverage.enabled=false',
      '-c',
      'vitest.tooling.config.ts',
    ]);
    expect(vitestArgs({ config: undefined, files: ['a.test.ts', 'b.test.ts'] })).toEqual([
      'run',
      'a.test.ts',
      'b.test.ts',
      '--coverage.enabled=false',
    ]);
  });
});
