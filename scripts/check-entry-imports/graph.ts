// Reads the module graph Next ships to the browser from `next analyze export`'s JSON Lines, and
// refuses any output whose form it doesn't know.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.
import type { Source } from './rules.ts';

/** The version of `next analyze export`'s format this module reads. */
export const SCHEMA_VERSION = 1;

/** A module in the graph: what it is, and the modules it imports statically and with `import()`. */
export type GraphModule = {
  readonly source: Source;
  /** Whether Next marks it as a `next/dynamic` entry: the chunk a `next/dynamic` loader imports. */
  readonly dynamicEntry: boolean;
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

/** An error saying the export isn't in the form this module reads, with `detail`, and what to do. */
export function formatError(detail: string): Error {
  return new Error(
    `next analyze export's output isn't in the form scripts/check-entry-imports/graph.ts reads: ` +
      `${detail}. Next may have changed the format, which this check reads at schema_version ` +
      `${SCHEMA_VERSION}. Read node_modules/next/dist/docs/01-app/02-guides/package-bundling.md, ` +
      'then update graph.ts to read the new form. Keep the check failing until it does, since a ' +
      'misread graph could pass a module that breaks the app in Safari.',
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
 * What a module's path names. A path starts with its root: `[project]/` for the app, or another,
 * such as a linked package's. A path through `node_modules/`, or under another root, is a package's.
 */
export function sourceOf(path: string): Source {
  const match = /^\[([^\]/]+)\]\/(.+)$/.exec(path);
  if (match === null)
    throw formatError(`the module path '${path}' has no root, such as [project]/`);
  const [, root = '', rest = ''] = match;
  const inPackages = NODE_MODULES.exec(rest);
  if (inPackages !== null) return packageAt(rest.slice(inPackages.index + inPackages[0].length));
  return root === 'project' ? { kind: 'app', path: rest } : packageAt(rest);
}

/** Whether a module's identifier marks it a `next/dynamic` entry, in its closing parentheses. */
function isDynamicEntry(ident: string): boolean {
  const modifiers = /\(([^()]*)\)$/.exec(ident)?.[1] ?? '';
  return modifiers.split(', ').includes('next/dynamic entry');
}

/** A module line's identifier and what it holds. */
function moduleOf(line: Line): readonly [string, GraphModule] {
  const ident = text(line, 'ident', 'a module line');
  const where = `the module line for '${ident}'`;
  const dependencies = line.dependencies;
  if (!isLine(dependencies)) throw formatError(`${where} has no object \`dependencies\``);
  return [
    ident,
    {
      source: sourceOf(text(line, 'path', where)),
      dynamicEntry: isDynamicEntry(ident),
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
  const where = `the route line for '${route}'`;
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
      } catch {
        throw formatError(`line ${index + 1} isn't JSON`);
      }
      if (!isLine(parsed) || typeof parsed.type !== 'string')
        throw formatError(`line ${index + 1} isn't an object with a string \`type\``);
      return parsed;
    });
}

/**
 * The graph `next analyze export` wrote as `jsonl`. Throws an error saying what changed when the
 * output isn't in the form this module reads: another `schema_version`, a field missing, fewer
 * routes than its meta line counts, or an import of a module it doesn't list.
 */
export function readGraph(jsonl: string): Graph {
  const [meta, ...rest] = parseLines(jsonl);
  if (meta?.type !== 'meta') throw formatError('its first line is no `meta` line');
  if (meta.schema_version !== SCHEMA_VERSION)
    throw formatError(`its meta line says schema_version ${JSON.stringify(meta.schema_version)}`);
  const routes = rest.filter((line) => line.type === 'route');
  if (meta.route_count !== routes.length)
    throw formatError(
      `its meta line counts ${JSON.stringify(meta.route_count)} routes, but it has ${routes.length} route lines`,
    );
  const modules = new Map(rest.filter((line) => line.type === 'module').map(moduleOf));
  const roots = routes.flatMap(rootsOf);
  const missing = [
    ...roots.map(({ ident }) => ident),
    ...[...modules.values()].flatMap(({ sync, async }) => [...sync, ...async]),
  ].find((ident) => !modules.has(ident));
  if (missing !== undefined)
    throw formatError(`it names '${missing}' but has no module line for it`);
  return { roots, modules };
}
