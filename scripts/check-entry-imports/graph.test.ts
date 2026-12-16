import { describe, expect, it } from 'vitest';

import { BOOTSTRAP, client, exportOf, inPackage, moduleLine, pageRoute } from './graph.testing.ts';
import { formatError, readGraph, sourceOf } from './graph.ts';

/** A route line's coverage when Next read all its entries. */
const EXACT = { entries: 'exact', groups: 'exact' };

/** The message of the error `readGraph` throws for `detail`. */
function refused(detail: string) {
  return formatError(detail).message;
}

describe('formatError', () => {
  it('says what changed, which version the check reads, and what to do', () => {
    expect(formatError('its meta line says schema_version 2').message).toBe(
      "next analyze export's output isn't in the form scripts/check-entry-imports/graph.ts reads: " +
        'its meta line says schema_version 2. Next may have changed the format, which this check ' +
        'reads at schema_version 1. Read node_modules/next/dist/docs/01-app/02-guides/package-bundling.md, ' +
        'then update graph.ts to read the new form. Keep the check failing until it does, since a ' +
        'misread graph could pass a module that breaks the app in Safari.',
    );
  });
});

describe('sourceOf', () => {
  /** The roots a caller names as holding packages, as the real test names its fixture's. */
  const roots: ReadonlySet<string> = new Set(['@packages']);

  it.each([
    ['[project]/app/page.tsx', { kind: 'app', path: 'app/page.tsx' }],
    ['[project]/app/index.css', { kind: 'app', path: 'app/index.css' }],
    ['[project]/node_modules/next/dist/client/app-index.js', { kind: 'package', name: 'next' }],
    ['[project]/node_modules/@swc/helpers/esm/x.js', { kind: 'package', name: '@swc/helpers' }],
    ['[project]/node_modules/a/node_modules/zod/index.js', { kind: 'package', name: 'zod' }],
    ['[@packages]/zod-temporal/dist/index.js', { kind: 'package', name: 'zod-temporal' }],
    ['[@packages]/@scope/name/index.js', { kind: 'package', name: '@scope/name' }],
    [
      '[externals]/next/dist/compiled/next-server/app-page-turbo.runtime.prod.js',
      { kind: 'package', name: 'next' },
    ],
  ])('reads %s', (path, source) => {
    expect(sourceOf(path, roots)).toEqual(source);
  });

  it('reads [externals] as packages without being told', () => {
    expect(sourceOf('[externals]/zod/index.js', new Set())).toEqual({
      kind: 'package',
      name: 'zod',
    });
  });

  it.each([
    [
      'a root it was not told holds packages',
      '[@packages]/zod/index.js',
      new Set<string>(),
      '@packages',
    ],
    ['a root unlike any it knows', '[workspace]/app/page.tsx', roots, 'workspace'],
    [
      'an unknown root, even through node_modules/',
      '[other]/node_modules/zod/index.js',
      roots,
      'other',
    ],
  ])('refuses %s, naming it and saying to list it', (_kind, path, named, root) => {
    expect(() => sourceOf(path, named)).toThrow(
      `next analyze export names the module "${path}" under the root "[${root}]", which ` +
        "scripts/check-entry-imports/graph.ts doesn't read. If it holds only packages, as a " +
        `Turbopack additional root does, run the check with --package-root ${root}. Otherwise ` +
        'update graph.ts to read it. Keep the check failing until then, since a misread root ' +
        'could pass a module that breaks the app in Safari.',
    );
  });

  it('reads a folder only named like node_modules as app code', () => {
    expect(sourceOf('[project]/src/my_node_modules/x.ts', roots)).toEqual({
      kind: 'app',
      path: 'src/my_node_modules/x.ts',
    });
  });

  it('refuses a path with no root', () => {
    expect(() => sourceOf('app/page.tsx', roots)).toThrow(
      refused('the module path "app/page.tsx" has no root, such as [project]/'),
    );
  });
});

