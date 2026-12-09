// Builds small exports in `next analyze export`'s form, for the tests of the modules that read one.

/** The identifier of the module at `path`, from the app's root, in the browser's layer. */
export function client(path: string, modifiers = 'ecmascript'): string {
  return `[project]/${path} [app-client] (${modifiers})`;
}

/** The identifier of a package's module, at `path` from its own folder, in the browser's layer. */
export function inPackage(path: string): string {
  return client(`node_modules/${path}`);
}

/** Next's client bootstrap, which every page route loads first. */
export const BOOTSTRAP = inPackage('next/dist/client/app-next-turbopack.js');

/** A module line for `ident`, with what it imports statically and with `import()`. */
export function moduleLine(
  ident: string,
  sync: readonly string[] = [],
  lazy: readonly string[] = [],
): object {
  const path = ident.slice(0, ident.indexOf(' ['));
  return { type: 'module', ident, path, dependencies: { sync, async: lazy, traced: [] } };
}

/** A page route's line: Next's bootstrap, and a server entry that renders `references`. */
export function pageRoute(route: string, references: readonly string[] = []): object {
  return {
    type: 'route',
    route,
    coverage: { entries: 'exact', groups: 'exact' },
    entries: [
      {
        module_ident: BOOTSTRAP,
        role: 'route',
        entry_kind: 'client_bootstrap',
      },
      {
        module_ident: `[project]/server${route} [app-rsc] (ecmascript)`,
        role: 'route',
        entry_kind: 'server',
        client_references: references.map((module_ident) => ({ module_ident })),
      },
    ],
  };
}

/**
 * JSON Lines in `next analyze export`'s form: a meta line counting the route lines, then `lines`,
 * with a module line for Next's bootstrap, which every page route names.
 */
export function exportOf(...lines: readonly object[]): string {
  const routes = lines.filter((line) => 'type' in line && line.type === 'route').length;
  return [{ type: 'meta', schema_version: 1, route_count: routes }, moduleLine(BOOTSTRAP), ...lines]
    .map((line) => JSON.stringify(line))
    .join('\n');
}
