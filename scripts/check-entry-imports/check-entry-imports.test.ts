import { describe, expect, it } from 'vitest';
import {
  isAllowed,
  isAllowedLazily,
  isChecked,
  lazyImports,
  problems,
  resolveImport,
  staticImports,
  unguardedLoaders,
} from './check-entry-imports.ts';

describe('isChecked', () => {
  it.each([
    'app/page.tsx',
    'app/r/[room]/page.tsx',
    'app/layout.tsx',
    'app/r/[room]/layout.tsx',
    'app/r/[room]/loading.tsx',
    'app/r/[room]/error.tsx',
    'app/global-error.tsx',
    'app/not-found.tsx',
    'app/RoomApp.tsx',
    'instrumentation-client.ts',
    'src/instrumentation-client.ts',
    'src/polyfills/temporal.ts',
    'src/polyfills/dialogClosedBy.ts',
  ])('checks %s, which loads before the polyfill', (path) => {
    expect(isChecked(path)).toBe(true);
  });

  it.each([
    'app/r/[room]/_room-view/RoomView.root.tsx',
    'app/ingest/_ingest-entry/IngestEntry.tsx',
    'app/api/mcp/route.ts',
    'app/robots.ts',
    'app/r/[room]/_room-view/page.tsx.snap',
    'app/mypage.tsx',
    'src/components/RoomEntry.tsx',
  ])('leaves %s, which loads after it or only on the server, to its own rules', (path) => {
    expect(isChecked(path)).toBe(false);
  });
});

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
});

describe('resolveImport', () => {
  const files = new Set([
    'app/RoomApp.tsx',
    'src/polyfills/temporal.ts',
    'src/domain/room/index.ts',
    'app/index.css',
  ]);
  function exists(path: string) {
    return files.has(path);
  }

  it('resolves a relative path from the importing file, adding the extension', () => {
    expect(resolveImport('app/r/[room]/page.tsx', '../../RoomApp', exists)).toBe('app/RoomApp.tsx');
    expect(resolveImport('app/layout.tsx', './index.css', exists)).toBe('app/index.css');
  });

  it('resolves the @/ alias to src/, and a folder to its index', () => {
    expect(resolveImport('app/RoomApp.tsx', '@/polyfills/temporal', exists)).toBe(
      'src/polyfills/temporal.ts',
    );
    expect(resolveImport('app/page.tsx', '@/domain/room', exists)).toBe('src/domain/room/index.ts');
  });

  it('resolves a package, or a path with no file, to nothing', () => {
    expect(resolveImport('app/page.tsx', 'next/navigation', exists)).toBeNull();
    expect(resolveImport('app/page.tsx', './missing', exists)).toBeNull();
  });
});

describe('isAllowed', () => {
  it.each([
    'next',
    'next/navigation',
    'react',
    'react/jsx-runtime',
    'react-dom',
    'react-dom/client',
  ])('allows %s', (specifier) => {
    expect(isAllowed({ specifier, resolved: null })).toBe(true);
  });

  it.each([
    'temporal-polyfill/global',
    'zod-temporal',
    'zod',
    'nextra',
    'react-markdown',
    'lucide-react',
  ])('refuses the package %s', (specifier) => {
    expect(isAllowed({ specifier, resolved: null })).toBe(false);
  });

  it('allows a stylesheet, and a module the check covers', () => {
    expect(isAllowed({ specifier: './index.css', resolved: 'app/index.css' })).toBe(true);
    expect(isAllowed({ specifier: '../RoomApp', resolved: 'app/RoomApp.tsx' })).toBe(true);
    expect(
      isAllowed({ specifier: '@/polyfills/temporal', resolved: 'src/polyfills/temporal.ts' }),
    ).toBe(true);
  });

  it("refuses app code, and a path that doesn't resolve", () => {
    expect(
      isAllowed({ specifier: '@/domain/room/roomPath', resolved: 'src/domain/room/roomPath.ts' }),
    ).toBe(false);
    expect(isAllowed({ specifier: './missing', resolved: null })).toBe(false);
  });
});

describe('isAllowedLazily', () => {
  it('allows RoomApp, and a polyfill loader', () => {
    expect(isAllowedLazily({ specifier: '../RoomApp', resolved: 'app/RoomApp.tsx' })).toBe(true);
    expect(
      isAllowedLazily({ specifier: '@/polyfills/temporal', resolved: 'src/polyfills/temporal.ts' }),
    ).toBe(true);
  });

  it.each([
    ['app code', './_room-view/RoomView.root', 'app/r/[room]/_room-view/RoomView.root.tsx'],
    ['another module the check covers', './layout', 'app/layout.tsx'],
    ['a package', 'next/navigation', null],
    ['a path worked out as it runs', '`./${name}`', null],
  ])('refuses %s', (_kind, specifier, resolved) => {
    expect(isAllowedLazily({ specifier, resolved })).toBe(false);
  });
});

describe('problems', () => {
  const nothing = { imports: [], lazyImports: [], unguardedLoaders: [] };

  it('passes modules that import only what they may', () => {
    expect(
      problems([
        {
          ...nothing,
          file: 'app/page.tsx',
          imports: [{ specifier: './RoomApp', resolved: 'app/RoomApp.tsx' }],
          lazyImports: [{ specifier: './RoomApp', resolved: 'app/RoomApp.tsx' }],
        },
      ]),
    ).toEqual([]);
  });

  it('fails each import a module may not make, saying where to load it instead', () => {
    expect(
      problems([
        {
          ...nothing,
          file: 'app/r/[room]/page.tsx',
          imports: [
            { specifier: 'next/navigation', resolved: null },
            { specifier: '@/domain/room/roomPath', resolved: 'src/domain/room/roomPath.ts' },
            { specifier: 'zod-temporal', resolved: null },
          ],
        },
      ]),
    ).toEqual([
      "app/r/[room]/page.tsx imports '@/domain/room/roomPath' statically, so it loads before the Temporal polyfill. Load app code with import() in a loader in app/RoomApp.tsx, which installs the polyfill first. Route files, RoomApp and instrumentation-client.ts import only Next.js, React, stylesheets and the modules scripts/check-entry-imports/check-entry-imports.ts allows.",
      expect.stringContaining("app/r/[room]/page.tsx imports 'zod-temporal' statically"),
    ]);
  });

  it('fails an import() of app code in a route file, and a loader that skips the polyfill', () => {
    expect(
      problems([
        {
          ...nothing,
          file: 'app/r/[room]/page.tsx',
          lazyImports: [
            { specifier: '../../RoomApp', resolved: 'app/RoomApp.tsx' },
            {
              specifier: './_room-view/RoomView.root',
              resolved: 'app/r/[room]/_room-view/RoomView.root.tsx',
            },
          ],
        },
        { ...nothing, file: 'app/RoomApp.tsx', unguardedLoaders: [12, 30] },
      ]),
    ).toEqual([
      "app/r/[room]/page.tsx imports './_room-view/RoomView.root' with import(), which may load it before the Temporal polyfill. Load app code through a loader in app/RoomApp.tsx, which installs the polyfill first. A route file may import() only app/RoomApp or a module in src/polyfills/.",
      "app/RoomApp.tsx:12 has a next/dynamic loader that doesn't await loadTemporalPolyfill() before its import(), so its chunk may run without Temporal. Write the loader as an async function written in place, which awaits loadTemporalPolyfill() before it imports.",
      expect.stringContaining('app/RoomApp.tsx:30 has a next/dynamic loader'),
    ]);
  });

  it('passes when there is nothing to check', () => {
    expect(problems([])).toEqual([]);
  });
});
