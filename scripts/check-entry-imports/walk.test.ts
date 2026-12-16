import { describe, expect, it } from 'vitest';

import { BOOTSTRAP, client, exportOf, inPackage, moduleLine, pageRoute } from './graph.testing.ts';
import { readGraph } from './graph.ts';
import { nameOf, walk } from './walk.ts';

const roomApp = client('app/RoomApp.root.tsx');
const polyfill = client('src/polyfills/temporal.ts');
const chunk = client('app/_feature/Feature.tsx');
const chunkEntry = client('app/_feature/Feature.tsx', 'ecmascript, next/dynamic entry');
const thing = client('src/domain/thing.ts');

/** The walk of an export holding `lines`. */
function walked(...lines: readonly object[]) {
  return walk(readGraph(exportOf(...lines)));
}

describe('nameOf', () => {
  it('names an app module by its path, and a package by its name', () => {
    expect(nameOf({ kind: 'app', path: 'app/page.tsx' })).toBe('app/page.tsx');
    expect(nameOf({ kind: 'package', name: 'zod' })).toBe('zod');
  });
});

describe('walk', () => {
  /** A route that renders RoomApp, whose one loader imports the chunk after the polyfill. */
  const app = [
    pageRoute('/', [roomApp]),
    moduleLine(roomApp, [inPackage('next/dynamic.js'), polyfill], [chunkEntry]),
    moduleLine(inPackage('next/dynamic.js')),
    moduleLine(polyfill, [], [inPackage('temporal-polyfill/global.js')]),
    moduleLine(inPackage('temporal-polyfill/global.js')),
    moduleLine(chunkEntry, [chunk]),
    moduleLine(chunk, [thing]),
    moduleLine(thing),
  ];

  it('stops at a RoomApp loader and a polyfill loader, whose modules run after the polyfill', () => {
    expect(walked(...app)).toEqual({
      modules: 4,
      sources: ['app/RoomApp.root.tsx', 'src/polyfills/temporal.ts'],
      loaderEntries: 1,
      refusals: [],
    });
  });

  it('allows Next.js, React, stylesheets and the listed modules before the polyfill', () => {
    const layout = client('app/layout.tsx');
    const css = client('app/index.css', 'css');

    expect(
      walked(
        pageRoute('/', [layout, css]),
        moduleLine(layout, [
          inPackage('next/dist/compiled/react/index.js'),
          inPackage('react-dom/index.js'),
        ]),
        moduleLine(inPackage('next/dist/compiled/react/index.js'), [
          inPackage('@swc/helpers/esm/x.js'),
        ]),
        moduleLine(inPackage('react-dom/index.js')),
        moduleLine(inPackage('@swc/helpers/esm/x.js')),
        moduleLine(css),
      ),
    ).toEqual({ modules: 6, sources: ['app/layout.tsx'], loaderEntries: 0, refusals: [] });
  });

  it("allows a package's stylesheet, and follows nothing a stylesheet loads", () => {
    const layout = client('app/layout.tsx');
    const css = client('app/index.css', 'css');
    const packageCss = client('node_modules/@fontsource/x/400.css', 'css');
    /** A file a stylesheet's url() loads, which Turbopack names with no layer. */
    function asset(path: string): object {
      return {
        type: 'module',
        ident: `[project]/${path} (static in css, tag client)`,
        path: `[project]/${path}`,
        dependencies: { sync: [], async: [], traced: [] },
      };
    }
    const font = asset('node_modules/@fontsource/x/files/x-latin-400-normal.woff2');
    const image = asset('app/background.png');

    expect(
      walked(
        pageRoute('/', [layout, css, packageCss]),
        moduleLine(layout),
        moduleLine(css, [`[project]/app/background.png (static in css, tag client)`]),
        moduleLine(packageCss, [
          `[project]/node_modules/@fontsource/x/files/x-latin-400-normal.woff2 (static in css, tag client)`,
        ]),
        font,
        image,
      ),
    ).toEqual({ modules: 4, sources: ['app/layout.tsx'], loaderEntries: 0, refusals: [] });
  });

  it("walks through Next.js's own modules to the client instrumentation", () => {
    const require = inPackage('next/dist/lib/require-instrumentation-client.js');
    const instrumentation = client('instrumentation-client.ts');

    expect(
      walked(
        pageRoute('/'),
        moduleLine(BOOTSTRAP, [require]),
        moduleLine(require, [instrumentation]),
        moduleLine(instrumentation, [thing]),
        moduleLine(thing),
      ).refusals,
    ).toEqual([
      { kind: 'static', from: 'instrumentation-client.ts', module: 'src/domain/thing.ts' },
    ]);
  });

  it('refuses a client component a route renders that the rules leave out, naming the route', () => {
    const widget = client('app/area/Widget.tsx');

    expect(
      walked(
        pageRoute('/area', [widget]),
        pageRoute('/other', [widget]),
        moduleLine(widget, [thing]),
        moduleLine(thing),
      ),
    ).toEqual({
      modules: 1,
      sources: [],
      loaderEntries: 0,
      refusals: [{ kind: 'root', route: '/area', module: 'app/area/Widget.tsx' }],
    });
  });

  it('refuses each import of app code or a package, once, and walks no further', () => {
    const page = client('app/area/page.tsx');

    expect(
      walked(
        pageRoute('/area', [page]),
        pageRoute('/again', [page]),
        moduleLine(page, [thing, inPackage('zod/index.js'), inPackage('zod/v4.js')]),
        moduleLine(thing, [inPackage('zod-temporal/index.js')]),
        moduleLine(inPackage('zod/index.js')),
        moduleLine(inPackage('zod/v4.js')),
        moduleLine(inPackage('zod-temporal/index.js')),
      ).refusals,
    ).toEqual([
      { kind: 'static', from: 'app/area/page.tsx', module: 'src/domain/thing.ts' },
      { kind: 'static', from: 'app/area/page.tsx', module: 'zod' },
    ]);
  });

  it('refuses an import() of app code outside RoomApp, even of a next/dynamic entry', () => {
    const page = client('app/other/page.tsx');

    expect(
      walked(
        pageRoute('/other', [page]),
        moduleLine(page, [], [chunkEntry]),
        moduleLine(chunkEntry, [chunk]),
        moduleLine(chunk),
      ),
    ).toEqual({
      modules: 2,
      sources: ['app/other/page.tsx'],
      loaderEntries: 0,
      refusals: [{ kind: 'lazy', from: 'app/other/page.tsx', module: 'app/_feature/Feature.tsx' }],
    });
  });

  it('walks an import() of a listed module, as it walks a static import', () => {
    const page = client('app/page.tsx');
    const roomAppEntry = client('app/RoomApp.root.tsx', 'ecmascript, next/dynamic entry');

    expect(
      walked(
        pageRoute('/', [page]),
        moduleLine(page, [], [roomAppEntry]),
        moduleLine(roomAppEntry, [roomApp]),
        ...app.slice(1),
      ),
    ).toEqual({
      modules: 6,
      sources: ['app/page.tsx', 'app/RoomApp.root.tsx', 'src/polyfills/temporal.ts'],
      loaderEntries: 1,
      refusals: [],
    });
  });

  it("refuses an import() in RoomApp that isn't a next/dynamic entry, such as React's lazy", () => {
    expect(
      walked(
        pageRoute('/', [roomApp]),
        moduleLine(roomApp, [], [chunkEntry, chunk]),
        moduleLine(chunkEntry, [chunk]),
        moduleLine(chunk),
      ),
    ).toEqual({
      modules: 2,
      sources: ['app/RoomApp.root.tsx'],
      loaderEntries: 1,
      refusals: [
        { kind: 'lazy', from: 'app/RoomApp.root.tsx', module: 'app/_feature/Feature.tsx' },
      ],
    });
  });

  it("refuses a polyfill loader's import() of anything but its own package", () => {
    expect(
      walked(
        pageRoute('/', [polyfill]),
        moduleLine(polyfill, [], [inPackage('temporal-polyfill/global.js'), roomApp]),
        moduleLine(inPackage('temporal-polyfill/global.js')),
        moduleLine(roomApp),
      ).refusals,
    ).toEqual([
      { kind: 'lazy', from: 'src/polyfills/temporal.ts', module: 'app/RoomApp.root.tsx' },
    ]);
  });

  it("counts each of RoomApp's next/dynamic entries once, however many routes render it", () => {
    const other = client('app/_feature/Other.tsx', 'ecmascript, next/dynamic entry');

    expect(
      walked(
        pageRoute('/', [roomApp]),
        pageRoute('/again', [roomApp]),
        moduleLine(roomApp, [], [chunkEntry, other]),
        moduleLine(chunkEntry),
        moduleLine(other),
      ).loaderEntries,
    ).toBe(2);
  });
});
