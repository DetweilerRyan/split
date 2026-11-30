#!/usr/bin/env node
// Fails when a module the browser loads before the Temporal polyfill reaches app code early. Those
// modules are each route file in app/ (a page, a layout, its loading and error UI),
// app/RoomApp.tsx and instrumentation-client.ts, plus the few modules ALLOWED lists. App code that
// may use `Temporal` loads only through RoomApp's `next/dynamic` loaders, after the polyfill, as
// #183's "Delivering the polyfill" says. It checks three things:
//
// - Each checked module imports statically only Next.js, React, a stylesheet or another checked
//   module. A type-only import is allowed anywhere, since it runs nothing.
// - A route file imports with `import()` only app/RoomApp or a module in src/polyfills/, so it
//   can't load app code through a `next/dynamic` loader of its own.
// - Each `next/dynamic` loader in app/RoomApp.tsx is a function written in place, which awaits
//   `loadTemporalPolyfill()` in a statement of its own before any `import()` it makes.
//
// It checks an allow-list rather than searching for Temporal: a module outside the list fails
// whether it uses Temporal directly, through zod-temporal or through a package, so the check
// fails closed. Each allowed module is held to the same rules, so nothing reaches past the list.
// `npm run lint` runs it from the repository root.
//
// Usage: node scripts/check-entry-imports.ts
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, posix } from 'node:path';
import { type ParseResult, Visitor, parseSync } from 'oxc-parser';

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
const LOADERS = 'app/RoomApp.tsx';

/** The checked modules outside app/'s route files: the loaders' module and the client's first script. */
const ROOT_FILES: readonly string[] = [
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

/** The extensions an import without one may resolve to, in the order the bundler tries them. */
const EXTENSIONS: readonly string[] = ['', '.ts', '.tsx', '.js', '.jsx', '/index.ts', '/index.tsx'];

/** A string written out in full: in quotes, or in backticks with nothing interpolated. */
const LITERAL = /^(['"`])([^'"`$\\]*)\1$/;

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

/** `source` parsed, or an error naming `file` when it doesn't parse. */
function parse(file: string, source: string): ParseResult {
  const result = parseSync(file, source);
  const [error] = result.errors;
  if (error !== undefined) throw new Error(`${file} doesn't parse: ${error.message}`);
  return result;
}

/**
 * The specifiers `source` imports or re-exports statically and keeps at run time: not an
 * `import()`, and not an import or re-export whose every name is a type, which TypeScript erases.
 */
export function staticImports(file: string, source: string): readonly string[] {
  const { module } = parse(file, source);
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
 * What each `import()` in `source` imports: its specifier when that's a string written out, and
 * otherwise the expression's own text, which names no file.
 */
export function lazyImports(file: string, source: string): readonly string[] {
  return parse(file, source).module.dynamicImports.map(({ moduleRequest }) => {
    const text = source.slice(moduleRequest.start, moduleRequest.end);
    return LITERAL.exec(text)?.[2] ?? text;
  });
}

/** The line, from 1, that `offset` in `source` is on. */
function lineAt(source: string, offset: number): number {
  return source.slice(0, offset).split('\n').length;
}

/**
 * The line of each `next/dynamic` loader in `source` that doesn't await `loadTemporalPolyfill()`
 * before it imports. A loader passes only when it's a function written in place, whose body awaits
 * the call in a statement of its own before every `import()` it makes.
 */
export function unguardedLoaders(file: string, source: string): readonly number[] {
  const { program, module } = parse(file, source);
  const dynamicNames = new Set(
    program.body.flatMap((statement) =>
      statement.type === 'ImportDeclaration' && statement.source.value === 'next/dynamic'
        ? statement.specifiers.flatMap((specifier) =>
            specifier.type === 'ImportDefaultSpecifier' ? [specifier.local.name] : [],
          )
        : [],
    ),
  );
  const importStarts = module.dynamicImports.map(({ start }) => start);
  // oxlint-disable-next-line readonly/types -- the list the visitor below adds each loader to.
  const lines: number[] = [];
  new Visitor({
    CallExpression(call) {
      if (call.callee.type !== 'Identifier' || !dynamicNames.has(call.callee.name)) return;
      const [loader] = call.arguments;
      const isFunction =
        loader?.type === 'ArrowFunctionExpression' || loader?.type === 'FunctionExpression';
      const statements =
        isFunction && loader.body?.type === 'BlockStatement' ? loader.body.body : [];
      const install = statements.find(
        (statement) =>
          statement.type === 'ExpressionStatement' &&
          statement.expression.type === 'AwaitExpression' &&
          statement.expression.argument.type === 'CallExpression' &&
          statement.expression.argument.callee.type === 'Identifier' &&
          statement.expression.argument.callee.name === 'loadTemporalPolyfill',
      );
      const guarded =
        install !== undefined &&
        importStarts.every(
          (start) => start < call.start || start >= call.end || start >= install.end,
        );
      if (!guarded) lines.push(lineAt(source, call.start));
    },
  }).visit(program);
  return lines;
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

/** Whether a route file may import `{ resolved }` with `import()`: RoomApp, or a polyfill loader. */
export function isAllowedLazily({ resolved }: Import): boolean {
  return resolved === LOADERS || (resolved?.startsWith(POLYFILLS) ?? false);
}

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
          'stylesheets and the modules scripts/check-entry-imports.ts allows.',
      ),
    ...lazy
      .filter((entry) => !isAllowedLazily(entry))
      .map(
        ({ specifier }) =>
          `${file} imports '${specifier}' with import(), which may load it before the Temporal ` +
          'polyfill. Load app code through a loader in app/RoomApp.tsx, which installs the ' +
          'polyfill first. A route file may import() only app/RoomApp or a module in src/polyfills/.',
      ),
    ...unguarded.map(
      (line) =>
        `${file}:${line} has a next/dynamic loader that doesn't await loadTemporalPolyfill() ` +
        'before its import(), so its chunk may run without Temporal. Write the loader as an ' +
        'async function written in place, which awaits loadTemporalPolyfill() before it imports.',
    ),
  ]);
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

/** The modules the check covers under `root`, with what the check reads from each. */
function checkedModules(root: string): readonly Checked[] {
  const files = [...filesUnder(root, 'app'), ...ROOT_FILES, ...ALLOWED]
    .filter((path) => isChecked(path) && isFile(root, path))
    .toSorted();
  return [...new Set(files)].map((file) => {
    const source = readFileSync(join(root, file), 'utf8');
    function resolve(specifier: string): Import {
      return { specifier, resolved: resolveImport(file, specifier, (path) => isFile(root, path)) };
    }
    return {
      file,
      imports: staticImports(file, source).map(resolve),
      lazyImports: isRouteFile(file) ? lazyImports(file, source).map(resolve) : [],
      unguardedLoaders: file === LOADERS ? unguardedLoaders(file, source) : [],
    };
  });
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
