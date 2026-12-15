import { describe, expect, it } from 'vitest';

import { readLoaders } from './parse.ts';

describe('readLoaders', () => {
  /** RoomApp's imports, then a loader that installs the polyfill first, on lines 3 to 6. */
  const guarded = [
    "import dynamic from 'next/dynamic';",
    "import { loadTemporalPolyfill } from '@/polyfills/temporal';",
    'export const A = dynamic(async () => {',
    '  await loadTemporalPolyfill();',
    "  return import('./a');",
    '});',
  ].join('\n');

  /** What RoomApp's source shows when it has `count` loaders, `unguarded` among them, and no early code. */
  function shows(count: number, unguarded: readonly number[] = []) {
    return { count, unguarded, temporal: [], early: [] };
  }

  it('passes a loader that awaits the polyfill before its import()', () => {
    const source = `${guarded}\nexport const B = dynamic(async function load() { await loadTemporalPolyfill(); return import('./b'); });\n`;

    expect(readLoaders('app/RoomApp.root.tsx', source)).toEqual(shows(2));
  });

  it.each([
    [
      'imported under another name',
      "import { loadTemporalPolyfill as install } from '@/polyfills/temporal';",
      'install',
    ],
    [
      'imported by a relative path',
      "import { loadTemporalPolyfill } from '../src/polyfills/temporal';",
      'loadTemporalPolyfill',
    ],
    [
      'imported by a path with its extension',
      "import { loadTemporalPolyfill } from '../src/polyfills/temporal.ts';",
      'loadTemporalPolyfill',
    ],
  ])('passes a loader that awaits the polyfill %s', (_kind, imported, name) => {
    const source = [
      "import dynamic from 'next/dynamic';",
      imported,
      `export const A = dynamic(async () => { await ${name}(); return import('./a'); });`,
    ].join('\n');

    expect(readLoaders('app/RoomApp.root.tsx', source)).toEqual(shows(1));
  });

  it('passes an import() in a function the loader makes after the await', () => {
    const source = `${guarded}\nexport const B = dynamic(async () => { await loadTemporalPolyfill(); const load = () => import('./b'); return load(); });\n`;

    expect(readLoaders('app/RoomApp.root.tsx', source)).toEqual(shows(2));
  });

  it.each([
    ['imports without awaiting the polyfill', "async () => import('./b')"],
    [
      'calls the polyfill without awaiting it',
      "async () => { void loadTemporalPolyfill(); return import('./b'); }",
    ],
    [
      'awaits the polyfill after its import()',
      "async () => { const b = import('./b'); await loadTemporalPolyfill(); return b; }",
    ],
    [
      'awaits the polyfill in the statement that imports',
      "async () => (await loadTemporalPolyfill(), import('./b'))",
    ],
    [
      'awaits the polyfill on one branch only',
      "async () => { if (x) await loadTemporalPolyfill(); return import('./b'); }",
    ],
    ['awaits something else', "async () => { await loadFonts(); return import('./b'); }"],
    ['imports nothing', 'async () => { await loadTemporalPolyfill(); return () => null; }'],
    ['is a function defined elsewhere', 'load'],
    [
      'awaits the polyfill with an argument, which can skip it',
      "async () => { await loadTemporalPolyfill({ Temporal: 1 }); return import('./b'); }",
    ],
    [
      'imports in a function it declares, which can run before the await',
      "async () => { const b = early(); await loadTemporalPolyfill(); return b; function early() { return import('./b'); } }",
    ],
    [
      'imports in a default value, before its body runs',
      "async (b = import('./b')) => { await loadTemporalPolyfill(); return b; }",
    ],
    [
      'imports in its options, outside the loader',
      "async () => { await loadTemporalPolyfill(); return import('./b'); }, { loading: () => import('./c') }",
    ],
  ])('reports a loader that %s, by its line', (_kind, loader) => {
    const source = `${guarded}\nexport const B = dynamic(${loader});\n`;

    expect(readLoaders('app/RoomApp.root.tsx', source)).toEqual(shows(2, [7]));
  });

  it.each([
    [
      'a local function',
      "async () => { const loadTemporalPolyfill = async () => {}; await loadTemporalPolyfill(); return import('./b'); }",
    ],
    [
      'a parameter',
      "async (loadTemporalPolyfill) => { await loadTemporalPolyfill(); return import('./b'); }",
    ],
  ])(
    'reports every loader when %s hides the import, since any binding of its name counts',
    (_kind, loader) => {
      const source = `${guarded}\nexport const B = dynamic(${loader});\n`;

      expect(readLoaders('app/RoomApp.root.tsx', source)).toEqual(shows(2, [3, 7]));
    },
  );

  it.each([
    ['a function of the module', 'async function loadTemporalPolyfill() {}'],
    ['a variable of the module', 'const loadTemporalPolyfill = async () => {};'],
    [
      'an import from another module',
      "import { loadTemporalPolyfill } from './polyfills/temporal';",
    ],
    ['a package', "import { loadTemporalPolyfill } from 'temporal-loader';"],
    ['a type-only import', "import type { loadTemporalPolyfill } from '@/polyfills/temporal';"],
    [
      'another name the polyfill exports',
      "import { loadTemporalPolyfill as load, other as loadTemporalPolyfill } from '@/polyfills/temporal';",
    ],
  ])('reports a loader that awaits a loadTemporalPolyfill from %s', (_kind, binding) => {
    const source = [
      "import dynamic from 'next/dynamic';",
      binding,
      "export const A = dynamic(async () => { await loadTemporalPolyfill(); return import('./a'); });",
    ].join('\n');

    expect(readLoaders('app/RoomApp.root.tsx', source)).toEqual(shows(1, [3]));
  });

  // Found by a local run on #302.
  it('reports each import() outside the loaders, by its line', () => {
    const source = [
      guarded,
      "export const preload = () => import('./a');",
      "function early() { return import('./b'); }",
    ].join('\n');

    expect(readLoaders('app/RoomApp.root.tsx', source)).toEqual({
      count: 1,
      unguarded: [],
      temporal: [],
      early: [7, 8],
    });
  });

  // Found by a local run on #302.
  it("reports each line that reads Temporal, except a loader's own statements after its await", () => {
    const source = [
      "import dynamic from 'next/dynamic';",
      "import { loadTemporalPolyfill } from '@/polyfills/temporal';",
      'export const at = Temporal.Now.instant();',
      'export const A = dynamic(async () => {',
      '  Temporal.Now.instant();',
      '  await loadTemporalPolyfill();',
      '  Temporal.Now.instant();',
      '  return import(Temporal.Now.instant() ? "./a" : "./b");',
      '  function early() { return Temporal.Now.instant(); }',
      '});',
    ].join('\n');

    expect(readLoaders('app/RoomApp.root.tsx', source)).toEqual({
      count: 1,
      unguarded: [],
      temporal: [3, 5, 9],
      early: [],
    });
  });

  it('follows next/dynamic under any name, and only next/dynamic', () => {
    const source = [
      "import lazy from 'next/dynamic';",
      "import dynamic from './other';",
      "export const A = lazy(() => import('./a'));",
      "export const B = dynamic(() => import('./b'));",
    ].join('\n');

    expect(readLoaders('app/RoomApp.root.tsx', source)).toEqual({
      count: 1,
      unguarded: [3],
      temporal: [],
      early: [4],
    });
  });

  it('follows next/dynamic imported by name as its default', () => {
    const source = [
      "import { default as load } from 'next/dynamic';",
      "export const A = load(() => import('./a'));",
    ].join('\n');

    expect(readLoaders('app/RoomApp.root.tsx', source)).toEqual(shows(1, [2]));
  });

  it('counts no loaders in a module that has none', () => {
    expect(readLoaders('app/RoomApp.root.tsx', 'export const A = 1;')).toEqual(shows(0));
  });

  it("fails a module that doesn't parse, naming it", () => {
    // The rest of the message is oxc-parser's own.
    expect(() => readLoaders('app/RoomApp.root.tsx', 'import {')).toThrow(
      /^"app\/RoomApp\.root\.tsx" doesn't parse: .+$/,
    );
  });
});
