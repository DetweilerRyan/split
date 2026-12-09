import { describe, expect, it } from 'vitest';
import { problems } from './problems.ts';

/** What every refusal's error ends with. */
const ALLOWED_INSTEAD =
  'Before the polyfill, the browser may load only Next.js, React, stylesheets, and the modules scripts/check-entry-imports/rules.ts lists.';

describe('problems', () => {
  const clean = { modules: 3, loaderEntries: 1, refusals: [] };
  const oneLoader = { count: 1, unguarded: [] };

  it('passes a walk with no refusals, whose loader count matches its entries', () => {
    expect(problems(clean, oneLoader)).toEqual([]);
  });

  it('words each refusal, saying where to load the module instead', () => {
    expect(
      problems(
        {
          ...clean,
          refusals: [
            { kind: 'root', route: '/area', module: 'app/area/Widget.tsx' },
            { kind: 'static', from: 'app/area/page.tsx', module: 'zod' },
            { kind: 'lazy', from: 'app/RoomApp.tsx', module: 'src/domain/thing.ts' },
          ],
        },
        oneLoader,
      ),
    ).toEqual([
      'Route /area renders app/area/Widget.tsx as a client component, so the browser loads it before the Temporal polyfill. ' +
        `Render app code through a loader in app/RoomApp.tsx, which installs the polyfill first. ${ALLOWED_INSTEAD}`,
      'app/area/page.tsx imports zod statically, so the browser loads it before the Temporal polyfill. ' +
        `Load app code with import() in a loader in app/RoomApp.tsx, which installs the polyfill first. ${ALLOWED_INSTEAD}`,
      'app/RoomApp.tsx imports src/domain/thing.ts with import(), which may load it before the Temporal polyfill. ' +
        'Load app code through a loader in app/RoomApp.tsx, which installs the polyfill first. ' +
        `A polyfill loader may import() only its own package. ${ALLOWED_INSTEAD}`,
    ]);
  });

  it('fails each loader that installs no polyfill first, by its line', () => {
    expect(problems({ ...clean, loaderEntries: 2 }, { count: 2, unguarded: [12, 20] })).toEqual([
      "app/RoomApp.tsx:12 has a next/dynamic loader that doesn't await loadTemporalPolyfill() before its import(), so its chunk may run without Temporal. Write the loader as an async function written in place, which awaits loadTemporalPolyfill() before it imports.",
      "app/RoomApp.tsx:20 has a next/dynamic loader that doesn't await loadTemporalPolyfill() before its import(), so its chunk may run without Temporal. Write the loader as an async function written in place, which awaits loadTemporalPolyfill() before it imports.",
    ]);
  });

  it("fails a loader count that doesn't match the graph's next/dynamic entries", () => {
    expect(problems({ ...clean, loaderEntries: 0 }, { count: 2, unguarded: [] })).toEqual([
      "app/RoomApp.tsx has 2 next/dynamic loaders, but Next's module graph has 0 next/dynamic entries imported from it. The check verifies each loader's source, so each must load a chunk of its own, and a route must render app/RoomApp.tsx. If Next marks next/dynamic entries another way, update scripts/check-entry-imports/graph.ts.",
    ]);
  });
});
