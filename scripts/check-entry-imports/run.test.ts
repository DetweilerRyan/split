import { describe, expect, it } from 'vitest';
import { formatError } from './graph.ts';
import { client, exportOf, inPackage, moduleLine, pageRoute } from './graph.testing.ts';
import { run } from './run.ts';

const roomApp = client('app/RoomApp.tsx');
const chunkEntry = client('app/_feature/Feature.tsx', 'ecmascript, next/dynamic entry');

/** RoomApp's source, with one loader that awaits the polyfill first. */
const loaders = [
  "'use client';",
  "import dynamic from 'next/dynamic';",
  "import { loadTemporalPolyfill } from '@/polyfills/temporal';",
  'export const Entry = dynamic(async () => {',
  '  await loadTemporalPolyfill();',
  "  return import('./_feature/Feature');",
  '});',
].join('\n');

/** A route that renders RoomApp, whose one loader imports a chunk; plus `lines`. */
function graph(...lines: readonly object[]) {
  return exportOf(
    pageRoute('/', [roomApp]),
    moduleLine(roomApp, [inPackage('next/dynamic.js')], [chunkEntry]),
    moduleLine(inPackage('next/dynamic.js')),
    moduleLine(chunkEntry),
    ...lines,
  );
}

describe('run', () => {
  it('passes with a count of the modules the browser loads first, and of the loaders', () => {
    expect(run({ graph: graph(), loaders })).toEqual({
      status: 0,
      stdout: [
        "The browser loads 3 modules before the Temporal polyfill, and the rules allow each. app/RoomApp.tsx's 1 loaders await it.",
      ],
      stderr: [],
    });
  });

  it('fails with an error for each problem', () => {
    const page = client('app/area/page.tsx');
    const outcome = run({
      graph: graph(
        pageRoute('/area', [page]),
        moduleLine(page, [inPackage('zod/index.js')]),
        moduleLine(inPackage('zod/index.js')),
      ),
      loaders: loaders.replace('await loadTemporalPolyfill();', 'void loadTemporalPolyfill();'),
    });

    expect(outcome).toEqual({
      status: 1,
      stdout: [],
      stderr: [
        'app/area/page.tsx imports zod statically, so the browser loads it before the Temporal polyfill. Load app code with import() in a loader in app/RoomApp.tsx, which installs the polyfill first. Before the polyfill, the browser may load only Next.js, React, stylesheets, and the modules scripts/check-entry-imports/rules.ts lists.',
        "app/RoomApp.tsx:4 has a next/dynamic loader that doesn't await loadTemporalPolyfill() before its import(), so its chunk may run without Temporal. Write the loader as an async function written in place, which awaits loadTemporalPolyfill() before it imports.",
      ],
    });
  });

  it('counts no loaders for an app without RoomApp, so a graph with none passes', () => {
    expect(run({ graph: exportOf(pageRoute('/')), loaders: null })).toEqual({
      status: 0,
      stdout: [
        "The browser loads 1 modules before the Temporal polyfill, and the rules allow each. app/RoomApp.tsx's 0 loaders await it.",
      ],
      stderr: [],
    });
  });

  it('reads a module under a root it is told holds packages, and fails one it is not', () => {
    const linked = '[@packages]/next/dist/client/app-index.js [app-client] (ecmascript)';
    const withLink = graph(moduleLine(linked));

    expect(run({ graph: withLink, loaders, packageRoots: ['@packages'] }).status).toBe(0);
    expect(run({ graph: withLink, loaders })).toMatchObject({
      status: 1,
      stderr: [expect.stringContaining('run the check with --package-root @packages')],
    });
  });

  it('fails with one error when the export is in a form it does not read', () => {
    expect(run({ graph: '', loaders })).toEqual({
      status: 1,
      stdout: [],
      stderr: [formatError('its first line is no `meta` line').message],
    });
  });

  it("fails with the parse error when RoomApp doesn't parse", () => {
    expect(run({ graph: graph(), loaders: 'import {' })).toEqual({
      status: 1,
      stdout: [],
      // The rest of the line is oxc-parser's own message.
      stderr: [expect.stringMatching(/^app\/RoomApp\.tsx doesn't parse: .+$/)],
    });
  });
});
