import { existsSync, readFileSync } from 'node:fs';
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
import { within } from './stop-hook/select.ts';
import { TOOLING_TESTS } from './tooling-tests.ts';

const program = fileURLToPath(new URL('./tooling-tests.ts', import.meta.url));

/** A café's repository, on a branch that has changed nothing since `main`. */
function repository() {
  return branched('test:tooling:scored', {
    'package-lock.json': lockfile({ oxlint: '1.0.0' }),
    'app/cafe/Menu.tsx': 'export const Menu = 1;\n',
    'scripts/check-menu.ts': 'export const checked = 1;\n',
    'scripts/menu/prices.ts': 'export const prices = 1;\n',
    'src/utils/retainedCache.test.ts': "import { kept } from './retainedCache.testing';\nkept;\n",
    'src/utils/retainedCache.testing.ts': "export { kept } from './clock.testing';\n",
    'src/utils/clock.testing.ts': 'export const kept = 1;\n',
  });
}

const NONE = {
  status: 0,
  stdout: 'Nothing this branch changes calls for a tooling test.\n',
  stderr: '',
};

/** What a run prints that runs every tooling test and the score, since `because` changed. */
function ranAll(because: string) {
  return {
    status: 0,
    stdout: `Running every tooling test, since this branch changes "${because}", which runs them all.
test:tooling:scored []
`,
    stderr: '',
  };
}

describe('npm run test:tooling:changed', () => {
  it('says so and exits 0, starting no tooling test, when no change calls for one', () => {
    const cwd = repository();
    write(cwd, { 'README.md': '# Café\n', 'app/cafe/Menu.tsx': 'export const Menu = 2;\n' });

    expect(runIn(cwd, program)).toStrictEqual(NONE);

    commit(cwd, 'reprice the menu');
    expect(runIn(cwd, program)).toStrictEqual(NONE);
  });

  it('runs every tooling test, then the score, for a change to a tool, committed or not', () => {
    const cwd = repository();
    write(cwd, { 'scripts/check-menu.ts': 'export const checked = 2;\n' });

    expect(runIn(cwd, program)).toStrictEqual(ranAll('scripts/check-menu.ts'));

    commit(cwd, 'check the menu twice');
    expect(runIn(cwd, program)).toStrictEqual(ranAll('scripts/check-menu.ts'));
  });

  it('runs them for a file added to a tool’s folder, and for one deleted from it', () => {
    const added = repository();
    write(added, { 'scripts/menu/notes.md': '# Prices\n' });
    expect(runIn(added, program)).toStrictEqual(ranAll('scripts/menu/notes.md'));

    const deleted = repository();
    git(deleted, 'rm', '--quiet', 'scripts/menu/prices.ts');
    expect(runIn(deleted, program)).toStrictEqual(ranAll('scripts/menu/prices.ts'));
  });

  it('runs them for a change to a file that the app’s test one of them runs loads through another', () => {
    const cwd = repository();
    write(cwd, { 'src/utils/clock.testing.ts': 'export const kept = 2;\n' });

    expect(runIn(cwd, program)).toStrictEqual(ranAll('src/utils/clock.testing.ts'));
  });

  it('runs them for any package whose version changes', () => {
    const cwd = repository();
    write(cwd, { 'package-lock.json': lockfile({ oxlint: '1.0.1' }) });

    expect(runIn(cwd, program)).toStrictEqual(ranAll('package-lock.json'));
  });

  it('fails as the tooling tests or the score do', () => {
    const cwd = repository();
    write(cwd, { 'scripts/check-menu.ts': 'export const checked = 2;\n', 'tests-fail': '' });

    expect(runIn(cwd, program)).toStrictEqual({ ...ranAll('scripts/check-menu.ts'), status: 3 });
  });

  // What CI checks out for a pull request: its merge into main, with no branch on it.
  it('chooses by the branch’s own changes on its merge into a main that has moved on', () => {
    const cwd = repository();
    write(cwd, { 'app/cafe/Menu.tsx': 'export const Menu = 2;\n' });
    commit(cwd, 'reprice the menu');
    git(cwd, 'checkout', '--quiet', 'main');
    write(cwd, { 'scripts/check-menu.ts': 'export const checked = 2;\n' });
    commit(cwd, 'check the menu twice');
    git(cwd, 'checkout', '--quiet', '--detach');
    git(cwd, 'merge', '--quiet', '--no-ff', '-m', 'merge', 'branch');

    expect(runIn(cwd, program)).toStrictEqual(NONE);
  });
});

const { scripts } = z
  .object({
    scripts: z.object({
      'test:tooling': z.string(),
      'test:tooling:changed': z.string(),
      'test:tooling:scored': z.string(),
    }),
  })
  .parse(JSON.parse(readFileSync('package.json', 'utf8')));

describe('package.json', () => {
  // The owner's decision on #555: the definition of done runs the tooling tests only for a change
  // that could affect them.
  it('chooses with this script in npm run test:tooling:changed', () => {
    expect(scripts['test:tooling:changed']).toBe('node scripts/tooling-tests.ts');
  });

  // oxCrap's score of itself reads the coverage the tooling's unit tests write, so it follows them.
  it('runs every tooling test, then oxCrap’s score of itself, in what that script runs', () => {
    expect(scripts['test:tooling:scored']).toBe(
      'npm run test:tooling --silent && npm run oxcrap:tooling --silent',
    );
  });
});

describe('what runs every tooling test', { timeout: 60_000 }, () => {
  it('names only files and folders that exist', () => {
    const named = [...TOOLING_TESTS.shared, ...TOOLING_TESTS.sharedPaths];

    expect(named.filter((path) => !existsSync(path))).toStrictEqual([]);
  });

  // vitest.config.ts's real test runs one test of the app's, which fails with any file it loads.
  // `shared` follows a file's imports, as the unit test and the program's test above check.
  it('names in `shared` the app’s test that vitest.config.ts’s real test runs', () => {
    const run = /'(src\/[^']+\.test\.ts)'/.exec(readFileSync('vitest.config.real.test.ts', 'utf8'));

    expect(TOOLING_TESTS.shared).toContain(run?.[1]);
  });

  it('names every test file the tooling’s Vitest configs run', () => {
    const configs = scripts['test:tooling']
      .split(' && ')
      .filter((command) => command.startsWith('vitest run '));
    const files = filesRunBy(configs.join(' && '));

    expect([...files.keys()]).toStrictEqual(['tooling-unit', 'tooling-real']);
    expect(
      [...files.values()].flat().filter((file) => !within(TOOLING_TESTS.sharedPaths)(file)),
    ).toStrictEqual([]);
  });
});

describe('.github/workflows/ci.yml', () => {
  // A pull request's run chooses, as the definition of done does. A push to main runs every
  // tooling test, which catches what choosing misses.
  it('runs every tooling test and the score unless the run is a pull request’s', () => {
    const workflow = readFileSync('.github/workflows/ci.yml', 'utf8');

    expect(workflow).toContain(`
      - name: Every tooling test
        if: github.event_name != 'pull_request'
        run: npm run test:tooling
`);
    expect(workflow).toContain(`
      - name: CRAP score
        if: github.event_name != 'pull_request'
        run: npm run oxcrap:tooling
`);
    expect(workflow).toContain(`
      - name: Tooling tests
        if: github.event_name == 'pull_request'
        run: npm run test:tooling:changed
`);
  });
});
