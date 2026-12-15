import {
  existsSync,
  globSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import {
  CONFIG_FOLDER_PREFIX,
  listPropertyOnlyMutants,
  literalGlob,
} from './property-only-mutants.ts';

const scratch = mkdtempSync(join(tmpdir(), 'property-only-mutants-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

/** A throwaway repository root with a small `stryker.config.json` and `files`, each empty. */
function project(files: readonly string[]) {
  const root = mkdtempSync(join(scratch, 'root-'));
  const base = { testRunner: 'vitest', vitest: { related: true }, thresholds: { break: 99 } };
  writeFileSync(join(root, 'stryker.config.json'), JSON.stringify(base));
  for (const file of files) {
    mkdirSync(join(root, dirname(file)), { recursive: true });
    writeFileSync(join(root, file), '');
  }
  return root;
}

/** The statuses the fake Stryker reports for the mutants on lines 1 and 2, by run. */
const statuses = { with: ['Killed', 'Killed'], without: ['Killed', 'Survived'] } as const;

/**
 * Runs the listing with a fake Stryker. It records each config and the Vitest config it names, as
 * they read when it runs, writes the report `statuses` gives, and exits with `exits` in turn.
 */
function list(args: readonly string[], root: string, exits: readonly number[] = [0, 0]) {
  const configFiles: string[] = [];
  const configs: unknown[] = [];
  const vitestConfigs: string[] = [];
  const stdout: string[] = [];
  const stderr: string[] = [];
  const status = listPropertyOnlyMutants(
    args,
    root,
    (configFile) => {
      const run = configs.length === 0 ? 'with' : 'without';
      const parsed: unknown = JSON.parse(readFileSync(join(root, configFile), 'utf8'));
      configFiles.push(configFile);
      configs.push(parsed);
      const folder = dirname(configFile);
      vitestConfigs.push(readFileSync(join(root, folder, `vitest.${run}.config.ts`), 'utf8'));
      const report = join(root, `reports/mutation/property-only/${run}.json`);
      mkdirSync(dirname(report), { recursive: true });
      const mutants = statuses[run].map((each, index) => ({
        mutatorName: 'ConditionalExpression',
        replacement: 'true',
        status: each,
        location: { start: { line: index + 1, column: 7 }, end: { line: index + 1, column: 30 } },
      }));
      writeFileSync(report, JSON.stringify({ files: { 'src/grade.ts': { mutants } } }));
      return exits[configs.length - 1] ?? 0;
    },
    { log: (line) => stdout.push(line), error: (line) => stderr.push(line) },
  );
  return { status, configFiles, configs, vitestConfigs, stdout, stderr };
}

function leftovers(root: string) {
  return readdirSync(root).filter((name) => name.startsWith(CONFIG_FOLDER_PREFIX));
}

describe('listPropertyOnlyMutants', () => {
  it('runs Stryker with and then without the property tests, and lists what only the first killed', () => {
    const root = project(['src/grade.ts', 'src/grade.test.ts', 'src/grade.property.test.ts']);
    const result = list(['src/grade.ts'], root);
    expect(result.status).toBe(0);
    expect(result.stdout).toEqual([
      'Running Stryker on src/grade.ts with its property tests.',
      'Running Stryker on src/grade.ts without its property tests.',
      'Only its property tests kill this mutant of src/grade.ts. Try each by hand with npm run test:examples -- src/grade.ts:',
      '  src/grade.ts:2:7-2:30 ConditionalExpression: true',
    ]);
    expect(result.stderr).toEqual([]);
    const folder = dirname(result.configFiles[0] ?? '');
    expect(folder).toMatch(/^\.property-only-mutants-\w+$/);
    expect(result.configFiles).toEqual([
      `${folder}/stryker.with.json`,
      `${folder}/stryker.without.json`,
    ]);
    expect(result.configs).toEqual(
      (['with', 'without'] as const).map((run) => ({
        testRunner: 'vitest',
        vitest: { related: true, configFile: `${folder}/vitest.${run}.config.ts` },
        thresholds: { break: null },
        mutate: ['src/grade.ts'],
        reporters: ['progress', 'json'],
        jsonReporter: { fileName: `reports/mutation/property-only/${run}.json` },
        htmlReporter: { fileName: `reports/mutation/property-only/${run}.html` },
      })),
    );
    expect(result.vitestConfigs[0]).toContain(
      'include: ["src/grade.test.ts","src/grade.property.test.ts"]',
    );
    expect(result.vitestConfigs[1]).toContain('include: ["src/grade.test.ts"]');
    expect(leftovers(root)).toEqual([]);
  });

  it('stops, with exit status 1, when Stryker fails, and still deletes its configs', () => {
    const root = project(['src/grade.ts', 'src/grade.test.ts', 'src/grade.property.test.ts']);
    const result = list(['src/grade.ts'], root, [1]);
    expect(result.status).toBe(1);
    expect(result.stdout).toEqual(['Running Stryker on src/grade.ts with its property tests.']);
    expect(result.stderr).toEqual(['Stryker failed on the run with the property tests.']);
    expect(result.configs).toHaveLength(1);
    expect(leftovers(root)).toEqual([]);
    expect(existsSync(join(root, 'reports/mutation/property-only/without.json'))).toBe(false);
  });

  it.each([
    [
      ['src/grade.ts', 'src/grade.test.ts'],
      'src/grade.ts has no grade.property.test.ts beside it.',
    ],
    [
      [
        'src/grade.ts',
        'src/grade.browser.test.ts',
        'src/grade.real.test.ts',
        'src/grade.property.test.ts',
      ],
      'src/grade.ts has no example test Stryker can run: a .test.ts beside it, not .browser. or .real.',
    ],
  ])('refuses a module beside %j with exit status 2: %s', (files, message) => {
    const root = project(files);
    expect(list(['src/grade.ts'], root)).toEqual({
      status: 2,
      configFiles: [],
      configs: [],
      vitestConfigs: [],
      stdout: [],
      stderr: [message],
    });
  });

  it('mutates a module under a folder named like a glob, such as [room], and runs its tests (#310)', () => {
    const root = project([
      'app/r/[room]/grade.ts',
      'app/r/[room]/grade.test.ts',
      'app/r/[room]/grade.property.test.ts',
    ]);
    const result = list(['app/r/[room]/grade.ts'], root);
    expect(result.status).toBe(0);
    expect(result.configs.map((config) => (config as { readonly mutate: unknown }).mutate)).toEqual(
      [['app/r/[[]room[]]/grade.ts'], ['app/r/[[]room[]]/grade.ts']],
    );
    expect(result.vitestConfigs[0]).toContain(
      'include: ["app/r/[[]room[]]/grade.test.ts","app/r/[[]room[]]/grade.property.test.ts"]',
    );
    expect(result.vitestConfigs[1]).toContain('include: ["app/r/[[]room[]]/grade.test.ts"]');
  });

  it('refuses a path with a comma and a brace, which no glob matches literally, with exit status 2', () => {
    const root = project(['src/{a,b}/grade.ts', 'src/{a,b}/grade.test.ts']);
    expect(list(['src/{a,b}/grade.ts'], root)).toEqual({
      status: 2,
      configFiles: [],
      configs: [],
      vitestConfigs: [],
      stdout: [],
      stderr: [
        "src/{a,b}/grade.ts has a comma and a brace, which Stryker's globs can't match literally.",
      ],
    });
  });

  it('refuses a path that is no module, with exit status 2', () => {
    const root = project(['src/grade.ts']);
    expect(list(['src/grade.test.ts'], root)).toEqual({
      status: 2,
      configFiles: [],
      configs: [],
      vitestConfigs: [],
      stdout: [],
      stderr: ["src/grade.test.ts isn't a module: give a .ts or .tsx file that isn't a test."],
    });
  });

  it('fails with a message when a report is no Stryker JSON report', () => {
    const root = project(['src/grade.ts', 'src/grade.test.ts', 'src/grade.property.test.ts']);
    expect(() =>
      listPropertyOnlyMutants(
        ['src/grade.ts'],
        root,
        () => {
          mkdirSync(join(root, 'reports/mutation/property-only'), { recursive: true });
          writeFileSync(join(root, 'reports/mutation/property-only/with.json'), '{"files":[]}');
          return 0;
        },
        { log: () => undefined, error: () => undefined },
      ),
    ).toThrow(
      `"${join(root, 'reports/mutation/property-only/with.json')}" isn't a Stryker JSON report.`,
    );
    expect(leftovers(root)).toEqual([]);
  });
});

describe('literalGlob', () => {
  // Node's glob reads patterns as minimatch does, which Stryker's `mutate` uses, and finds files on
  // disk, as Stryker does. property-only-mutants.property.test.ts checks generated paths, and
  // Vitest's picomatch too.
  it('finds only the file it was made from, among look-alikes, in the shapes Next.js names folders', () => {
    const paths = [
      'app/r/[room]/grade.ts',
      'app/[[...slug]]/grade.ts',
      'app/(group)/@(x)/+(y)/!(z)/grade.ts',
      'app/{x}/{1..3}/grade.ts',
      'app/star*/what?/grade.ts',
    ];
    const lookalikes = [
      'app/r/r/grade.ts',
      'app/s/grade.ts',
      'app/group/x/y/w/grade.ts',
      'app/x/1/grade.ts',
      'app/starry/whatx/grade.ts',
    ];
    const root = project([...paths, ...lookalikes]);

    for (const path of paths) {
      expect(globSync(literalGlob(path), { cwd: root })).toEqual([path]);
    }
  });
});
