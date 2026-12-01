// The entry imports check's rules: which modules it checks, and what each may import. README.md
// beside this file says what the check does.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.

/**
 * Modules outside app/'s route files that those files may import statically. Each is checked as
 * they are. Add one only when it can't reach `Temporal`, and say why here.
 */
export const ALLOWED: readonly string[] = [
  // The polyfill loaders: each imports its polyfill with `import()`, and nothing else.
  'src/polyfills/temporal.ts',
  'src/polyfills/dialogClosedBy.ts',
];

/** The module whose `next/dynamic` loaders install the polyfill before they import app code. */
export const LOADERS = 'app/RoomApp.tsx';

/** The checked modules outside app/'s route files: the loaders' module and the client's first script. */
export const ROOT_FILES: readonly string[] = [
  LOADERS,
  'instrumentation-client.ts',
  'src/instrumentation-client.ts',
];

/** The folder of polyfill loaders, which a route file may import with `import()`. */
const POLYFILLS = 'src/polyfills/';

/** Next.js's route files, which render outside RoomApp's loaders. */
const ROUTE_FILE =
  /^app\/(?:.*\/)?(?:page|layout|template|loading|error|global-error|not-found|forbidden|unauthorized|default)\.[jt]sx?$/;

/** The packages the checked modules may import, with any subpath. */
const PACKAGE = /^(?:next|react|react-dom)(?:\/.*)?$/;

/** A checked module's import: what it names, and the file it resolves to, if any. */
export type Import = { readonly specifier: string; readonly resolved: string | null };

/**
 * A checked module, by path from the root: its static imports, the `import()`s it makes when it's
 * a route file, and the line of each `next/dynamic` loader that doesn't install the polyfill first.
 */
export type Checked = {
  readonly file: string;
  readonly imports: readonly Import[];
  readonly lazyImports: readonly Import[];
  readonly unguardedLoaders: readonly number[];
};

/** Whether `path`, from the root with `/` separators, is a route file. */
export function isRouteFile(path: string): boolean {
  return ROUTE_FILE.test(path);
}

/** Whether the check covers a file, given by its path from the root with `/` separators. */
export function isChecked(path: string): boolean {
  return isRouteFile(path) || ROOT_FILES.includes(path) || ALLOWED.includes(path);
}

/** Whether a checked module may import `{ specifier, resolved }` statically. */
export function isAllowed({ specifier, resolved }: Import): boolean {
  if (PACKAGE.test(specifier) || specifier.endsWith('.css')) return true;
  return resolved !== null && isChecked(resolved);
}

/** Whether a route file may import `{ resolved }` with `import()`: RoomApp, or a polyfill loader. */
export function isAllowedLazily({ resolved }: Import): boolean {
  return resolved === LOADERS || (resolved?.startsWith(POLYFILLS) ?? false);
}
