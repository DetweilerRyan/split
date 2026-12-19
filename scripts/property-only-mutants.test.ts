import { describe, expect, it } from 'vitest';

import {
  propertyOnly,
  type Report,
  type ReportedMutant,
  strykerConfig,
  summary,
  vitestConfig,
} from './property-only-mutants.ts';

function mutant(line: number, status: string, replacement = '{}', endColumn = 9): ReportedMutant {
  return {
    mutatorName: 'BlockStatement',
    replacement,
    status,
    location: { start: { line, column: 3 }, end: { line, column: endColumn } },
  };
}

function report(mutants: readonly ReportedMutant[]): Report {
  return { files: { 'src/grade.ts': { mutants } } };
}

describe('propertyOnly', () => {
  it('lists a mutant the run with the property tests killed and the run without them left alive', () => {
    const withProperties = report([mutant(1, 'Killed'), mutant(2, 'Killed'), mutant(3, 'Timeout')]);
    const without = report([mutant(1, 'Killed'), mutant(2, 'Survived'), mutant(3, 'NoCoverage')]);
    expect(propertyOnly(withProperties, without)).toEqual([
      'src/grade.ts:2:3-2:9 BlockStatement: {}',
      'src/grade.ts:3:3-3:9 BlockStatement: {}',
    ]);
  });

  it('leaves out a mutant both runs kill, by a timeout or otherwise, and one neither kills', () => {
    const withProperties = report([mutant(1, 'Killed'), mutant(2, 'Survived')]);
    const without = report([mutant(1, 'Timeout'), mutant(2, 'Survived')]);
    expect(propertyOnly(withProperties, without)).toEqual([]);
  });

  it('tells apart mutants that start in the same place and end in different ones', () => {
    const withProperties = report([
      mutant(1, 'Killed', 'true', 20),
      mutant(1, 'Killed', 'true', 40),
    ]);
    const without = report([mutant(1, 'Killed', 'true', 20), mutant(1, 'Survived', 'true', 40)]);
    expect(propertyOnly(withProperties, without)).toEqual([
      'src/grade.ts:1:3-1:40 BlockStatement: true',
    ]);
  });

  it('tells apart mutants that differ only in their mutator', () => {
    const block = mutant(1, 'Killed');
    const other = { ...mutant(1, 'Killed'), mutatorName: 'ObjectLiteral' };
    const withProperties = report([block, other]);
    const without = report([block, { ...other, status: 'Survived' }]);
    expect(propertyOnly(withProperties, without)).toEqual([
      'src/grade.ts:1:3-1:9 ObjectLiteral: {}',
    ]);
  });

  it('tells apart replacements that differ only past the 60 characters it shows', () => {
    const first = `{ ${'x'.repeat(80)} }`;
    const second = `{ ${'x'.repeat(79)}y }`;
    const withProperties = report([mutant(1, 'Killed', first), mutant(1, 'Killed', second)]);
    const without = report([mutant(1, 'Killed', first), mutant(1, 'Survived', second)]);
    expect(propertyOnly(withProperties, without)).toEqual([
      `src/grade.ts:1:3-1:9 BlockStatement: { ${'x'.repeat(55)}...`,
    ]);
  });

  it('shows a long or multi-line replacement on one line, cut to 60 characters', () => {
    const long = `{\n  return ${'x'.repeat(80)};\n}`;
    expect(propertyOnly(report([mutant(1, 'Killed', long)]), report([]))).toEqual([
      `src/grade.ts:1:3-1:9 BlockStatement: { return ${'x'.repeat(48)}...`,
    ]);
  });
});

describe('summary', () => {
  it('says when the example tests kill every mutant the property tests kill', () => {
    expect(summary('src/grade.ts', [])).toEqual([
      'Its example tests kill every mutant of src/grade.ts that its property tests kill.',
    ]);
  });

  it('lists the mutants only the property tests kill, and what to run on each', () => {
    expect(summary('src/grade.ts', ['src/grade.ts:2:3 BlockStatement: {}'])).toEqual([
      'Only its property tests kill this mutant of src/grade.ts. Try each by hand with npm run test:examples -- src/grade.ts:',
      '  src/grade.ts:2:3 BlockStatement: {}',
    ]);
    expect(summary('src/grade.ts', ['a', 'b'])).toEqual([
      'Only its property tests kill these 2 mutants of src/grade.ts. Try each by hand with npm run test:examples -- src/grade.ts:',
      '  a',
      '  b',
    ]);
  });
});

describe('strykerConfig', () => {
  const base = {
    $schema: './node_modules/@stryker-mutator/core/schema/stryker-schema.json',
    testRunner: 'vitest',
    vitest: { configFile: 'vitest.tooling.config.ts', related: true },
    tsconfigFile: 'stryker-has-no-tsconfig.json',
    mutate: ['scripts/oxcrap/**/*.ts'],
    thresholds: { high: 100, low: 99, break: 99 },
    ignorePatterns: ['/.claude'],
  };

  it('keeps the base config, but mutates the module, runs its own Vitest config and reports, and never breaks', () => {
    expect(strykerConfig(base, 'src/grade.ts', '.dir/vitest.without.config.ts', 'without')).toEqual(
      {
        testRunner: 'vitest',
        vitest: { configFile: '.dir/vitest.without.config.ts', related: true },
        tsconfigFile: 'stryker-has-no-tsconfig.json',
        mutate: ['src/grade.ts'],
        thresholds: { high: 100, low: 99, break: null },
        ignorePatterns: ['/.claude'],
        reporters: ['progress', 'json'],
        jsonReporter: { fileName: 'reports/mutation/property-only/without.json' },
        htmlReporter: { fileName: 'reports/mutation/property-only/without.html' },
      },
    );
  });
});

describe('vitestConfig', () => {
  it("builds an app module's config on the unit project's, with only the given files", () => {
    expect(vitestConfig('src/grade.ts', ['src/grade.test.ts'])).toBe(
      [
        '// Written by scripts/property-only-mutants.ts for one Stryker run, and deleted after it.',
        "import { defineConfig } from 'vitest/config';",
        "import base from '../vitest.config.ts';",
        '',
        "const unit = base.test.projects.find((project) => project.test?.name === 'unit');",
        '',
        'export default defineConfig({',
        '  plugins: base.plugins,',
        '  resolve: base.resolve,',
        '  test: { environment: \'node\', include: ["src/grade.test.ts"], setupFiles: unit.test.setupFiles },',
        '});',
        '',
      ].join('\n'),
    );
  });

  it("builds a tooling module's config on the tooling config, with only the given files", () => {
    expect(vitestConfig('scripts/grade.ts', ['scripts/grade.test.ts'])).toBe(
      [
        '// Written by scripts/property-only-mutants.ts for one Stryker run, and deleted after it.',
        "import { defineConfig } from 'vitest/config';",
        "import base from '../vitest.tooling.config.ts';",
        '',
        'export default defineConfig({',
        '  ...base,',
        '  test: { ...base.test, include: ["scripts/grade.test.ts"], coverage: { enabled: false } },',
        '});',
        '',
      ].join('\n'),
    );
  });

  it("builds a Stop hook module's config on the one that keeps its mutants out of the system's temporary folder", () => {
    const config = vitestConfig('scripts/stop-hook/grade.ts', ['scripts/stop-hook/grade.test.ts']);

    expect(config).toContain("import base from '../scripts/stop-hook/vitest.mutation.config.ts';");
    expect(config).toContain('...base.test, include: ["scripts/stop-hook/grade.test.ts"]');
  });
});
