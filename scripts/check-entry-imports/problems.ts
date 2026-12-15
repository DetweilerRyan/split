// Words an error for each module, loader or count the rules refuse.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.

import { LOADERS, TEMPORAL_POLYFILL } from './rules.ts';
import type { Refusal, Walk } from './walk.ts';

/**
 * RoomApp's `next/dynamic` loaders, as its source shows them: how many, each unguarded one's line,
 * and the line of each `import()` outside them.
 */
export type Loaders = {
  readonly count: number;
  readonly unguarded: readonly number[];
  readonly early: readonly number[];
};

/** A line of a listed module's own code that reads `Temporal` before the polyfill. */
export type TemporalUse = { readonly path: string; readonly line: number };

/** What a refused module may be instead, which every refusal's error ends with. */
const ALLOWED_INSTEAD =
  'Before the polyfill, the browser may load only Next.js, React, stylesheets, and the modules ' +
  'scripts/check-entry-imports/rules.ts lists.';

/** The error for one refusal, saying what to do instead. */
function refusalError(refusal: Refusal): string {
  if (refusal.kind === 'root')
    return (
      `Route ${refusal.route} renders ${refusal.module} as a client component, so the browser ` +
      'loads it before the Temporal polyfill. Render app code through a loader in ' +
      `${LOADERS}, which installs the polyfill first. ${ALLOWED_INSTEAD}`
    );
  if (refusal.kind === 'static')
    return (
      `${refusal.from} imports ${refusal.module} statically, so the browser loads it before the ` +
      `Temporal polyfill. Load app code with import() in a loader in ${LOADERS}, which installs ` +
      `the polyfill first. ${ALLOWED_INSTEAD}`
    );
  return (
    `${refusal.from} imports ${refusal.module} with import(), which may load it before the ` +
    `Temporal polyfill. Load app code through a loader in ${LOADERS}, which installs the polyfill ` +
    `first. A polyfill loader may import() only its own package. ${ALLOWED_INSTEAD}`
  );
}

/**
 * An error for each module the walk refused, each use of `Temporal` in a listed module's own code,
 * each `import()` in RoomApp outside its loaders, each loader that doesn't install the polyfill
 * first, and a count of loaders that doesn't match the graph's `next/dynamic` entries.
 */
export function problems(
  found: Walk,
  loaders: Loaders,
  uses: readonly TemporalUse[],
): readonly string[] {
  const count =
    found.loaderEntries === loaders.count
      ? []
      : [
          `${LOADERS} has ${loaders.count} next/dynamic loaders, but Next's module graph has ` +
            `${found.loaderEntries} next/dynamic entries imported from it. The check verifies ` +
            "each loader's source, so each must load a chunk of its own, and a route must render " +
            `${LOADERS}. If Next marks next/dynamic entries another way, update ` +
            'scripts/check-entry-imports/graph.ts.',
        ];
  return [
    ...found.refusals.map(refusalError),
    ...uses.map(
      ({ path, line }) =>
        `${path}:${line} uses Temporal, which the browser may run before the Temporal polyfill. ` +
        `Use Temporal only in code a loader in ${LOADERS} imports, or in the loader's own ` +
        'statements after it awaits loadTemporalPolyfill().',
    ),
    ...loaders.early.map(
      (line) =>
        `${LOADERS}:${line} has an import() outside its next/dynamic loaders, which may run ` +
        'before the Temporal polyfill. Import app code only in a loader, in a statement after it ' +
        'awaits loadTemporalPolyfill().',
    ),
    ...loaders.unguarded.map(
      (line) =>
        `${LOADERS}:${line} has a next/dynamic loader that doesn't await loadTemporalPolyfill() ` +
        'before its import(), so its chunk may run without Temporal. Write the loader as an ' +
        'async function written in place. In a statement of its own, it awaits ' +
        `loadTemporalPolyfill(), imported from ${TEMPORAL_POLYFILL}, with no arguments. ` +
        'Then it imports, in a later statement, outside any function it declares. Bind no ' +
        'other loadTemporalPolyfill in the module.',
    ),
    ...count,
  ];
}
