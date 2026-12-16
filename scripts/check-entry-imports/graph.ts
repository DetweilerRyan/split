// Reads the module graph Next ships to the browser from `next analyze export`'s JSON Lines, and
// refuses any output whose form it doesn't know.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.

import type { Source } from './rules.ts';

/** The version of `next analyze export`'s format this module reads. */
export const SCHEMA_VERSION = 1;

/** The kinds of edge a module line's `dependencies` may hold. */
const EDGE_KINDS: ReadonlySet<string> = new Set(['sync', 'async', 'traced']);

/** A module in the graph: what it is, and the modules it imports statically and with `import()`. */
export type GraphModule = {
  readonly source: Source;
  /** Whether Next marks it as a `next/dynamic` entry: the chunk a `next/dynamic` loader imports. */
  readonly dynamicEntry: boolean;
  /**
   * Whether Turbopack marks it `css` or `css module`: a stylesheet, the app's or a package's. A
   * stylesheet runs no script but a CSS Module's class names, and loads only stylesheets and files
   * such as fonts, so none of them can read `Temporal`.
   */
  readonly stylesheet: boolean;
  readonly sync: readonly string[];
  readonly async: readonly string[];
};

/** A module the browser loads first for a route: Next's bootstrap, or a client component it renders. */
export type Root = { readonly route: string; readonly ident: string };

/** The graph: each route's first modules, and every module by its identifier. */
export type Graph = {
  readonly roots: readonly Root[];
  readonly modules: ReadonlyMap<string, GraphModule>;
};

/**
 * An error saying the export isn't in the form this module reads, with `detail`, and what to do.
 * `options` gives the error it wraps, if any, as its `cause`.
 */
export function formatError(detail: string, options?: Readonly<ErrorOptions>): Error {
  return new Error(
    `next analyze export's output isn't in the form scripts/check-entry-imports/graph.ts reads: ` +
      `${detail}. Next may have changed the format, which this check reads at schema_version ` +
      `${SCHEMA_VERSION}. Read node_modules/next/dist/docs/01-app/02-guides/package-bundling.md, ` +
      'then update graph.ts to read the new form. Keep the check failing until it does, since a ' +
      'misread graph could pass a module that breaks the app in Safari.',
    options,
  );
}

/** A JSON object, as an export line holds. */
type Line = Readonly<Record<string, unknown>>;

/** Whether `value` is a JSON object. */
function isLine(value: unknown): value is Line {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** `line`'s field `name`, which must be a string; `where` names the line in an error. */
function text(line: Line, name: string, where: string): string {
  const value = line[name];
  if (typeof value !== 'string') throw formatError(`${where} has no string \`${name}\``);
  return value;
}

/** `line`'s field `name`, which must be a list of strings; `where` names the line in an error. */
function texts(line: Line, name: string, where: string): readonly string[] {
  const value = line[name];
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string'))
    throw formatError(`${where} has no list of strings \`${name}\``);
  return value;
}

/** `line`'s field `name`, which must be a list of objects; `where` names the line in an error. */
function lines(line: Line, name: string, where: string): readonly Line[] {
  const value = line[name];
  if (!Array.isArray(value) || !value.every(isLine))
    throw formatError(`${where} has no list of objects \`${name}\``);
  return value;
}

/** A package by a path that starts at its folder, such as `zod/index.js` or `@scope/name/x.js`. */
function packageAt(path: string): Source {
  const [first = '', second = ''] = path.split('/');
  return { kind: 'package', name: first.startsWith('@') ? `${first}/${second}` : first };
}

/** The last `node_modules/` folder in a path, which holds the package the module belongs to. */
const NODE_MODULES = /(?:^|\/)node_modules\/(?!.*\/node_modules\/)/;

/**
 * The roots besides `[project]` whose modules are packages in any app: `[externals]` holds the
 * packages and Node built-ins the server requires at run time.
 */
const KNOWN_ROOTS: ReadonlySet<string> = new Set(['externals']);

/**
 * What a module's path names. A path starts with its root: `[project]/` for the app, `[externals]/`
 * for a package or Node built-in the server requires, or one of `packageRoots`, which hold
 * packages, such as a Turbopack additional root. A path through `node_modules/`, or under another
 * known root, is a package's. Any other root throws, since the check can't tell what it holds.
 */
export function sourceOf(path: string, packageRoots: ReadonlySet<string>): Source {
  const match = /^\[([^\]/]+)\]\/(.+)$/.exec(path);
  if (match === null)
    throw formatError(`the module path "${path}" has no root, such as [project]/`);
  const [, root = '', rest = ''] = match;
  if (root !== 'project' && !KNOWN_ROOTS.has(root) && !packageRoots.has(root))
    throw rootError(root, path);
  const inPackages = NODE_MODULES.exec(rest);
  if (inPackages !== null) return packageAt(rest.slice(inPackages.index + inPackages[0].length));
  return root === 'project' ? { kind: 'app', path: rest } : packageAt(rest);
}

/** An error saying the export names a module under `root`, which the caller didn't list. */
function rootError(root: string, path: string): Error {
  return new Error(
    `next analyze export names the module "${path}" under the root "[${root}]", which scripts/check-entry-imports/graph.ts doesn't read. ` +
      `If it holds only packages, as a Turbopack additional root does, run the check with --package-root ${root}. ` +
      `Otherwise update graph.ts to read it. Keep the check failing until then, since a misread root could pass a module that breaks the app in Safari.`,
  );
}

