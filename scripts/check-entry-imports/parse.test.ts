import { describe, expect, it } from 'vitest';
import {
  lazyImports,
  lazyImportsOutsideLoaders,
  staticImports,
  unguardedLoaders,
} from './parse.ts';

describe('staticImports', () => {
  it('lists the imports and re-exports that run, once each', () => {
    const source = [
      "import { a } from './a';",
      "import b, { c } from './a';",
      "import './side-effect';",
      "export * from './all';",
      "export { d } from './d';",
    ].join('\n');

    expect(staticImports('x.ts', source)).toEqual(['./a', './side-effect', './all', './d']);
  });

  it('leaves out an import(), and an import or re-export of types only, which run nothing', () => {
    const source = [
      "import type { A } from './types';",
      "import { type B } from './more-types';",
      "export type { C } from './re-exported-types';",
      "export async function f() { return import('./lazy'); }",
    ].join('\n');

    expect(staticImports('x.ts', source)).toEqual([]);
  });

  it('keeps an import that brings a value along with a type', () => {
    expect(staticImports('x.ts', "import { type A, b } from './mixed';")).toEqual(['./mixed']);
  });

  it('reads JSX', () => {
    expect(staticImports('x.tsx', "import { A } from './a';\nexport const x = <A />;")).toEqual([
      './a',
    ]);
  });

  it("fails on a file that doesn't parse, naming it", () => {
    expect(() => staticImports('app/page.tsx', 'import {')).toThrow("app/page.tsx doesn't parse");
  });
});

describe('lazyImports', () => {
  it('lists what each import() imports, in any quotes, and leaves out static imports', () => {
    const source = [
      "import { a } from './a';",
      "export const b = () => import('./b');",
      'export const c = () => import("../c");',
      'export const d = () => import(`@/d`);',
    ].join('\n');

    expect(lazyImports('x.ts', source)).toEqual(['./b', '../c', '@/d']);
  });

  it('gives the text of an import() whose specifier is worked out, which names no file', () => {
    const source = [
      'export const e = (name) => import(`./${name}`);',
      'export const f = (g) => import(g);',
    ].join('\n');

    expect(lazyImports('x.ts', source)).toEqual(['`./${name}`', 'g']);
  });
});

describe('unguardedLoaders', () => {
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

    expect(unguardedLoaders('app/RoomApp.tsx', source)).toEqual([]);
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
    ['is a function defined elsewhere', 'load'],
  ])('reports a loader that %s, by its line', (_kind, loader) => {
    const source = `${guarded}\nexport const B = dynamic(${loader});\n`;

    expect(unguardedLoaders('app/RoomApp.tsx', source)).toEqual([7]);
  });

  it('follows next/dynamic under any name, and only next/dynamic', () => {
    const source = [
      "import lazy from 'next/dynamic';",
      "import dynamic from './other';",
      "export const A = lazy(() => import('./a'));",
      "export const B = dynamic(() => import('./b'));",
    ].join('\n');

    expect(unguardedLoaders('app/RoomApp.tsx', source)).toEqual([3]);
  });

  it('follows next/dynamic imported by name as its default', () => {
    const source = [
      "import { default as load } from 'next/dynamic';",
      "export const A = load(() => import('./a'));",
    ].join('\n');

    expect(unguardedLoaders('app/RoomApp.tsx', source)).toEqual([2]);
  });
});

describe('lazyImportsOutsideLoaders', () => {
  it('lists each import() outside a next/dynamic call, and leaves out the loaders own', () => {
    const source = [
      "import dynamic from 'next/dynamic';",
      "import { lazy } from 'react';",
      "export const A = dynamic(() => import('./a'));",
      "export const B = lazy(() => import('./b'));",
      "void import('./c');",
    ].join('\n');

    expect(lazyImportsOutsideLoaders('app/RoomApp.tsx', source)).toEqual(['./b', './c']);
  });

  it('lists every import() when nothing is imported from next/dynamic', () => {
    const source =
      "import * as D from 'next/dynamic';\nexport const A = D.default(() => import('./a'));";

    expect(lazyImportsOutsideLoaders('app/RoomApp.tsx', source)).toEqual(['./a']);
  });
});
