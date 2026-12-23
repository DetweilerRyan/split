import { describe, expect, it } from 'vitest';

import { afterDeleting, holding, lockfile } from './changed-tests.testing.ts';
import { changedPackage, type Files, testsFor } from './changed-tests.ts';
import { isServiceTest, SERVICE } from './service-tests.ts';

/** A café's app, which calls a till service and a stock service: its files, and what each imports. */
const IMPORTS = {
  'app/api/_stock/stock.service.test.ts': ['app/api/_stock/stock.ts', 'src/sync/orders.testing.ts'],
  'app/api/_stock/stock.ts': ['src/services/rates.ts', 'src/utils/retry.ts'],
  'app/api/_till/till.service.test.ts': ['app/api/_till/till.ts'],
  'app/api/_till/till.test.ts': ['app/api/_till/till.ts'],
  'app/api/_till/till.ts': ['src/domain/price.ts', 'src/env.ts', 'src/utils/retry.ts'],
  'app/cafe/Menu.stories.tsx': ['app/cafe/Menu.tsx'],
  'app/cafe/Menu.tsx': ['src/components/ui/Drawer.tsx'],
  'app/service-tests.global-setup.ts': ['test-environment/tillServer.ts'],
  'convex/orders.test.ts': ['convex/orders.ts'],
  'convex/orders.ts': [],
  'scripts/plugin.ts': [],
  'scripts/tool.ts': [],
  'src/components/ui/Drawer.tsx': [],
  'src/domain/price.ts': [],
  'src/env.ts': [],
  'src/services/rates.ts': [],
  'src/sync/orders.testing.ts': ['src/sync/orders.ts'],
  'src/sync/orders.ts': [],
  'src/utils/retry.ts': [],
  'test-environment/tillServer.ts': [],
  'vitest.config.ts': ['scripts/plugin.ts'],
} as const;

const TILL = 'app/api/_till/till.service.test.ts';
const STOCK = 'app/api/_stock/stock.service.test.ts';

/** The café's files but those in `gone`. */
function without(...gone: readonly string[]) {
  return holding(
    Object.fromEntries(Object.entries(IMPORTS).filter(([file]) => !gone.includes(file))),
  );
}

function serviceTestsFor(changed: readonly string[], files: Files) {
  return testsFor(SERVICE, changed, files);
}

function some(...tests: readonly string[]) {
  return { kind: 'some', tests };
}

describe('a service test', () => {
  it.each([TILL, STOCK, 'src/sync/room.service.test.ts'])('is %s', (file) => {
    expect(isServiceTest(file)).toBe(true);
  });

  it.each([
    'app/api/_till/till.test.ts',
    'app/api/_till/till.service.ts',
    'app/api/_till/till.service.testing.ts',
    'app/api/_till/till.service.test.md',
    'app/service-tests.global-setup.ts',
  ])('is not %s', (file) => {
    expect(isServiceTest(file)).toBe(false);
  });
});

describe('the service tests', () => {
  it.each([
    ['the module one covers', 'app/api/_till/till.ts', [TILL]],
    ['a service test, itself alone', STOCK, [STOCK]],
    ['a helper', 'src/sync/orders.testing.ts', [STOCK]],
    // A service test checks what these make its module send, so no folder is left out.
    ['a domain rule', 'src/domain/price.ts', [TILL]],
    ['the settings its module reads', 'src/env.ts', [TILL]],
    ['a service the app calls', 'src/services/rates.ts', [STOCK]],
    ['sync code', 'src/sync/orders.ts', [STOCK]],
    ['a utility two modules share', 'src/utils/retry.ts', [STOCK, TILL]],
  ])('run where they load it, for %s', (_, changed, tests) => {
    expect(serviceTestsFor([changed], without())).toStrictEqual(some(...tests));
  });

  it.each([
    'README.md',
    'app/api/_till/till.readme.md',
    'app/api/_till/till.test.ts',
    'app/cafe/Menu.stories.tsx',
    'app/cafe/Menu.tsx',
    'package.json',
    'scripts/tool.ts',
    'src/components/ui/Drawer.tsx',
  ])('don’t run for a change to %s, which none loads', (changed) => {
    expect(serviceTestsFor([changed], without())).toStrictEqual(some());
  });

  it('don’t run for no change', () => {
    expect(serviceTestsFor([], without())).toStrictEqual(some());
  });

  it.each([
    'app/service-tests.global-setup.ts',
    // Where a service's local copy is named, with its version.
    'test-environment/tillServer.ts',
    'scripts/plugin.ts',
    'tsconfig.json',
    'vitest.config.ts',
  ])('all run for a change to %s, shared or loaded by a shared file', (shared) => {
    expect(serviceTestsFor(['README.md', shared], without())).toStrictEqual({
      kind: 'all',
      because: shared,
    });
  });

  // The setup deploys these to a service's copy, and no test loads one.
  it.each(['convex/orders.ts', 'convex/orders.test.ts', 'convex/README.md', 'convex/tables.ts'])(
    'all run for a change to %s, in the folder of functions a copy is given',
    (changed) => {
      expect(serviceTestsFor([changed], without())).toStrictEqual({
        kind: 'all',
        because: changed,
      });
    },
  );

  it('all run once a function is deleted', () => {
    const gone = 'convex/orders.ts';

    expect(serviceTestsFor([gone], afterDeleting(gone, without(gone)))).toStrictEqual({
      kind: 'all',
      because: gone,
    });
  });

  it.each([
    ['the module one covers', 'app/api/_till/till.ts', [TILL]],
    ['its unit test', 'app/api/_till/till.test.ts', []],
    ['a document', 'app/api/_till/till.readme.md', []],
    ['a service test', TILL, []],
  ])('run where they’re named for its module, for %s that was deleted', (_, deleted, tests) => {
    const files = afterDeleting(deleted, without(deleted));

    expect(serviceTestsFor([deleted], files)).toStrictEqual(some(...tests));
  });
});

describe('a package whose version changes', () => {
  it.each(['@liveblocks/node', 'convex', 'vitest', 'yjs', 'zod'])(
    'runs every service test, for %s',
    (name) => {
      const [before, after] = [lockfile({ [name]: '1.0.0' }), lockfile({ [name]: '1.0.1' })];

      expect(changedPackage(SERVICE.packages, before, after)).toBe(name);
    },
  );

  it('runs none for one that only the app’s other code loads', () => {
    const [before, after] = [lockfile({ react: '1.0.0' }), lockfile({ react: '1.0.1' })];

    expect(changedPackage(SERVICE.packages, before, after)).toBeUndefined();
  });
});
