import { existsSync, globSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { branched, filesRunBy, git, lockfile, runIn, write } from './changed-tests.testing.ts';
import { isStory } from './stop-hook/select.ts';
import { STORIES } from './story-tests.ts';

const program = fileURLToPath(new URL('./story-tests.ts', import.meta.url));

const MENU = 'app/[cafe]/Menu.stories.tsx';
const TILL = 'app/[cafe]/Till.stories.tsx';

/** A café's repository, on a branch that has changed nothing since `main`. */
function repository() {
  return branched('test:stories', {
    'package-lock.json': lockfile({ next: '1.0.0', zod: '1.0.0' }),
    '.storybook/preview.ts': "import '@/press';\n",
    'app/[cafe]/Menu.tsx': "import { price } from '@/domain/price';\nexport const Menu = price;\n",
    [MENU]: "import { Menu } from './Menu';\nMenu;\n",
    'app/[cafe]/Till.tsx': 'export const Till = 1;\n',
    [TILL]: "import { Till } from './Till';\nTill;\n",
    'src/domain/price.ts': 'export const price = 1;\n',
    'src/press.ts': 'export {};\n',
    'tsconfig.json': JSON.stringify({ compilerOptions: { paths: { '@/*': ['./src/*'] } } }),
  });
}

/** What a run prints that runs every story, since `because` changed. */
function ranAll(because: string) {
  return {
    status: 0,
    stdout: `Running every story, since this branch changes "${because}", which runs them all.
test:stories []
`,
    stderr: '',
  };
}

describe('npm run test:stories:changed', () => {
  it('says so and exits 0, starting no story, when no change calls for one', () => {
    const cwd = repository();
    write(cwd, { 'README.md': '# Café\n', 'app/[cafe]/Sign.tsx': 'export const Sign = 1;\n' });

    expect(runIn(cwd, program)).toStrictEqual({
      status: 0,
      stdout: 'Nothing this branch changes calls for a story.\n',
      stderr: '',
    });
  });

  it('runs the stories that load a changed file, and those named for a renamed component', () => {
    const cwd = repository();
    write(cwd, { 'src/domain/price.ts': 'export const price = 2;\n' });
    git(cwd, 'mv', 'app/[cafe]/Till.tsx', 'app/[cafe]/CashDesk.tsx');

    expect(runIn(cwd, program)).toStrictEqual({
      status: 0,
      stdout: `Running the stories this branch could affect:
  ${MENU}
  ${TILL}
test:stories ${JSON.stringify([MENU, TILL])}
`,
      stderr: '',
    });
  });

  it('fails as the stories do', () => {
    const cwd = repository();
    write(cwd, { 'app/[cafe]/Till.tsx': 'export const Till = 2;\n', 'tests-fail': '' });

    expect(runIn(cwd, program)).toStrictEqual({
      status: 3,
      stdout: `Running the stories this branch could affect:
  ${TILL}
test:stories ${JSON.stringify([TILL])}
`,
      stderr: '',
    });
  });

  it('runs every story for a new file in .storybook/, what its files load, or a package', () => {
    const headed = repository();
    write(headed, { '.storybook/preview-head.html': '<meta name="cafe" />\n' });
    expect(runIn(headed, program)).toStrictEqual(ranAll('.storybook/preview-head.html'));

    const pressed = repository();
    write(pressed, { 'src/press.ts': 'export const press = 1;\n' });
    expect(runIn(pressed, program)).toStrictEqual(ranAll('src/press.ts'));

    const updated = repository();
    write(updated, { 'package-lock.json': lockfile({ next: '1.0.1', zod: '1.0.0' }) });
    expect(runIn(updated, program)).toStrictEqual(ranAll('next'));
  });
});

const { scripts } = z
  .object({
    scripts: z.object({
      test: z.string(),
      'test:stories': z.string(),
      'test:stories:changed': z.string(),
    }),
  })
  .parse(JSON.parse(readFileSync('package.json', 'utf8')));

describe('package.json', { timeout: 60_000 }, () => {
  // The owner's decision on #518: stories run on their own, and only for a change that could affect
  // them.
  it('runs no story in npm test, in either half', () => {
    const files = filesRunBy(scripts.test);

    expect([...files.keys()]).toEqual(expect.arrayContaining(['unit', 'browser (webkit)']));
    expect([...files.values()].flat().filter(isStory)).toStrictEqual([]);
  });

  it('runs every story in npm run test:stories', () => {
    const every = globSync('{app,src}/**/*.stories.tsx').toSorted();
    const files = [...filesRunBy(scripts['test:stories']).values()].flat();

    expect(every).not.toStrictEqual([]);
    expect(files.toSorted()).toStrictEqual(every);
  });

  it('chooses with this script in npm run test:stories:changed', () => {
    expect(scripts['test:stories:changed']).toBe('node scripts/story-tests.ts');
  });
});

describe('what runs every story', () => {
  it('names only files and folders that exist', () => {
    const named = [...STORIES.shared, ...STORIES.sharedFolders];

    expect(named.filter((path) => !existsSync(path))).toStrictEqual([]);
  });

  // Not only those package.json lists: axe-core comes with Storybook's accessibility addon.
  it('names only packages package-lock.json installs', () => {
    const { packages } = z
      .object({ packages: z.record(z.string(), z.unknown()) })
      .parse(JSON.parse(readFileSync('package-lock.json', 'utf8')));

    expect(
      STORIES.packages.filter((name) => !Object.hasOwn(packages, `node_modules/${name}`)),
    ).toStrictEqual([]);
  });
});
