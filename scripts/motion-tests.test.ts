import { describe, expect, it } from 'vitest';

import { changedPackage, type Files, motionTestsFor, PACKAGES, SHARED } from './motion-tests.ts';
import { repository } from './stop-hook/select.testing.ts';

/** A café's app: which files it has, and what each imports. */
const IMPORTS = {
  'app/cafe/Menu.motion.browser.test.tsx': [
    'app/cafe/Menu.tsx',
    'app/cafe/useSlide.motion.testing.ts',
  ],
  'app/cafe/Menu.specials.motion.browser.test.tsx': ['app/cafe/Menu.testing.tsx'],
  'app/cafe/Menu.browser.test.tsx': ['app/cafe/Menu.testing.tsx'],
  'app/cafe/Menu.testing.tsx': ['app/cafe/Menu.tsx', 'app/cafe/clock.testing.ts'],
  'app/cafe/Menu.stories.tsx': ['app/cafe/Menu.tsx', 'app/cafe/Menu.testing.tsx'],
  'app/cafe/Menu.tsx': [
    'app/cafe/_menu/MenuRow.tsx',
    'app/cafe/useSlide.ts',
    'src/money/price.ts',
    'app/cafe/Steam.tsx',
  ],
  'app/cafe/_menu/MenuRow.tsx': ['app/cafe/_menu/rowPlaces.ts'],
  'app/cafe/_menu/rowPlaces.ts': [],
  'app/cafe/useSlide.ts': [],
  'app/cafe/useSlide.motion.testing.ts': [],
  'app/cafe/clock.testing.ts': [],
  'app/cafe/Steam.tsx': [],
  'app/cafe/_till/Till.motion.browser.test.ts': ['app/cafe/_till/Till.tsx'],
  'app/cafe/_till/Till.tsx': ['app/cafe/Steam.tsx', 'src/money/price.ts'],
  'app/cafe/Sign.tsx': ['src/money/price.ts'],
  'app/fonts.ts': [],
  'app/browser-tests.setup.ts': ['app/fonts.ts', 'app/index.css'],
  'app/index.css': [],
  'src/money/price.ts': [],
  'vitest.config.ts': [],
  'vitest.config.motion.browser.test.ts': [],
} as const;

const MENU = [
  'app/cafe/Menu.motion.browser.test.tsx',
  'app/cafe/Menu.specials.motion.browser.test.tsx',
] as const;
const TILL = 'app/cafe/_till/Till.motion.browser.test.ts';

/** The café's files but those in `gone`. */
function without(...gone: readonly string[]): Files {
  const kept = Object.entries(IMPORTS).filter(([file]) => !gone.includes(file));
  return repository(
    kept.map(([file]) => file),
    Object.fromEntries(kept),
  );
}

function some(...tests: readonly string[]) {
  return { kind: 'some', tests };
}