/** Whether a module's identifier marks it a `next/dynamic` entry, in its closing parentheses. */
function isDynamicEntry(ident: string): boolean {
  return modifiersOf(ident).includes('next/dynamic entry');
}

/**
 * Whether a module's identifier marks it a stylesheet: `css` or `css module` among its closing
 * parentheses, as in `(css)`, `(css, css client reference)` or `(css module)`. A `.module.css` file
 * is two modules: its `(css module)` part exports only its class names, and imports only its
 * `(css)` part. Turbopack names what it made of the file there, so a file it reads as JavaScript
 * isn't one, whatever its path. A file a stylesheet's `url()` loads is marked `static in css`.
 */
function isStylesheet(ident: string): boolean {
  return modifiersOf(ident).some((modifier) => modifier === 'css' || modifier === 'css module');
}

/** The modifiers in a module identifier's closing parentheses, such as `ecmascript`. */
function modifiersOf(ident: string): readonly string[] {
  return (/\(([^()]*)\)$/.exec(ident)?.[1] ?? '').split(', ');
}

/** A module line's identifier and what it holds. */
function moduleOf(line: Line, packageRoots: ReadonlySet<string>): readonly [string, GraphModule] {
  const ident = text(line, 'ident', 'a module line');
  const where = `the module line for "${ident}"`;
  const dependencies = line.dependencies;
  if (!isLine(dependencies)) throw formatError(`${where} has no object \`dependencies\``);
  const unknown = Object.keys(dependencies).find((kind) => !EDGE_KINDS.has(kind));
  if (unknown !== undefined) {
    throw formatError(`${where} has a \`dependencies\` key "${unknown}" it doesn't know`);
  }
  return [
    ident,
    {
      source: sourceOf(text(line, 'path', where), packageRoots),
      dynamicEntry: isDynamicEntry(ident),
      stylesheet: isStylesheet(ident),
      sync: texts(dependencies, 'sync', `${where}'s dependencies`),
      async: texts(dependencies, 'async', `${where}'s dependencies`),
    },
  ];
}

/**
 * A route line's first modules in the browser, which Next must have read in full: their coverage
 * is `exact`, not `unknown`. An entry Next marks `server` runs on the server, so
 * its `client_references`, the client components the route renders, are roots instead. A route
 * that renders a page has a `client_bootstrap` entry, and its server entry must list them.
 */
function rootsOf(line: Line): readonly Root[] {
  const route = text(line, 'route', 'a route line');
  const where = `the route line for "${route}"`;
  const { coverage } = line;
  if (!isLine(coverage) || coverage.entries !== 'exact')
    throw formatError(`${where} has no \`coverage\` whose \`entries\` are 'exact'`);
  const entries = lines(line, 'entries', where);
  const isPage = entries.some(({ entry_kind: kind }) => kind === 'client_bootstrap');
  return entries.flatMap((entry) => {
    const ident = text(entry, 'module_ident', `an entry of ${where}`);
    if (entry.entry_kind !== 'server') return [{ route, ident }];
    if (!isPage && entry.client_references === undefined) return [];
    return lines(entry, 'client_references', `the server entry of ${where}`).map((reference) => ({
      route,
      ident: text(reference, 'module_ident', `a client reference of ${where}`),
    }));
  });
}

/** Each line of `jsonl` as a JSON object with a string `type`. */
function parseLines(jsonl: string): readonly Line[] {
  return jsonl
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line, index) => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(line);
      } catch (error) {
        throw formatError(`line ${index + 1} isn't JSON`, { cause: error });
      }
      if (!isLine(parsed) || typeof parsed.type !== 'string')
        throw formatError(`line ${index + 1} isn't an object with a string \`type\``);
      return parsed;
    });
}

/**
 * The graph `next analyze export` wrote as `jsonl`. Throws an error saying what changed when the
 * output isn't in the form this module reads: another `schema_version`, a field missing, fewer
 * routes than its meta line counts, or an import of a module it doesn't list. A module under a root
 * other than `[project]`, `[externals]` and `packageRoots` throws too.
 */
export function readGraph(jsonl: string, packageRoots: ReadonlySet<string> = new Set()): Graph {
  const [meta, ...rest] = parseLines(jsonl);
  if (meta?.type !== 'meta') throw formatError('its first line is no `meta` line');
  if (meta.schema_version !== SCHEMA_VERSION)
    throw formatError(`its meta line says schema_version ${JSON.stringify(meta.schema_version)}`);
  const routes = rest.filter((line) => line.type === 'route');
  if (meta.route_count !== routes.length)
    throw formatError(
      `its meta line counts ${JSON.stringify(meta.route_count)} routes, but it has ${routes.length} route lines`,
    );
  const modules = new Map(
    rest.filter((line) => line.type === 'module').map((line) => moduleOf(line, packageRoots)),
  );
  const roots = routes.flatMap(rootsOf);
  const missing = [
    ...roots.map(({ ident }) => ident),
    ...[...modules.values()].flatMap(({ sync, async }) => [...sync, ...async]),
  ].find((ident) => !modules.has(ident));
  if (missing !== undefined)
    throw formatError(`it names "${missing}" but has no module line for it`);
  return { roots, modules };
}
