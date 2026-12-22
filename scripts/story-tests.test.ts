import { describe, expect, it } from 'vitest';

import { afterDeleting, holding, lockfile } from './changed-tests.testing.ts';
import { changedPackage, type Files, testsFor } from './changed-tests.ts';
import { STORIES } from './story-tests.ts';

/** A café's app: which files it has, and what each imports. */
const IMPORTS = {
  '.storybook/main.ts': ['scripts/serve.ts'],
  '.storybook/preview.ts': ['src/components/ui/press.ts', 'app/fonts.ts'],
  'app/cafe/Menu.stories.tsx': ['app/cafe/Menu.tsx', 'src/sync/orders.testing.ts'],
  'app/cafe/Menu.browser.test.tsx': ['app/cafe/Menu.tsx'],
  'app/cafe/Menu.testing.ts': ['app/cafe/Menu.tsx'],
  'app/cafe/Menu.tsx': ['app/cafe/_menu/MenuRow.tsx'],
  'app/cafe/_menu/MenuRow.tsx': ['src/domain/price.ts'],
  'app/cafe/Till.stories.tsx': ['app/cafe/Till.tsx'],
  'app/cafe/Till.tsx': ['src/components/ui/Drawer.tsx'],
  'app/cafe/Sign.tsx': ['src/domain/price.ts'],
  'app/fonts.ts': [],
  'next.config.ts': ['src/env.ts'],
  'scripts/plugin.ts': [],
  'scripts/serve.ts': [],
  'scripts/tool.ts': [],
  'src/components/ui/Drawer.stories.tsx': ['src/components/ui/Drawer.tsx'],
  'src/components/ui/Drawer.tsx': ['src/utils/clock.ts'],
  'src/components/ui/press.ts': [],
  'src/domain/price.ts': [],
  'src/env.ts': [],
  'src/services/rates.ts': [],
  'src/sync/orders.testing.ts': ['src/sync/orders.ts'],
  'src/sync/orders.ts': ['src/domain/price.ts'],
  'src/utils/clock.ts': [],
  'vitest.config.ts': ['scripts/plugin.ts'],
} as const;

const MENU = 'app/cafe/Menu.stories.tsx';
const TILL = 'app/cafe/Till.stories.tsx';
const DRAWER = 'src/components/ui/Drawer.stories.tsx';

/** The café's files but those in `gone`. */
function without(...gone: readonly string[]) {
  return holding(
    Object.fromEntries(Object.entries(IMPORTS).filter(([file]) => !gone.includes(file))),
  );
}

function storiesFor(changed: readonly string[], files: Files) {
  return testsFor(STORIES, changed, files);
}

function some(...tests: readonly string[]) {
  return { kind: 'some', tests };
}

describe('the stories', () => {
  it.each([
    ['a component', 'app/cafe/Menu.tsx', [MENU]],
    ['a component’s part', 'app/cafe/_menu/MenuRow.tsx', [MENU]],
    ['a component other components render', 'src/components/ui/Drawer.tsx', [TILL, DRAWER]],
    ['a story, itself alone', MENU, [MENU]],
    ['a helper', 'src/sync/orders.testing.ts', [MENU]],
    // A story shows what these give it, so no folder is left out, as motion tests leave these out.
    ['a domain rule', 'src/domain/price.ts', [MENU]],
    ['sync code', 'src/sync/orders.ts', [MENU]],
    ['a utility', 'src/utils/clock.ts', [TILL, DRAWER]],
  ])('run where they load it, for %s', (_, changed, tests) => {
    expect(storiesFor([changed], without())).toStrictEqual(some(...tests));
  });

  it.each([
    'README.md',
    'app/cafe/Menu.readme.md',
    'app/cafe/Menu.browser.test.tsx',
    'app/cafe/Menu.testing.ts',
    'app/cafe/Sign.tsx',
    'package.json',
    'scripts/tool.ts',
    'src/services/rates.ts',
  ])('don’t run for a change to %s, which none loads', (changed) => {
    expect(storiesFor([changed], without())).toStrictEqual(some());
  });

  it('don’t run for no change', () => {
    expect(storiesFor([], without())).toStrictEqual(some());
  });

  it.each([
    '.storybook/main.ts',
    '.storybook/preview.ts',
    // One Storybook reads by its name, which nothing imports.
    '.storybook/preview-head.html',
    'app/fonts.ts',
    'app/index.css',
    'next.config.ts',
    'postcss.config.js',
    'scripts/plugin.ts',
    'scripts/serve.ts',
    'src/components/ui/press.ts',
    'src/domain/money/iso4217.json',
    'src/env.ts',
    'tsconfig.json',
    'vitest.config.ts',
  ])('all run for a change to %s, shared or loaded by a shared file', (shared) => {
    expect(storiesFor(['README.md', shared], without())).toStrictEqual({
      kind: 'all',
      because: shared,
    });
  });

  it('all run once a file in .storybook/ is deleted', () => {
    const preview = '.storybook/preview.ts';

    expect(storiesFor([preview], afterDeleting(preview, without(preview)))).toStrictEqual({
      kind: 'all',
      because: preview,
    });
  });

  it.each([
    ['a component', 'app/cafe/Menu.tsx', [MENU]],
    ['a helper', 'app/cafe/Menu.testing.ts', [MENU]],
    ['a browser test', 'app/cafe/Menu.browser.test.tsx', []],
    ['a document', 'app/cafe/Menu.readme.md', []],
    ['a story', MENU, []],
  ])('run where they’re named for its module, for %s that was deleted', (_, deleted, tests) => {
    const files = afterDeleting(deleted, without(deleted));

    expect(storiesFor([deleted], files)).toStrictEqual(some(...tests));
  });
});

describe('a package whose version changes', () => {
  it.each([
    'react',
    'lucide-react',
    'tailwind-merge',
    'temporal-polyfill',
    '@fontsource/fraunces',
    'vite',
    '@vitejs/plugin-react',
    'axe-core',
    'storybook',
  ])('runs every story, for %s', (name) => {
    const [before, after] = [lockfile({ [name]: '1.0.0' }), lockfile({ [name]: '1.0.1' })];

    expect(changedPackage(STORIES.packages, before, after)).toBe(name);
  });

  it('runs none for one that only the app’s other code loads', () => {
    const [before, after] = [lockfile({ ws: '1.0.0' }), lockfile({ ws: '1.0.1' })];

    expect(changedPackage(STORIES.packages, before, after)).toBeUndefined();
  });
});