describe('motionTestsFor', () => {
  it.each([
    ['a module: those beside it, named for it', 'app/cafe/Menu.tsx', MENU],
    ['a motion test: itself alone', 'app/cafe/Menu.motion.browser.test.tsx', [MENU[0]]],
    [
      'the Vitest config’s motion test: itself alone',
      'vitest.config.motion.browser.test.ts',
      ['vitest.config.motion.browser.test.ts'],
    ],
    ['a helper: those that import it', 'app/cafe/Menu.testing.tsx', MENU],
    ['a helper that another helper imports', 'app/cafe/clock.testing.ts', MENU],
    ['a motion helper: those that import it', 'app/cafe/useSlide.motion.testing.ts', [MENU[0]]],
    ['a part in the module’s private folder', 'app/cafe/_menu/MenuRow.tsx', MENU],
    ['a part of a part', 'app/cafe/_menu/rowPlaces.ts', MENU],
    ['code that modules in its folder and one below import', 'app/cafe/Steam.tsx', [...MENU, TILL]],
    ['a module with a motion test and no helper', 'app/cafe/_till/Till.tsx', [TILL]],
  ])('runs, for %s', (_, changed, tests) => {
    expect(motionTestsFor([changed], without())).toStrictEqual(some(...tests));
  });

  // Nothing but the helper's importer ties the motion test to the module.
  it('runs, for a module, the motion tests that import its helper', () => {
    const files = repository(
      ['app/oven/heat.ts', 'app/oven/heat.testing.ts', 'src/bun/Bun.motion.browser.test.tsx'],
      { 'src/bun/Bun.motion.browser.test.tsx': ['app/oven/heat.testing.ts'] },
    );

    expect(motionTestsFor(['app/oven/heat.ts'], files)).toStrictEqual(
      some('src/bun/Bun.motion.browser.test.tsx'),
    );
  });

  it('runs, for a module in another folder, the motion tests that import it', () => {
    const files = repository(['src/oven/heat.ts', 'app/bun/Bun.motion.browser.test.tsx'], {
      'app/bun/Bun.motion.browser.test.tsx': ['src/oven/heat.ts'],
    });

    expect(motionTestsFor(['src/oven/heat.ts'], files)).toStrictEqual(
      some('app/bun/Bun.motion.browser.test.tsx'),
    );
  });

  it.each([
    'README.md',
    'app/cafe/Menu.readme.md',
    'app/cafe/Menu.browser.test.tsx',
    'app/cafe/Menu.test.ts',
    'app/cafe/Menu.stories.tsx',
    'app/cafe/Sign.tsx',
    'scripts/tool.ts',
    'package.json',
    // Two modules with motion tests import it, from folders that neither hold it nor are in it.
    'src/money/price.ts',
  ])('runs none for a change to %s', (changed) => {
    expect(motionTestsFor([changed], without())).toStrictEqual(some());
  });

  it('runs none for no change', () => {
    expect(motionTestsFor([], without())).toStrictEqual(some());
  });

  it.each(SHARED)('runs every one for a change to %s', (shared) => {
    expect(motionTestsFor(['README.md', shared], without())).toStrictEqual({
      kind: 'all',
      because: shared,
    });
  });

  it('runs every one for a change to what the browser tests’ setup imports', () => {
    expect(motionTestsFor(['app/fonts.ts'], without())).toStrictEqual({
      kind: 'all',
      because: 'app/browser-tests.setup.ts',
    });
  });

  it('runs those beside a deleted module', () => {
    expect(motionTestsFor(['app/cafe/Menu.tsx'], without('app/cafe/Menu.tsx'))).toStrictEqual(
      some(...MENU),
    );
  });

  it('runs those that covered a renamed module under its old name, and those importing it under its new one', () => {
    const files = repository(
      ['app/cafe/Menu.motion.browser.test.tsx', 'app/cafe/Card.tsx', 'app/cafe/Page.tsx'],
      { 'app/cafe/Page.tsx': ['app/cafe/Card.tsx'] },
    );

    expect(motionTestsFor(['app/cafe/Menu.tsx', 'app/cafe/Card.tsx'], files)).toStrictEqual(
      some('app/cafe/Menu.motion.browser.test.tsx'),
    );
  });

  it('names no deleted motion test, and asks for no deleted file’s importers', () => {
    const files = without('app/cafe/Menu.motion.browser.test.tsx', 'app/cafe/useSlide.ts');
    const asked: string[] = [];

    expect(
      motionTestsFor(['app/cafe/Menu.motion.browser.test.tsx', 'app/cafe/useSlide.ts'], {
        ...files,
        importersOf: (file) => {
          asked.push(file);
          return files.importersOf(file);
        },
      }),
    ).toStrictEqual(some());
    // useSlide.ts's helper is still there, so it's asked for; what's gone isn't.
    expect(asked).toStrictEqual(['app/cafe/useSlide.motion.testing.ts']);
  });

  it('ends when modules import each other', () => {
    const files = repository(['app/a/one.ts', 'app/a/two.ts', 'app/a/two.motion.browser.test.ts'], {
      'app/a/one.ts': ['app/a/two.ts'],
      'app/a/two.ts': ['app/a/one.ts'],
    });

    expect(motionTestsFor(['app/a/one.ts'], files)).toStrictEqual(
      some('app/a/two.motion.browser.test.ts'),
    );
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
