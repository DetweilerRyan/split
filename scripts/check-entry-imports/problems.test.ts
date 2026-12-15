import { describe, expect, it } from 'vitest';

import { problems } from './problems.ts';

/** What every refusal's error ends with. */
const ALLOWED_INSTEAD =
  'Before the polyfill, the browser may load only Next.js, React, stylesheets, and the modules scripts/check-entry-imports/rules.ts lists.';

/** The error for an unguarded loader on line `line` of RoomApp. */
function unguarded(line: number) {
  return (
    `app/RoomApp.root.tsx:${line} has a next/dynamic loader that doesn't await loadTemporalPolyfill() before its import(), so its chunk may run without Temporal. ` +
    'Write the loader as an async function written in place. ' +
    'In a statement of its own, it awaits loadTemporalPolyfill(), imported from src/polyfills/temporal.ts, with no arguments. ' +
    'Then it imports, in a later statement, outside any function it declares. Bind no other loadTemporalPolyfill in the module.'
  );
}

describe('problems', () => {
  const clean = { modules: 3, sources: [], loaderEntries: 1, refusals: [] };
  const oneLoader = { count: 1, unguarded: [], early: [] };

  it('passes a walk with no refusals, whose loader count matches its entries', () => {
    expect(problems(clean, oneLoader, [])).toEqual([]);
  });

  it('words each refusal, saying where to load the module instead', () => {
    expect(
      problems(
        {
          ...clean,
          refusals: [
            { kind: 'root', route: '/area', module: 'app/area/Widget.tsx' },
            { kind: 'static', from: 'app/area/page.tsx', module: 'zod' },
            { kind: 'lazy', from: 'app/RoomApp.root.tsx', module: 'src/domain/thing.ts' },
          ],
        },
        oneLoader,
        [],
      ),
    ).toEqual([
      'Route /area renders app/area/Widget.tsx as a client component, so the browser loads it before the Temporal polyfill. ' +
        `Render app code through a loader in app/RoomApp.root.tsx, which installs the polyfill first. ${ALLOWED_INSTEAD}`,
      'app/area/page.tsx imports zod statically, so the browser loads it before the Temporal polyfill. ' +
        `Load app code with import() in a loader in app/RoomApp.root.tsx, which installs the polyfill first. ${ALLOWED_INSTEAD}`,
      'app/RoomApp.root.tsx imports src/domain/thing.ts with import(), which may load it before the Temporal polyfill. ' +
        'Load app code through a loader in app/RoomApp.root.tsx, which installs the polyfill first. ' +
        `A polyfill loader may import() only its own package. ${ALLOWED_INSTEAD}`,
    ]);
  });

  it('fails each loader that installs no polyfill first, by its line', () => {
    expect(
      problems({ ...clean, loaderEntries: 2 }, { count: 2, unguarded: [12, 20], early: [] }, []),
    ).toEqual([12, 20].map((line) => unguarded(line)));
  });

  it("fails each use of Temporal in a listed module's own code, by its module and line", () => {
    expect(
      problems(clean, oneLoader, [
        { path: 'app/area/page.tsx', line: 7 },
        { path: 'app/RoomApp.root.tsx', line: 4 },
      ]),
    ).toEqual([
      "app/area/page.tsx:7 uses Temporal, which the browser may run before the Temporal polyfill. Use Temporal only in code a loader in app/RoomApp.root.tsx imports, or in the loader's own statements after it awaits loadTemporalPolyfill().",
      "app/RoomApp.root.tsx:4 uses Temporal, which the browser may run before the Temporal polyfill. Use Temporal only in code a loader in app/RoomApp.root.tsx imports, or in the loader's own statements after it awaits loadTemporalPolyfill().",
    ]);
  });

  it('fails each import() in RoomApp outside its loaders, by its line', () => {
    expect(problems(clean, { ...oneLoader, early: [9] }, [])).toEqual([
      'app/RoomApp.root.tsx:9 has an import() outside its next/dynamic loaders, which may run before the Temporal polyfill. Import app code only in a loader, in a statement after it awaits loadTemporalPolyfill().',
    ]);
  });

  it('lists refusals, then uses of Temporal, then early import()s, then loaders, then the count', () => {
    expect(
      problems(
        { ...clean, loaderEntries: 0, refusals: [{ kind: 'root', route: '/', module: 'a.tsx' }] },
        { count: 1, unguarded: [3], early: [9] },
        [{ path: 'app/page.tsx', line: 2 }],
      ).map((error) => error.slice(0, error.indexOf(' '))),
    ).toEqual([
      'Route',
      'app/page.tsx:2',
      'app/RoomApp.root.tsx:9',
      'app/RoomApp.root.tsx:3',
      'app/RoomApp.root.tsx',
    ]);
  });

  it("fails a loader count that doesn't match the graph's next/dynamic entries", () => {
    expect(
      problems({ ...clean, loaderEntries: 0 }, { count: 2, unguarded: [], early: [] }, []),
    ).toEqual([
      "app/RoomApp.root.tsx has 2 next/dynamic loaders, but Next's module graph has 0 next/dynamic entries imported from it. The check verifies each loader's source, so each must load a chunk of its own, and a route must render app/RoomApp.root.tsx. If Next marks next/dynamic entries another way, update scripts/check-entry-imports/graph.ts.",
    ]);
  });
});