describe('readGraph', () => {
  const page = client('app/page.tsx');

  it("reads each route's first modules, and what each module imports", () => {
    const graph = readGraph(
      exportOf(
        pageRoute('/', [page]),
        moduleLine(
          page,
          [client('app/a.ts')],
          [client('app/b.ts', 'ecmascript, next/dynamic entry')],
        ),
        moduleLine(client('app/a.ts')),
        moduleLine(client('app/b.ts', 'ecmascript, next/dynamic entry')),
      ),
    );

    expect(graph.roots).toEqual([
      { route: '/', ident: BOOTSTRAP },
      { route: '/', ident: page },
    ]);
    expect(graph.modules.get(page)).toEqual({
      source: { kind: 'app', path: 'app/page.tsx' },
      dynamicEntry: false,
      stylesheet: false,
      sync: [client('app/a.ts')],
      async: [client('app/b.ts', 'ecmascript, next/dynamic entry')],
    });
    expect(
      graph.modules.get(client('app/b.ts', 'ecmascript, next/dynamic entry'))?.dynamicEntry,
    ).toBe(true);
  });

  it('marks a module a stylesheet when Turbopack marks it css, whatever its path', () => {
    const sheet = client('node_modules/@fontsource/x/400.css', 'css');
    const reference = client('app/index.css', 'css, css client reference');
    const classNames = client('app/x.module.css', 'css module');
    const script = client('app/looks-like.css', 'ecmascript');
    const font = '[project]/app/font.woff2 (static in css, tag client)';
    const graph = readGraph(
      exportOf(
        pageRoute('/', [sheet, reference, classNames, script]),
        moduleLine(sheet),
        moduleLine(reference),
        moduleLine(classNames),
        moduleLine(script),
        {
          type: 'module',
          ident: font,
          path: '[project]/app/font.woff2',
          dependencies: { sync: [], async: [], traced: [] },
        },
      ),
    );

    expect(
      [sheet, reference, classNames, script, font].map(
        (ident) => graph.modules.get(ident)?.stylesheet,
      ),
    ).toEqual([true, true, true, false, false]);
  });

  it('reads a route with no page, whose server entry lists no client components', () => {
    const graph = readGraph(
      exportOf({
        type: 'route',
        coverage: EXACT,
        route: '/api/thing',
        entries: [
          { module_ident: BOOTSTRAP, role: 'route' },
          { module_ident: '[project]/server [app-route] (ecmascript)', entry_kind: 'server' },
        ],
      }),
    );

    expect(graph.roots).toEqual([{ route: '/api/thing', ident: BOOTSTRAP }]);
  });

  it('skips the lines it has no use for, such as output chunks', () => {
    const graph = readGraph(
      exportOf(pageRoute('/'), { type: 'output', route: '/', modules: [] }, { type: 'part' }),
    );

    expect([...graph.modules.keys()]).toEqual([BOOTSTRAP]);
  });

  it.each([
    ['an empty export', '', 'its first line is no `meta` line'],
    ['a line that is not JSON', '{"type":"meta"\n', "line 1 isn't JSON"],
    ['a line with no type', '{"schema_version":1}', "line 1 isn't an object with a string `type`"],
    [
      'a first line that is not the meta line',
      JSON.stringify(moduleLine(BOOTSTRAP)),
      'its first line is no `meta` line',
    ],
    [
      'another schema_version',
      JSON.stringify({ type: 'meta', schema_version: 2, route_count: 0 }),
      'its meta line says schema_version 2',
    ],
    [
      'a meta line with no schema_version',
      JSON.stringify({ type: 'meta', route_count: 0 }),
      'its meta line says schema_version undefined',
    ],
  ])('refuses %s', (_kind, jsonl, detail) => {
    expect(() => readGraph(jsonl)).toThrow(refused(detail));
  });

  it("keeps JSON's own error as the cause of a line that is not JSON", () => {
    let thrown: unknown;
    try {
      readGraph('{"type":"meta"\n');
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toHaveProperty('cause.name', 'SyntaxError');
  });

  it('refuses an export with fewer route lines than its meta line counts', () => {
    const [meta, ...rest] = exportOf(pageRoute('/'), pageRoute('/other')).split('\n');
    const cut = [meta, ...rest.slice(0, -1)].join('\n');

    expect(() => readGraph(cut)).toThrow(
      refused('its meta line counts 2 routes, but it has 1 route lines'),
    );
  });

  it.each([
    [
      'a route line with no route',
      { type: 'route', entries: [] },
      'a route line has no string `route`',
    ],
    [
      'a route whose entries Next could not read in full',
      { type: 'route', route: '/', coverage: { entries: 'unknown' }, entries: [] },
      'the route line for "/" has no `coverage` whose `entries` are \'exact\'',
    ],
    [
      'a route line with no coverage',
      { type: 'route', route: '/', entries: [] },
      'the route line for "/" has no `coverage` whose `entries` are \'exact\'',
    ],
    [
      'a route line with no entries',
      { type: 'route', route: '/', coverage: EXACT },
      'the route line for "/" has no list of objects `entries`',
    ],
    [
      'an entry with no module',
      { type: 'route', route: '/', coverage: EXACT, entries: [{ entry_kind: 'client_bootstrap' }] },
      'an entry of the route line for "/" has no string `module_ident`',
    ],
    [
      "a page's server entry with no client components",
      {
        type: 'route',
        coverage: EXACT,
        route: '/',
        entries: [
          { module_ident: BOOTSTRAP, entry_kind: 'client_bootstrap' },
          { module_ident: 'server', entry_kind: 'server', clientReferences: [] },
        ],
      },
      'the server entry of the route line for "/" has no list of objects `client_references`',
    ],
    [
      'a client component with no module',
      {
        type: 'route',
        coverage: EXACT,
        route: '/',
        entries: [{ module_ident: 'server', entry_kind: 'server', client_references: [{}] }],
      },
      'a client reference of the route line for "/" has no string `module_ident`',
    ],
  ])('refuses %s', (_kind, line, detail) => {
    expect(() => readGraph(exportOf(line))).toThrow(refused(detail));
  });

  it.each([
    ['a module line with no ident', { type: 'module' }, 'a module line has no string `ident`'],
    [
      'a module line with no path',
      { type: 'module', ident: 'x', dependencies: { sync: [], async: [] } },
      'the module line for "x" has no string `path`',
    ],
    [
      'a module line with no dependencies',
      { type: 'module', ident: 'x', path: '[project]/x' },
      'the module line for "x" has no object `dependencies`',
    ],
    [
      'dependencies with no static imports',
      { type: 'module', ident: 'x', path: '[project]/x', dependencies: { async: [] } },
      'the module line for "x"\'s dependencies has no list of strings `sync`',
    ],
    [
      'dependencies whose import() list holds something other than strings',
      { type: 'module', ident: 'x', path: '[project]/x', dependencies: { sync: [], async: [1] } },
      'the module line for "x"\'s dependencies has no list of strings `async`',
    ],
    [
      'dependencies with a kind of edge it does not know',
      {
        type: 'module',
        ident: 'x',
        path: '[project]/x',
        dependencies: { sync: [], async: [], traced: [], worker: [] },
      },
      'the module line for "x" has a `dependencies` key "worker" it doesn\'t know',
    ],
  ])('refuses %s', (_kind, line, detail) => {
    expect(() => readGraph(exportOf(line))).toThrow(refused(detail));
  });

  it('refuses a module it has no line for, whether a route or another module names it', () => {
    expect(() => readGraph(exportOf(pageRoute('/', [page])))).toThrow(
      refused(`it names "${page}" but has no module line for it`),
    );
    expect(() => readGraph(exportOf(moduleLine(page, [], [inPackage('zod/index.js')])))).toThrow(
      refused(`it names "${inPackage('zod/index.js')}" but has no module line for it`),
    );
  });
});
