import { existsSync, globSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  branched,
  commit,
  filesRunBy,
  git,
  lockfile,
  runIn,
  write,
} from './changed-tests.testing.ts';
import { MOTION } from './motion-tests.ts';
import { isMotionTest } from './stop-hook/select.ts';

const program = fileURLToPath(new URL('./motion-tests.ts', import.meta.url));

/** A café's repository, on a branch that has changed nothing since `main`. */
function repository() {
  return branched('test:motion', {
    'package-lock.json': lockfile({ react: '1.0.0', zod: '1.0.0' }),
    'app/[cafe]/Menu.tsx': "import { places } from './places';\nexport const Menu = places;\n",
    'app/[cafe]/places.ts': 'export const places = 1;\n',
    'app/[cafe]/Menu.motion.browser.test.tsx': "import { Menu } from './Menu';\nMenu;\n",
    'app/[cafe]/Till.tsx': 'export const Till = 1;\n',
    'app/[cafe]/Till.motion.browser.test.tsx': "import { Till } from './Till';\nTill;\n",
    'app/index.css': '',
    'tsconfig.json': JSON.stringify({ compilerOptions: { paths: { '@/*': ['./src/*'] } } }),
  });
}

/** Runs the program in `cwd`, and gives its exit status and what it and `test:motion` printed. */
function run(cwd: string) {
  return runIn(cwd, program);
}

const NONE = {
  status: 0,
  stdout: 'Nothing this branch changes calls for a motion test.\n',
  stderr: '',
};

/** What a run prints that chooses `tests`. */
function chose(...tests: readonly string[]) {
  return {
    status: 0,
    stdout: `Running the motion tests this branch could affect:
${tests.map((test) => `  ${test}\n`).join('')}test:motion ${JSON.stringify(tests)}
`,
    stderr: '',
  };
}

/** What a run prints that runs every motion test, since `because` changed. */
function ranAll(because: string) {
  return {
    status: 0,
    stdout: `Running every motion test, since this branch changes "${because}", which runs them all.
test:motion []
`,
    stderr: '',
  };
}

const MENU = 'app/[cafe]/Menu.motion.browser.test.tsx';
const TILL = 'app/[cafe]/Till.motion.browser.test.tsx';

