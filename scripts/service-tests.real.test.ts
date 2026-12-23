import { existsSync, globSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { branched, filesRunBy, git, lockfile, runIn, write } from './changed-tests.testing.ts';
import { isServiceTest, SERVICE } from './service-tests.ts';

const program = fileURLToPath(new URL('./service-tests.ts', import.meta.url));

const TILL = 'app/api/_till/till.service.test.ts';
const STOCK = 'app/api/_stock/stock.service.test.ts';

/** A café's repository, on a branch that has changed nothing since `main`. */
function repository() {
  return branched('test:service', {
    'package-lock.json': lockfile({ vitest: '1.0.0', react: '1.0.0' }),
    'app/api/_till/till.ts':
      "import { price } from '@/domain/price';\nexport const till = price;\n",
    [TILL]: "import { till } from './till';\ntill;\n",
    'app/api/_stock/stock.ts': 'export const stock = 1;\n',
    [STOCK]: "import { stock } from './stock';\nstock;\n",
    'app/service-tests.global-setup.ts': "import '../test-environment/tillServer';\n",
    'src/domain/price.ts': 'export const price = 1;\n',
    'test-environment/tillServer.ts': "export const IMAGE = 'till:1.0.0';\n",
    'tsconfig.json': JSON.stringify({ compilerOptions: { paths: { '@/*': ['./src/*'] } } }),
  });
}

/** What a run prints that runs every service test, since `because` changed. */
function ranAll(because: string) {
  return {
    status: 0,
    stdout: `Running every service test, since this branch changes "${because}", which runs them all.
test:service []
`,
    stderr: '',
  };
}

describe('npm run test:service:changed', () => {
  it('says so and exits 0, starting no service test, when no change calls for one', () => {
    const cwd = repository();
    write(cwd, { 'README.md': '# Café\n', 'app/cafe/Sign.tsx': 'export const Sign = 1;\n' });

    expect(runIn(cwd, program)).toStrictEqual({
      status: 0,
      stdout: 'Nothing this branch changes calls for a service test.\n',
      stderr: '',
    });
  });

  it('runs the service tests that load a changed file, and those named for a renamed module', () => {
    const cwd = repository();
    write(cwd, { 'src/domain/price.ts': 'export const price = 2;\n' });
    git(cwd, 'mv', 'app/api/_stock/stock.ts', 'app/api/_stock/shelves.ts');

    expect(runIn(cwd, program)).toStrictEqual({
      status: 0,
      stdout: `Running the service tests this branch could affect:
  ${STOCK}
  ${TILL}
test:service ${JSON.stringify([STOCK, TILL])}
`,
      stderr: '',
    });
  });

  it('fails as the service tests do', () => {
    const cwd = repository();
    write(cwd, { 'app/api/_stock/stock.ts': 'export const stock = 2;\n', 'tests-fail': '' });

    expect(runIn(cwd, program)).toStrictEqual({
      status: 3,
      stdout: `Running the service tests this branch could affect:
  ${STOCK}
test:service ${JSON.stringify([STOCK])}
`,
      stderr: '',
    });
  });

  it('runs every service test for a change to how a service’s copy is started, or to a package', () => {
    const repinned = repository();
    write(repinned, { 'test-environment/tillServer.ts': "export const IMAGE = 'till:1.0.1';\n" });
    expect(runIn(repinned, program)).toStrictEqual(ranAll('test-environment/tillServer.ts'));

    const updated = repository();
    write(updated, { 'package-lock.json': lockfile({ vitest: '1.0.1', react: '1.0.0' }) });
    expect(runIn(updated, program)).toStrictEqual(ranAll('vitest'));
  });

  it('runs none for a package no service test runs on', () => {
    const cwd = repository();
    write(cwd, { 'package-lock.json': lockfile({ vitest: '1.0.0', react: '1.0.1' }) });

    expect(runIn(cwd, program).stdout).toBe(
      'Nothing this branch changes calls for a service test.\n',
    );
  });
});

const { scripts } = z
  .object({
    scripts: z.object({
      test: z.string(),
      'test:service': z.string(),
      'test:service:changed': z.string(),
    }),
  })
  .parse(JSON.parse(readFileSync('package.json', 'utf8')));

describe('package.json', { timeout: 60_000 }, () => {
  it('runs no service test in npm test, in either half', () => {
    const files = filesRunBy(scripts.test);

    expect([...files.keys()]).toEqual(expect.arrayContaining(['unit', 'browser (webkit)']));
    expect([...files.values()].flat().filter(isServiceTest)).toStrictEqual([]);
  });

  it('runs every service test in npm run test:service', () => {
    const every = globSync('{app,src}/**/*.service.test.ts').toSorted();
    const files = [...filesRunBy(scripts['test:service']).values()].flat();

    expect(every).not.toStrictEqual([]);
    expect(files.toSorted()).toStrictEqual(every);
  });

  // The owner's decision on #523: service tests run only for a change that could affect them.
  it('chooses with this script in npm run test:service:changed', () => {
    expect(scripts['test:service:changed']).toBe('node scripts/service-tests.ts');
  });
});

describe('what runs every service test', () => {
  it('names only files and folders that exist', () => {
    const named = [...SERVICE.shared, ...SERVICE.sharedFolders];

    expect(named.filter((path) => !existsSync(path))).toStrictEqual([]);
  });

  it('names only packages package-lock.json installs', () => {
    const { packages } = z
      .object({ packages: z.record(z.string(), z.unknown()) })
      .parse(JSON.parse(readFileSync('package-lock.json', 'utf8')));

    expect(
      SERVICE.packages.filter((name) => !Object.hasOwn(packages, `node_modules/${name}`)),
    ).toStrictEqual([]);
  });

  it('names the setup that starts each service’s copy, as vitest.config.ts does', () => {
    const config = readFileSync('vitest.config.ts', 'utf8');

    expect(config).toContain("globalSetup: ['app/service-tests.global-setup.ts']");
    expect(SERVICE.shared).toContain('app/service-tests.global-setup.ts');
  });
});
