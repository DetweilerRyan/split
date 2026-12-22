import { describe, expect, it } from 'vitest';

import { changedPackage, type Files, motionTestsFor, PACKAGES } from './motion-tests.ts';
import { repository } from './stop-hook/select.testing.ts';
import { isMotionTest } from './stop-hook/select.ts';

/** A café's app: which files it has, and what each imports. */
const IMPORTS = {
  'app/cafe/Menu.motion.browser.test.tsx': ['app/cafe/Menu.testing.tsx'],
  'app/cafe/Menu.specials.motion.browser.test.tsx': [
    'app/cafe/Menu.testing.tsx',
    'app/cafe/slide.motion.testing.ts',
  ],
  'app/cafe/Menu.browser.test.tsx': ['app/cafe/Menu.testing.tsx'],
  'app/cafe/Menu.testing.tsx': ['app/cafe/Menu.tsx', 'src/sync/orders.testing.ts'],
  'app/cafe/Menu.stories.tsx': ['app/cafe/Menu.tsx'],
  'app/cafe/Menu.tsx': ['app/cafe/_menu/MenuRow.tsx', 'src/domain/price.ts'],
  'app/cafe/_menu/MenuRow.tsx': ['src/hooks/useSwipe.ts'],
  'app/cafe/slide.motion.testing.ts': [],
  'app/cafe/Sign.tsx': ['src/domain/price.ts'],
  'src/hooks/useSwipe.ts': ['src/components/ui/press.ts'],
  'src/components/ui/press.ts': [],
  'src/components/ui/press.motion.browser.test.ts': ['src/components/ui/press.ts'],
  'src/domain/price.ts': ['src/domain/price.json'],
  'src/domain/price.json': [],
  'src/sync/orders.ts': [],
  'src/sync/orders.testing.ts': ['src/sync/orders.ts'],
  'app/fonts.ts': [],
  'app/browser-tests.setup.ts': ['app/fonts.ts'],
  'scripts/serve.ts': [],
  'scripts/tool.ts': [],
  'src/utils/scheduler.ts': [],
  'vitest.config.ts': ['scripts/serve.ts'],
  'vitest.config.motion.browser.test.ts': [],
} as const;

const MENU = [
  'app/cafe/Menu.motion.browser.test.tsx',
  'app/cafe/Menu.specials.motion.browser.test.tsx',
] as const;
const PRESS = 'src/components/ui/press.motion.browser.test.ts';

/** A repository where each file in `imports` imports the files it lists. */
function holding(imports: Readonly<Record<string, readonly string[]>>): Files {
  const files = Object.keys(imports);
  return {
    ...repository(files),
    motionTests: files.filter(isMotionTest),
    loadedBy: (file) => {
      const loaded = new Set([file]);
      // A set's loop also visits what's added to it on the way.
      for (const each of loaded) for (const next of imports[each] ?? []) loaded.add(next);
      return [...loaded];
    },
  };
}

/** The café's files but those in `gone`. */
function without(...gone: readonly string[]) {
  return holding(
    Object.fromEntries(Object.entries(IMPORTS).filter(([file]) => !gone.includes(file))),
  );
}

function some(...tests: readonly string[]) {
  return { kind: 'some', tests };
}