describe('npm run test:motion:changed', () => {
  it('says so and exits 0, starting no tests, when no change calls for a motion test', () => {
    const cwd = repository();
    expect(run(cwd)).toStrictEqual(NONE);

    write(cwd, { 'README.md': '# Café\n', 'app/[cafe]/Sign.tsx': 'export const Sign = 1;\n' });

    expect(run(cwd)).toStrictEqual(NONE);
  });

  it('runs the motion tests of what the branch committed, and of what it hasn’t yet', () => {
    const cwd = repository();
    write(cwd, { 'app/[cafe]/places.ts': 'export const places = 2;\n' });
    commit(cwd, 'moves a place');

    expect(run(cwd)).toStrictEqual(chose(MENU));

    const untracked = 'app/[cafe]/Sign.motion.browser.test.tsx';
    write(cwd, { 'app/[cafe]/Till.tsx': 'export const Till = 2;\n', [untracked]: 'export {};\n' });

    expect(run(cwd)).toStrictEqual(chose(MENU, untracked, TILL));
  });

  // As the joining screen loads the tap guard, through a hook in a third folder (#516's review).
  it('runs the motion tests that load a primitive through other folders, by the @/ alias', () => {
    const cwd = repository();
    write(cwd, {
      'src/components/ui/press.ts': 'export const press = 1;\n',
      'app/[cafe]/_row/useSwipe.ts': "export { press } from '@/components/ui/press';\n",
      'app/[cafe]/places.ts': "export { press as places } from './_row/useSwipe';\n",
    });
    commit(cwd, 'adds a primitive');
    git(cwd, 'branch', '--force', 'main');
    write(cwd, { 'src/components/ui/press.ts': 'export const press = 2;\n' });

    expect(run(cwd)).toStrictEqual(chose(MENU));

    // rev-dep can't follow the alias without it, so nothing chosen by imports can be trusted.
    write(cwd, { 'tsconfig.json': '{ broken' });

    expect(run(cwd)).toStrictEqual(ranAll('tsconfig.json'));
  });

  it('leaves out what only main changed since the branch left it', () => {
    const cwd = repository();
    git(cwd, 'checkout', '--quiet', 'main');
    write(cwd, { 'app/[cafe]/Till.tsx': 'export const Till = 2;\n' });
    commit(cwd, 'changes the till');
    git(cwd, 'checkout', '--quiet', 'branch');

    expect(run(cwd)).toStrictEqual(NONE);
  });

  it('runs the motion tests beside a renamed or deleted module, under its old name', () => {
    const cwd = repository();
    git(cwd, 'mv', 'app/[cafe]/Till.tsx', 'app/[cafe]/CashDesk.tsx');
    commit(cwd, 'renames the till');

    expect(run(cwd)).toStrictEqual(chose(TILL));

    rmSync(join(cwd, 'app/[cafe]/CashDesk.tsx'));

    expect(run(cwd)).toStrictEqual(chose(TILL));
  });

  it('doesn’t run a motion test that was deleted', () => {
    const cwd = repository();
    write(cwd, { 'app/[cafe]/Till.tsx': 'export const Till = 2;\n' });
    rmSync(join(cwd, TILL));

    expect(run(cwd)).toStrictEqual(NONE);
  });

  it('runs every motion test for a shared file, or a package that could affect them all', () => {
    const styled = repository();
    write(styled, { 'app/index.css': ':root { --duration: 1s }' });
    expect(run(styled)).toStrictEqual(ranAll('app/index.css'));

    const updated = repository();
    write(updated, { 'package-lock.json': lockfile({ react: '1.0.0', zod: '2.0.0' }) });
    expect(run(updated)).toStrictEqual(NONE);
    write(updated, { 'package-lock.json': lockfile({ react: '1.0.1', zod: '2.0.0' }) });
    expect(run(updated)).toStrictEqual(ranAll('react'));
  });

  it('fails as the motion tests do', () => {
    const cwd = repository();
    write(cwd, { 'app/[cafe]/Till.tsx': 'export const Till = 2;\n', 'tests-fail': '' });

    expect(run(cwd)).toStrictEqual({ ...chose(TILL), status: 3 });
  });

  it('fails, saying why, with no main to compare with', () => {
    const cwd = repository();
    git(cwd, 'branch', '--quiet', '-D', 'main');

    const { status, stderr } = run(cwd);

    expect(status).toBe(1);
    expect(stderr).toContain("Couldn't find origin/main or main to compare with.");
  });
});

const packageJson = z
  .object({
    scripts: z.object({
      test: z.string(),
      'test:motion': z.string(),
      'test:motion:changed': z.string(),
    }),
    dependencies: z.record(z.string(), z.string()),
    devDependencies: z.record(z.string(), z.string()),
  })
  .parse(JSON.parse(readFileSync('package.json', 'utf8')));

describe('package.json', { timeout: 60_000 }, () => {
  // The owner's decision on #514: motion tests run on their own, and only for a change that could
  // affect them.
  it('runs no motion test in npm test, in either half', () => {
    const files = filesRunBy(packageJson.scripts.test);

    expect([...files.keys()]).toEqual(expect.arrayContaining(['unit', 'browser (webkit)']));
    expect([...files.values()].flat().filter(isMotionTest)).toStrictEqual([]);
  });

  it('runs every motion test in npm run test:motion, in both browsers', () => {
    const files = filesRunBy(packageJson.scripts['test:motion']);
    const every = globSync('{app/**/,src/**/,}*.motion.browser.test.{ts,tsx}').toSorted();

    expect(every).not.toStrictEqual([]);
    expect(
      Object.fromEntries([...files].map(([project, listed]) => [project, listed.toSorted()])),
    ).toStrictEqual({ 'motion (chromium)': every, 'motion (webkit)': every });
  });

  it('chooses with this script in npm run test:motion:changed', () => {
    expect(packageJson.scripts['test:motion:changed']).toBe('node scripts/motion-tests.ts');
  });
});

describe('what runs every motion test', () => {
  it('names only files that exist', () => {
    expect(MOTION.shared.filter((file) => !existsSync(file))).toStrictEqual([]);
  });

  it('names only packages package.json lists', () => {
    const listed = { ...packageJson.dependencies, ...packageJson.devDependencies };

    expect(MOTION.packages.filter((name) => !Object.hasOwn(listed, name))).toStrictEqual([]);
  });
});
