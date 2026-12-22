import { describe, expect, it } from 'vitest';

import { afterDeleting, holding, lockfile } from './changed-tests.testing.ts';
import { changedPackage, type Files, testsFor } from './changed-tests.ts';
import { MOTION } from './motion-tests.ts';

function motionTestsFor(changed: readonly string[], files: Files) {
  return testsFor(MOTION, changed, files);
}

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

/** The café's files but those in `gone`. */
function without(...gone: readonly string[]) {
  return holding(
    Object.fromEntries(Object.entries(IMPORTS).filter(([file]) => !gone.includes(file))),
  );
}

function some(...tests: readonly string[]) {
  return { kind: 'some', tests };
}

describe('the motion tests', () => {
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
    // These run every story.
    '.storybook/preview.ts',
    'next.config.ts',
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

  it('runs those of two deleted modules and an edited one, together', () => {
    const files = holding({
      'app/cafe/Bun.motion.browser.test.ts': [],
      'app/cafe/Cup.motion.browser.test.ts': [],
      'app/cafe/Tea.motion.browser.test.ts': ['app/cafe/Tea.ts'],
      'app/cafe/Tea.ts': [],
    });
    const changed = ['app/cafe/Bun.ts', 'app/cafe/Cup.ts', 'app/cafe/Tea.ts'];

    expect(motionTestsFor(changed, files)).toStrictEqual(
      some(...files.listed.filter(MOTION.isTest)),
    );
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
    const files = afterDeleting(deleted, without(deleted));

    expect(motionTestsFor([deleted], files)).toStrictEqual(some(...tests));
  });
});

describe('a package whose version changes', () => {
  it('runs every motion test, for one that renders or drives them', () => {
    const [before, after] = [lockfile({ react: '1.0.0' }), lockfile({ react: '1.0.1' })];

    expect(changedPackage(MOTION.packages, before, after)).toBe('react');
  });

  it.each(['next', 'vite', 'axe-core', 'storybook'])(
    'runs none for %s, which runs every story',
    (name) => {
      const [before, after] = [lockfile({ [name]: '1.0.0' }), lockfile({ [name]: '1.0.1' })];

      expect(changedPackage(MOTION.packages, before, after)).toBeUndefined();
    },
  );
});
