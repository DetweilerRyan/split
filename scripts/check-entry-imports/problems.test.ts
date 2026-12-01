import { describe, expect, it } from 'vitest';
import { problems } from './problems.ts';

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
      "app/r/[room]/page.tsx imports '@/domain/room/roomPath' statically, so it loads before the Temporal polyfill. Load app code with import() in a loader in app/RoomApp.tsx, which installs the polyfill first. Route files, RoomApp and instrumentation-client.ts import only Next.js, React, stylesheets, each other and the modules scripts/check-entry-imports/rules.ts allows.",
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
      "app/r/[room]/page.tsx imports './_room-view/RoomView.root' with import(), which may load it before the Temporal polyfill. Load app code through a loader in app/RoomApp.tsx, which installs the polyfill first. Outside those loaders, a checked module may import() only app/RoomApp or a polyfill loader rules.ts allows, and a polyfill loader only its own package.",
      "app/RoomApp.tsx:12 has a next/dynamic loader that doesn't await loadTemporalPolyfill() before its import(), so its chunk may run without Temporal. Write the loader as an async function written in place, which awaits loadTemporalPolyfill() before it imports.",
      expect.stringContaining('app/RoomApp.tsx:30 has a next/dynamic loader'),
    ]);
  });

  it('passes when there is nothing to check', () => {
    expect(problems([])).toEqual([]);
  });
});