describe('motionTestsFor', () => {
  it.each([
    ['a module its tests load through a helper', 'app/cafe/Menu.tsx', MENU],
    ['a module’s part', 'app/cafe/_menu/MenuRow.tsx', MENU],
    ['a helper', 'app/cafe/Menu.testing.tsx', MENU],
    ['a motion helper', 'app/cafe/slide.motion.testing.ts', [MENU[1]]],
    ['a helper of code that chooses none', 'src/sync/orders.testing.ts', MENU],
    ['a motion test, itself alone', MENU[0], [MENU[0]]],
    // As the joining screen loads the tap guard, through a hook in a third folder (#516's review).
    ['a primitive another folder’s screen loads', 'src/components/ui/press.ts', [...MENU, PRESS]],
  ])('runs those that load it, for %s', (_, changed, tests) => {
    expect(motionTestsFor([changed], without())).toStrictEqual(some(...tests));
  });

  it.each([
    'README.md',
    'app/cafe/Menu.readme.md',
    'app/cafe/Menu.browser.test.tsx',
    'app/cafe/Menu.stories.tsx',
    'app/cafe/Sign.tsx',
    'package.json',
    'scripts/tool.ts',
    // The motion tests load these, but they're from folders that choose none.
    'src/domain/price.ts',
    'src/domain/price.json',
    'src/sync/orders.ts',
  ])('runs none for a change to %s', (changed) => {
    expect(motionTestsFor([changed], without())).toStrictEqual(some());
  });

  it.each(['domain', 'services', 'sync', 'utils'])(
    'runs none for code in src/%s, but a motion test there and what it loads from elsewhere',
    (folder) => {
      const test = `src/${folder}/till.motion.browser.test.ts`;
      const files = holding({
        [test]: [`src/${folder}/till.ts`],
        [`src/${folder}/till.ts`]: ['src/components/Drawer.tsx'],
        'src/components/Drawer.tsx': [],
      });

      expect(motionTestsFor([`src/${folder}/till.ts`], files)).toStrictEqual(some());
      expect(motionTestsFor([test], files)).toStrictEqual(some(test));
      // Which folder changed decides, not those the test loads it through.
      expect(motionTestsFor(['src/components/Drawer.tsx'], files)).toStrictEqual(some(test));
    },
  );

  it('runs none for no change', () => {
    expect(motionTestsFor([], without())).toStrictEqual(some());
  });

  it('runs, for changes together, what each runs alone', () => {
    const changed = [PRESS, 'src/domain/price.ts', 'app/cafe/slide.motion.testing.ts'];

    expect(motionTestsFor(changed, without())).toStrictEqual(some(MENU[1], PRESS));
  });

  it.each([
    'app/browser-tests.setup.ts',
    'app/fonts.ts',
    'app/index.css',
    'postcss.config.js',
    'scripts/serve.ts',
    'src/utils/scheduler.ts',
    'tsconfig.json',
    'vitest.config.ts',
  ])('runs every one for a change to %s, shared or loaded by a shared file', (shared) => {
    expect(motionTestsFor(['README.md', shared], without())).toStrictEqual({
      kind: 'all',
      because: shared,
    });
  });

  it.each([
    ['a module', 'app/cafe/Menu.tsx', MENU],
    ['a helper', 'app/cafe/Menu.testing.tsx', MENU],
    ['a browser test', 'app/cafe/Menu.browser.test.tsx', []],
    ['a story', 'app/cafe/Menu.stories.tsx', []],
    ['a document', 'app/cafe/Menu.readme.md', []],
    ['a motion test', MENU[0], []],
  ])('runs those named for its module, for %s that was deleted', (_, deleted, tests) => {
    const { loadedBy, ...files } = without(deleted);
    // Nothing loads it any more.
    function loads(file: string) {
      return loadedBy(file).filter((each) => each !== deleted);
    }

    expect(motionTestsFor([deleted], { ...files, loadedBy: loads })).toStrictEqual(some(...tests));
  });
});

describe('changedPackage', () => {
  function lockfile(versions: Readonly<Record<string, string>>) {
    const packages: Record<string, { readonly version?: string }> = { '': {} };
    for (const [name, version] of Object.entries(versions)) {
      packages[`node_modules/${name}`] = { version };
    }
    return JSON.stringify({ packages });
  }

  it.each(PACKAGES)('gives %s when its version differs', (name) => {
    expect(changedPackage(lockfile({ [name]: '1.0.0' }), lockfile({ [name]: '1.0.1' }))).toBe(name);
  });

  it('gives one added or removed', () => {
    expect(changedPackage(lockfile({}), lockfile({ react: '1.0.0' }))).toBe('react');
    expect(changedPackage(lockfile({ react: '1.0.0' }), lockfile({}))).toBe('react');
  });

  it('gives none when only other packages, or another package’s own copy, differ', () => {
    const before = lockfile({ react: '1.0.0', zod: '1.0.0', 'next/node_modules/react': '1.0.0' });
    const after = lockfile({ react: '1.0.0', zod: '2.0.0', 'next/node_modules/react': '2.0.0' });

    expect(changedPackage(before, after)).toBeUndefined();
  });
});
