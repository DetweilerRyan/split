import { describe, expect, it } from 'vitest';

import { afterDeleting, holding, lockfile } from './changed-tests.testing.ts';
import { changedPackage, type Files, testsFor } from './changed-tests.ts';
import { MOTION } from './motion-tests.ts';
import { SERVICE } from './service-tests.ts';
import { TOOLING } from './stop-hook/select.ts';
import { STORIES } from './story-tests.ts';
import { TOOLING_TESTS } from './tooling-tests.ts';

/** A café's repository, with a tool that checks its menu: its files, and what each imports. */
const IMPORTS = {
  '.storybook/main.ts': [],
  'app/cafe/Menu.tsx': ['src/domain/price.ts'],
  'app/service-tests.global-setup.ts': ['test-environment/tillServer.ts'],
  'e2e/thisMachine.test.ts': ['e2e/thisMachine.ts'],
  'e2e/thisMachine.ts': [],
  'next.config.ts': ['src/env.ts'],
  'scripts/check-menu.real.test.ts': ['test-environment/menuServer.ts'],
  'scripts/check-menu.test.ts': ['scripts/check-menu.ts', 'scripts/menu/prices.ts'],
  'scripts/check-menu.ts': ['scripts/menu/prices.ts'],
  'scripts/menu/prices.ts': [],
  'src/domain/price.ts': [],
  'src/env.ts': [],
  'src/utils/retainedCache.test.ts': [
    'src/utils/retainedCache.ts',
    'src/utils/retainedCache.testing.ts',
  ],
  'src/utils/retainedCache.testing.ts': ['src/utils/scheduler.testing.ts'],
  'src/utils/retainedCache.ts': [],
  'src/utils/scheduler.testing.ts': ['src/utils/scheduler.ts'],
  'src/utils/scheduler.ts': [],
  'test-environment/menuServer.ts': [],
  'test-environment/tillServer.ts': [],
  'vitest.config.ts': [],
} as const;

/** The café's files but those in `gone`. */
function without(...gone: readonly string[]) {
  return holding(
    Object.fromEntries(Object.entries(IMPORTS).filter(([file]) => !gone.includes(file))),
  );
}

function toolingTestsFor(changed: readonly string[], files: Files = without()) {
  return testsFor(TOOLING_TESTS, changed, files);
}

const NONE = { kind: 'some', tests: [] };

describe('the tooling tests', () => {
  it.each([
    'scripts/check-menu.ts',
    'scripts/check-menu.test.ts',
    'scripts/check-menu.real.test.ts',
    'scripts/menu/prices.ts',
    'scripts/check-menu.sh',
    'scripts/menu/README.md',
    'e2e/thisMachine.ts',
    'e2e/thisMachine.test.ts',
    'vitest.tooling.config.ts',
    'vitest.tooling-real.config.ts',
    '.oxlintrc.json',
    'oxlintrc.real.test.ts',
    '.rev-dep.config.jsonc',
    'rev-dep.config.real.test.ts',
    'stryker.config.json',
    'vitest.config.ts',
    'vitest.config.real.test.ts',
    '.oxcraprc.json',
    'tsconfig.json',
    'package.json',
    'package-lock.json',
    '.github/workflows/ci.yml',
    '.storybook/main.ts',
    '.storybook/fonts/menu.css',
    'next.config.ts',
    'app/service-tests.global-setup.ts',
  ])('all run for a change to %s', (path) => {
    expect(toolingTestsFor(['README.md', path])).toStrictEqual({ kind: 'all', because: path });
  });

  // vitest.config.ts's real test runs this test of the app's, which fails with any file it loads.
  it.each([
    'src/utils/retainedCache.test.ts',
    'src/utils/retainedCache.ts',
    'src/utils/retainedCache.testing.ts',
    'src/utils/scheduler.testing.ts',
  ])('all run for a change to %s, which the app’s test that one of them runs loads', (path) => {
    expect(toolingTestsFor(['README.md', path])).toStrictEqual({ kind: 'all', because: path });
  });

  it('all run for a tool that was deleted', () => {
    const deleted = 'scripts/check-menu.ts';

    expect(toolingTestsFor([deleted], afterDeleting(deleted, without(deleted)))).toStrictEqual({
      kind: 'all',
      because: deleted,
    });
  });

  it.each([
    'README.md',
    'docs/engineering/ci.md',
    'app/cafe/Menu.tsx',
    'app/cafe/Menu.browser.test.tsx',
    'src/domain/price.ts',
    'src/utils/retry.ts',
    'e2e/features/order.feature',
    'e2e/thisMachine.md',
    'playwright.config.ts',
    '.github/workflows/audit.yml',
    'scripts.md',
  ])('don’t run for a change to %s, which none depends on', (path) => {
    expect(toolingTestsFor([path])).toStrictEqual(NONE);
  });

  // The tests check that a file another suite's script names exists, not what it loads.
  it.each(['src/env.ts', 'test-environment/tillServer.ts'])(
    'don’t run for a change to %s, which a named path only loads',
    (path) => {
      expect(toolingTestsFor([path])).toStrictEqual(NONE);
    },
  );

  it('don’t run for no change', () => {
    expect(toolingTestsFor([])).toStrictEqual(NONE);
  });

  // None runs alone for what it loads. Until the script names the file, only a run of every
  // tooling test catches what the change breaks.
  it('don’t run for a change to a file outside the named paths, though a tooling test loads it', () => {
    expect(toolingTestsFor(['test-environment/menuServer.ts'])).toStrictEqual(NONE);
  });
});

describe('what runs every tooling test', () => {
  it('names each path the stop hook counts as tooling', () => {
    expect(TOOLING_TESTS.sharedPaths).toEqual(expect.arrayContaining([...TOOLING]));
  });

  // A real test of each script checks that every path it names exists.
  it.each([
    ['motion tests', MOTION],
    ['stories', STORIES],
    ['service tests', SERVICE],
  ])('names each path the script for the %s names', (_, suite) => {
    expect(TOOLING_TESTS.sharedPaths).toEqual(
      expect.arrayContaining([...suite.shared, ...suite.sharedPaths]),
    );
  });

  it('runs them for any package whose version changes, by naming package-lock.json', () => {
    const [before, after] = [lockfile({ oxlint: '1.0.0' }), lockfile({ oxlint: '1.0.1' })];

    expect(changedPackage(TOOLING_TESTS.packages, before, after)).toBeUndefined();
    expect(toolingTestsFor(['package-lock.json'])).toStrictEqual({
      kind: 'all',
      because: 'package-lock.json',
    });
  });
});
