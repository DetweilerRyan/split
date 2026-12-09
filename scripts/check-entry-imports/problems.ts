// Words an error for each module, loader or count the rules refuse.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.
import { LOADERS } from './rules.ts';
import type { Refusal, Walk } from './walk.ts';

/** RoomApp's `next/dynamic` loaders, as its source shows them: how many, and each unguarded one's line. */
export type Loaders = { readonly count: number; readonly unguarded: readonly number[] };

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
 * An error for each module the walk refused, each RoomApp loader that doesn't install the polyfill
 * first, and a count of loaders that doesn't match the graph's `next/dynamic` entries.
 */
export function problems(found: Walk, loaders: Loaders): readonly string[] {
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
    ...loaders.unguarded.map(
      (line) =>
        `${LOADERS}:${line} has a next/dynamic loader that doesn't await loadTemporalPolyfill() ` +
        'before its import(), so its chunk may run without Temporal. Write the loader as an ' +
        'async function written in place, which awaits loadTemporalPolyfill() before it imports.',
    ),
    ...count,
  ];
}
