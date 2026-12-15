import { describe, expect, it } from 'vitest';

import { client, exportOf, inPackage, moduleLine, pageRoute } from './graph.testing.ts';
import { formatError } from './graph.ts';
import { run } from './run.ts';

const roomApp = client('app/RoomApp.root.tsx');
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

/** Reads each app module from `files`, by its path, as the check reads the app's folder. */
function reading(files: Readonly<Record<string, string>>) {
  return (path: string): string | null => files[path] ?? null;
}

/** An app whose RoomApp is `loaders`, with nothing else to read. */
const roomAppOnly = reading({ 'app/RoomApp.root.tsx': loaders });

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
    expect(run({ graph: graph(), read: roomAppOnly })).toEqual({
      status: 0,
      stdout: [
        "The browser loads 3 modules before the Temporal polyfill, and the rules allow each. app/RoomApp.root.tsx's 1 loaders await it.",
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
      read: reading({
        'app/RoomApp.root.tsx': loaders.replace(
          'await loadTemporalPolyfill();',
          'void loadTemporalPolyfill();',
        ),
        'app/area/page.tsx': "'use client';\nexport const now = () => Temporal.Now.instant();",
      }),
    });

    expect(outcome).toEqual({
      status: 1,
      stdout: [],
      stderr: [
        'app/area/page.tsx imports zod statically, so the browser loads it before the Temporal polyfill. Load app code with import() in a loader in app/RoomApp.root.tsx, which installs the polyfill first. Before the polyfill, the browser may load only Next.js, React, stylesheets, and the modules scripts/check-entry-imports/rules.ts lists.',
        "app/area/page.tsx:2 uses Temporal, which the browser may run before the Temporal polyfill. Use Temporal only in code a loader in app/RoomApp.root.tsx imports, or in the loader's own statements after it awaits loadTemporalPolyfill().",
        "app/RoomApp.root.tsx:4 has a next/dynamic loader that doesn't await loadTemporalPolyfill() before its import(), so its chunk may run without Temporal. Write the loader as an async function written in place. In a statement of its own, it awaits loadTemporalPolyfill(), imported from src/polyfills/temporal.ts, with no arguments. Then it imports, in a later statement, outside any function it declares. Bind no other loadTemporalPolyfill in the module.",
      ],
    });
  });

  it('counts no loaders for an app without RoomApp, so a graph with none passes', () => {
    expect(run({ graph: exportOf(pageRoute('/')), read: reading({}) })).toEqual({
      status: 0,
      stdout: [
        "The browser loads 1 modules before the Temporal polyfill, and the rules allow each. app/RoomApp.root.tsx's 0 loaders await it.",
      ],
      stderr: [],
    });
  });

  it('reads a module under a root it is told holds packages, and fails one it is not', () => {
    const linked = '[@packages]/next/dist/client/app-index.js [app-client] (ecmascript)';
    const withLink = graph(moduleLine(linked));

    expect(run({ graph: withLink, read: roomAppOnly, packageRoots: ['@packages'] }).status).toBe(0);
    expect(run({ graph: withLink, read: roomAppOnly })).toMatchObject({
      status: 1,
      stderr: [expect.stringContaining('run the check with --package-root @packages')],
    });
  });

  it('fails with one error when the export is in a form it does not read', () => {
    expect(run({ graph: '', read: roomAppOnly })).toEqual({
      status: 1,
      stdout: [],
      stderr: [formatError('its first line is no `meta` line').message],
    });
  });

  it("fails with the parse error when RoomApp doesn't parse", () => {
    expect(run({ graph: graph(), read: reading({ 'app/RoomApp.root.tsx': 'import {' }) })).toEqual({
      status: 1,
      stdout: [],
      // The rest of the line is oxc-parser's own message.
      stderr: [expect.stringMatching(/^"app\/RoomApp\.root\.tsx" doesn't parse: .+$/)],
    });
  });

  it('reads the own code of each listed module the browser loads first, and only theirs', () => {
    const page = client('app/area/page.tsx');
    const server = '[project]/app/area/server.ts [app-rsc] (ecmascript)';
    const uses = "'use client';\nexport const now = () => Temporal.Now.instant();";
    const outcome = run({
      graph: graph(pageRoute('/area', [page]), moduleLine(page), moduleLine(server)),
      read: reading({
        'app/RoomApp.root.tsx': loaders.replace(
          '  return import',
          '  Temporal.Now.instant();\n  return import',
        ),
        'app/area/page.tsx': `\n${uses}`,
        'app/area/server.ts': uses,
      }),
    });

    expect(outcome).toEqual({
      status: 1,
      stdout: [],
      stderr: [
        "app/area/page.tsx:3 uses Temporal, which the browser may run before the Temporal polyfill. Use Temporal only in code a loader in app/RoomApp.root.tsx imports, or in the loader's own statements after it awaits loadTemporalPolyfill().",
      ],
    });
  });

  it("fails, naming it, when a module the browser loads first can't be read", () => {
    const page = client('app/area/page.tsx');

    expect(
      run({ graph: graph(pageRoute('/area', [page]), moduleLine(page)), read: roomAppOnly }),
    ).toEqual({
      status: 1,
      stdout: [],
      stderr: ['Next\'s module graph has "app/area/page.tsx", but the check can\'t read it.'],
    });
  });
});
