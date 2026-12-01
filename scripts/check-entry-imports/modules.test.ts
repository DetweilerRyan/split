import { describe, expect, it } from 'vitest';
import { type Project, checkedModules } from './modules.ts';

/** A project held in memory: each file's path from the root, and its text. */
function project(files: Readonly<Record<string, string>>): Project {
  const paths = Object.keys(files);
  return {
    filesUnder: (folder) => paths.filter((path) => path.startsWith(`${folder}/`)),
    isFile: (path) => path in files,
    read: (path) => files[path] ?? '',
  };
}

const loaders = [
  "import dynamic from 'next/dynamic';",
  "import { loadTemporalPolyfill } from '@/polyfills/temporal';",
  'export const A = dynamic(async () => {',
  '  await loadTemporalPolyfill();',
  "  return import('./_feature/Feature');",
  '});',
  "export const B = dynamic(() => import('./_feature/Feature'));",
].join('\n');

describe('checkedModules', () => {
  it('reads each checked module once, sorted, resolving what it imports', () => {
    const modules = checkedModules(
      project({
        'app/page.tsx': "import { A } from './RoomApp';\nexport const later = () => import('@/x');",
        'app/RoomApp.tsx': loaders,
        'app/_feature/Feature.tsx': "import { thing } from '@/domain/thing';",
        'src/polyfills/temporal.ts':
          "export const load = () => import('temporal-polyfill/global');",
        'src/domain/thing.ts': '',
        'instrumentation-client.ts': "import './src/polyfills/temporal';",
      }),
    );

    expect(modules).toEqual([
      {
        file: 'app/RoomApp.tsx',
        imports: [
          { specifier: 'next/dynamic', resolved: null },
          { specifier: '@/polyfills/temporal', resolved: 'src/polyfills/temporal.ts' },
        ],
        lazyImports: [],
        unguardedLoaders: [7],
      },
      {
        file: 'app/page.tsx',
        imports: [{ specifier: './RoomApp', resolved: 'app/RoomApp.tsx' }],
        lazyImports: [{ specifier: '@/x', resolved: null }],
        unguardedLoaders: [],
      },
      {
        file: 'instrumentation-client.ts',
        imports: [{ specifier: './src/polyfills/temporal', resolved: 'src/polyfills/temporal.ts' }],
        lazyImports: [],
        unguardedLoaders: [],
      },
      {
        file: 'src/polyfills/temporal.ts',
        imports: [],
        lazyImports: [{ specifier: 'temporal-polyfill/global', resolved: null }],
        unguardedLoaders: [],
      },
    ]);
  });

  it('reads nothing when the project has none of the checked modules', () => {
    expect(checkedModules(project({ 'src/domain/thing.ts': '' }))).toEqual([]);
  });

  it("throws on a checked module that doesn't parse, naming it", () => {
    expect(() => checkedModules(project({ 'app/page.tsx': 'import {' }))).toThrow(
      /^app\/page\.tsx doesn't parse: /,
    );
  });
});
