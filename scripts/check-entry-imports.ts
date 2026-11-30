#!/usr/bin/env node
// Fails when a module the browser loads before the Temporal polyfill statically imports anything
// but Next.js, React, a stylesheet, or another such module. Those modules are each route file in
// app/ (a page, a layout, its loading and error UI), app/RoomApp.tsx and instrumentation-client.ts,
// plus the few modules ALLOWED lists. App code that may use `Temporal` loads only through
// RoomApp's `next/dynamic` loaders, after the polyfill, as #183's "Delivering the polyfill" says.
// A dynamic `import()` and a type-only import are allowed anywhere, since neither runs code early.
// `npm run lint` runs it from the repository root.
//
// It checks an allow-list rather than searching for Temporal: a module outside the list fails
// whether it uses Temporal directly, through zod-temporal or through a package, so the check
// fails closed. Each allowed module is held to the same rule, so nothing reaches past the list.
//
// Usage: node scripts/check-entry-imports.ts
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, posix } from 'node:path';
import { parseSync } from 'oxc-parser';

/**
 * Modules outside app/'s route files that those files may import statically. Each is checked as
 * they are. Add one only when it can't reach `Temporal`, and say why here.
 */
export const ALLOWED: readonly string[] = [
  // The polyfill loaders: each imports its polyfill with `import()`, and nothing else.
  'src/polyfills/temporal.ts',
  'src/polyfills/dialogClosedBy.ts',
];

/** The checked modules outside app/'s route files: the loaders' module and the client's first script. */
const ROOT_FILES: readonly string[] = [
  'app/RoomApp.tsx',
  'instrumentation-client.ts',
  'src/instrumentation-client.ts',
];

/** Next.js's route files, which render outside RoomApp's loaders. */
const ROUTE_FILE =
  /^app\/(?:.*\/)?(?:page|layout|template|loading|error|global-error|not-found|forbidden|unauthorized|default)\.[jt]sx?$/;

/** The packages the checked modules may import, with any subpath. */
const PACKAGE = /^(?:next|react|react-dom)(?:\/.*)?$/;

/** The extensions an import without one may resolve to, in the order the bundler tries them. */
const EXTENSIONS: readonly string[] = ['', '.ts', '.tsx', '.js', '.jsx', '/index.ts', '/index.tsx'];

/** A checked module's static import: what it names, and the file it resolves to, if any. */
export type Import = { readonly specifier: string; readonly resolved: string | null };

/** A checked module, by path from the root, and its static imports. */
export type Checked = { readonly file: string; readonly imports: readonly Import[] };

/** Whether the check covers a file, given by its path from the root with `/` separators. */
export function isChecked(path: string): boolean {
  return ROUTE_FILE.test(path) || ROOT_FILES.includes(path) || ALLOWED.includes(path);
}

/**
 * The specifiers `source` imports or re-exports statically and keeps at run time: not an
 * `import()`, and not an import or re-export whose every name is a type, which TypeScript erases.
 */
export function staticImports(file: string, source: string): readonly string[] {
  const { module, errors } = parseSync(file, source);
  const [error] = errors;
  if (error !== undefined) throw new Error(`${file} doesn't parse: ${error.message}`);
  const imports = module.staticImports
    .filter(({ entries }) => entries.length === 0 || entries.some(({ isType }) => !isType))
    .map(({ moduleRequest }) => moduleRequest.value);
  const reExports = module.staticExports.flatMap(({ entries }) =>
    entries.flatMap(({ moduleRequest, isType }) =>
      moduleRequest !== null && !isType ? [moduleRequest.value] : [],
    ),
  );
  return [...new Set([...imports, ...reExports])];
}

/**
 * The file `specifier`, imported from `from`, resolves to, by path from the root: a relative
 * path, or `@/` for `src/`. `null` for a package, or a path no file in `exists` matches.
 */
export function resolveImport(
  from: string,
  specifier: string,
  exists: (path: string) => boolean,
): string | null {
  let base: string;
  if (specifier.startsWith('@/')) base = posix.join('src', specifier.slice(2));
  else if (specifier.startsWith('.')) base = posix.join(posix.dirname(from), specifier);
  else return null;
  return EXTENSIONS.map((extension) => `${base}${extension}`).find(exists) ?? null;
}

/** Whether a checked module may import `{ specifier, resolved }` statically. */
export function isAllowed({ specifier, resolved }: Import): boolean {
  if (PACKAGE.test(specifier) || specifier.endsWith('.css')) return true;
  return resolved !== null && isChecked(resolved);
}

/** An error for each import a checked module may not make, saying what to do instead. */
export function problems(modules: readonly Checked[]): readonly string[] {
  return modules.flatMap(({ file, imports }) =>
    imports
      .filter((entry) => !isAllowed(entry))
      .map(
        ({ specifier }) =>
          `${file} imports '${specifier}' statically, so it loads before the Temporal polyfill. ` +
          'Load app code with import() in a loader in app/RoomApp.tsx, which installs the polyfill ' +
          'first. Route files, RoomApp and instrumentation-client.ts import only Next.js, React, ' +
          'stylesheets and the modules scripts/check-entry-imports.ts allows.',
      ),
  );
}

/** Every file under `folder` in `root`, by path from `root` with `/` separators. */
function filesUnder(root: string, folder: string): readonly string[] {
  const dir = join(root, folder);
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .map((path) => `${folder}/${path.split('\\').join('/')}`)
    .filter((path) => statSync(join(root, path)).isFile());
}

/** Whether `path`, from `root`, is a file. */
function isFile(root: string, path: string): boolean {
  return existsSync(join(root, path)) && statSync(join(root, path)).isFile();
}

/** The modules the check covers under `root`, with their static imports. */
function checkedModules(root: string): readonly Checked[] {
  const files = [...filesUnder(root, 'app'), ...ROOT_FILES, ...ALLOWED]
    .filter((path) => isChecked(path) && isFile(root, path))
    .toSorted();
  return [...new Set(files)].map((file) => ({
    file,
    imports: staticImports(file, readFileSync(join(root, file), 'utf8')).map((specifier) => ({
      specifier,
      resolved: resolveImport(file, specifier, (path) => isFile(root, path)),
    })),
  }));
}

function run(): number {
  let modules: readonly Checked[];
  try {
    modules = checkedModules(process.cwd());
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  }
  const errors = problems(modules);
  for (const error of errors) console.error(error);
  if (errors.length > 0) return 1;
  console.log(
    `None of the ${modules.length} modules loaded before the Temporal polyfill imports app code.`,
  );
  return 0;
}

if (import.meta.main) process.exitCode = run();
