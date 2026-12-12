// The entry imports check's rules: which modules the browser may load before the Temporal
// polyfill, and which import() edges stop the walk. README.md beside this file says what the check
// does.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.

/** The polyfill loader whose `loadTemporalPolyfill` each of RoomApp's loaders awaits. */
export const TEMPORAL_POLYFILL = 'src/polyfills/temporal.ts';

/**
 * App modules outside app/'s route files that the browser may load before the polyfill. Each is
 * held to the same rules. Add one only when it can't reach `Temporal`, and say why here.
 */
export const ALLOWED: readonly string[] = [
  // The polyfill loaders: each imports its polyfill with `import()`, and nothing else.
  TEMPORAL_POLYFILL,
  'src/polyfills/dialogClosedBy.ts',
];

/** The module whose `next/dynamic` loaders install the polyfill before they import app code. */
export const LOADERS = 'app/RoomApp.root.tsx';

/** The listed modules outside app/'s route files: the loaders' module and the client's first script. */
const ROOT_FILES: readonly string[] = [
  LOADERS,
  'instrumentation-client.ts',
  'instrumentation-client.js',
  'src/instrumentation-client.ts',
  'src/instrumentation-client.js',
];

/** The package each module in ALLOWED installs, which only that module may import with `import()`. */
const POLYFILL_PACKAGES: Readonly<Record<string, string>> = {
  [TEMPORAL_POLYFILL]: 'temporal-polyfill',
  'src/polyfills/dialogClosedBy.ts': 'dialog-closedby-polyfill',
};

/**
 * Next.js's route files, which render outside RoomApp's loaders. A file in a private folder, one
 * whose name starts with `_`, is no route file, since Next leaves the folder out of routing.
 */
const ROUTE_FILE =
  /^app\/(?!(?:[^/]+\/)*_)(?:.*\/)?(?:page|layout|template|loading|error|global-error|global-not-found|not-found|forbidden|unauthorized|default)\.[jt]sx?$/;

/**
 * The packages the browser may load before the polyfill: Next.js and React, which Next.js
 * bundles in its own folder, and @swc/helpers, whose helpers Next.js's own client code imports.
 */
const PACKAGES: readonly string[] = ['next', 'react', 'react-dom', '@swc/helpers'];

/**
 * A module in Next's graph, by what the rules need: its path from the app's root, with `/`
 * separators, or the package it belongs to.
 */
export type Source =
  | { readonly kind: 'app'; readonly path: string }
  | { readonly kind: 'package'; readonly name: string };

/** Whether `path`, from the root with `/` separators, is a route file. */
export function isRouteFile(path: string): boolean {
  return ROUTE_FILE.test(path);
}

/** Whether the rules list the app module at `path`: a route file, a root file, or one in ALLOWED. */
export function isListed(path: string): boolean {
  return isRouteFile(path) || ROOT_FILES.includes(path) || ALLOWED.includes(path);
}

/** Whether the browser may load `source` before the polyfill. */
export function isAllowed(source: Source): boolean {
  if (source.kind === 'package') return PACKAGES.includes(source.name);
  return source.path.endsWith('.css') || isListed(source.path);
}

/**
 * What the check does with an `import()` from `from` to `to`:
 * - `loader`: one of RoomApp's `next/dynamic` loaders, whose chunk runs after the polyfill;
 * - `polyfill`: a polyfill loader importing its own package, which is the polyfill;
 * - `refused`: a polyfill loader importing anything else;
 * - `walked`: any other, which loads as early as a static import may, so the same rules apply.
 *
 * `dynamicEntry` says whether Next marks `to` as a `next/dynamic` entry.
 */
export function lazyRule(
  from: Source,
  to: Source,
  dynamicEntry: boolean,
): 'loader' | 'polyfill' | 'refused' | 'walked' {
  if (from.kind === 'package') return 'walked';
  if (from.path === LOADERS && dynamicEntry) return 'loader';
  const polyfill = POLYFILL_PACKAGES[from.path];
  if (polyfill === undefined) return 'walked';
  return to.kind === 'package' && to.name === polyfill ? 'polyfill' : 'refused';
}
