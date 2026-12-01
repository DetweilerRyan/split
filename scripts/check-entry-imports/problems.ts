// Words an error for each import or loader the rules refuse.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.
import { type Checked, isAllowed, isAllowedLazily } from './rules.ts';

/** An error for each import or loader a checked module may not have, saying what to do instead. */
export function problems(modules: readonly Checked[]): readonly string[] {
  return modules.flatMap(({ file, imports, lazyImports: lazy, unguardedLoaders: unguarded }) => [
    ...imports
      .filter((entry) => !isAllowed(entry))
      .map(
        ({ specifier }) =>
          `${file} imports '${specifier}' statically, so it loads before the Temporal polyfill. ` +
          'Load app code with import() in a loader in app/RoomApp.tsx, which installs the polyfill ' +
          'first. Route files, RoomApp and instrumentation-client.ts import only Next.js, React, ' +
          'stylesheets, each other and the modules scripts/check-entry-imports/rules.ts allows.',
      ),
    ...lazy
      .filter((entry) => !isAllowedLazily(file, entry))
      .map(
        ({ specifier }) =>
          `${file} imports '${specifier}' with import(), which may load it before the Temporal ` +
          'polyfill. Load app code through a loader in app/RoomApp.tsx, which installs the ' +
          'polyfill first. Outside those loaders, a checked module may import() only app/RoomApp ' +
          'or a polyfill loader rules.ts allows, and a polyfill loader only its own package.',
      ),
    ...unguarded.map(
      (line) =>
        `${file}:${line} has a next/dynamic loader that doesn't await loadTemporalPolyfill() ` +
        'before its import(), so its chunk may run without Temporal. Write the loader as an ' +
        'async function written in place, which awaits loadTemporalPolyfill() before it imports.',
    ),
  ]);
}
