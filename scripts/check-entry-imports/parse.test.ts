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

  it('passes a loader that awaits the polyfill before its import()', () => {
    const source = `${guarded}\nexport const B = dynamic(async function load() { await loadTemporalPolyfill(); return import('./b'); });\n`;

    expect(readLoaders('app/RoomApp.tsx', source)).toEqual({ count: 2, unguarded: [] });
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
  ])('reports a loader that %s, by its line', (_kind, loader) => {
    const source = `${guarded}\nexport const B = dynamic(${loader});\n`;

    expect(readLoaders('app/RoomApp.tsx', source)).toEqual({ count: 2, unguarded: [7] });
  });

  it('follows next/dynamic under any name, and only next/dynamic', () => {
    const source = [
      "import lazy from 'next/dynamic';",
      "import dynamic from './other';",
      "export const A = lazy(() => import('./a'));",
      "export const B = dynamic(() => import('./b'));",
    ].join('\n');

    expect(readLoaders('app/RoomApp.tsx', source)).toEqual({ count: 1, unguarded: [3] });
  });

  it('follows next/dynamic imported by name as its default', () => {
    const source = [
      "import { default as load } from 'next/dynamic';",
      "export const A = load(() => import('./a'));",
    ].join('\n');

    expect(readLoaders('app/RoomApp.tsx', source)).toEqual({ count: 1, unguarded: [2] });
  });

  it('counts no loaders in a module that has none', () => {
    expect(readLoaders('app/RoomApp.tsx', 'export const A = 1;')).toEqual({
      count: 0,
      unguarded: [],
    });
  });

  it("fails a module that doesn't parse, naming it", () => {
    // The rest of the message is oxc-parser's own.
    expect(() => readLoaders('app/RoomApp.tsx', 'import {')).toThrow(
      /^app\/RoomApp\.tsx doesn't parse: .+$/,
    );
  });
});
