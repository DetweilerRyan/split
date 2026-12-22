import { describe, expect, it } from 'vitest';

import { lockfile } from './changed-tests.testing.ts';
import { changedPackage } from './changed-tests.ts';

describe('changedPackage', () => {
  const names = ['oven', 'till'];

  it('gives the first of the names whose version differs', () => {
    const before = lockfile({ oven: '1.0.0', till: '1.0.0' });

    expect(changedPackage(names, before, lockfile({ oven: '1.0.0', till: '1.0.1' }))).toBe('till');
    expect(changedPackage(names, before, lockfile({ oven: '2.0.0', till: '1.0.1' }))).toBe('oven');
  });

  it('gives one added or removed', () => {
    expect(changedPackage(names, lockfile({}), lockfile({ oven: '1.0.0' }))).toBe('oven');
    expect(changedPackage(names, lockfile({ oven: '1.0.0' }), lockfile({}))).toBe('oven');
  });

  it('gives none when only other packages, or another package’s own copy, differ', () => {
    const before = lockfile({ oven: '1.0.0', cup: '1.0.0', 'cup/node_modules/oven': '1.0.0' });
    const after = lockfile({ oven: '1.0.0', cup: '2.0.0', 'cup/node_modules/oven': '2.0.0' });

    expect(changedPackage(names, before, after)).toBeUndefined();
  });

  it('reads the root package, which names no version', () => {
    const root = JSON.stringify({ packages: { '': {} } });

    expect(changedPackage(names, root, root)).toBeUndefined();
  });
});
