// Reads what a module imports, and whether RoomApp's loaders install the polyfill first, from its
// source.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.
import { type ParseResult, Visitor, parseSync } from 'oxc-parser';

/** A string written out in full: in quotes, or in backticks with nothing interpolated. */
const LITERAL = /^(['"`])([^'"`$\\]*)\1$/;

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
  return parse(file, source).module.dynamicImports.map(({ moduleRequest }) =>
    specifierText(source, moduleRequest),
  );
}

/** An `import()`'s specifier when it's a string written out, and otherwise its expression's text. */
function specifierText(
  source: string,
  { start, end }: { readonly start: number; readonly end: number },
): string {
  const text = source.slice(start, end);
  return LITERAL.exec(text)?.[2] ?? text;
}

/** The line, from 1, that `offset` in `source` is on. */
function lineAt(source: string, offset: number): number {
  return source.slice(0, offset).split('\n').length;
}

/** A `next/dynamic` call: where it starts and ends, and whether it installs the polyfill first. */
type Loader = { readonly start: number; readonly end: number; readonly guarded: boolean };

/**
 * Each `next/dynamic` call in `source`. A loader is guarded only when it's a function written in
 * place, whose body awaits `loadTemporalPolyfill()` in a statement of its own before every
 * `import()` it makes. `next/dynamic` counts under any name, imported as the default or as
 * `{ default as … }`.
 */
function loaders(file: string, source: string): readonly Loader[] {
  const { program, module } = parse(file, source);
  const dynamicNames = new Set(
    program.body.flatMap((statement) =>
      statement.type === 'ImportDeclaration' && statement.source.value === 'next/dynamic'
        ? statement.specifiers.flatMap((specifier) => {
            if (specifier.type === 'ImportDefaultSpecifier') return [specifier.local.name];
            if (specifier.type !== 'ImportSpecifier') return [];
            const { imported } = specifier;
            const name = imported.type === 'Identifier' ? imported.name : imported.value;
            return name === 'default' ? [specifier.local.name] : [];
          })
        : [],
    ),
  );
  const importStarts = module.dynamicImports.map(({ start }) => start);
  // oxlint-disable-next-line readonly/types -- the list the visitor below adds each loader to.
  const found: Loader[] = [];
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
      found.push({ start: call.start, end: call.end, guarded });
    },
  }).visit(program);
  return found;
}

/** The line of each `next/dynamic` loader in `source` that doesn't install the polyfill first. */
export function unguardedLoaders(file: string, source: string): readonly number[] {
  return loaders(file, source)
    .filter(({ guarded }) => !guarded)
    .map(({ start }) => lineAt(source, start));
}

/**
 * What each `import()` in `source` outside a `next/dynamic` call imports, as `lazyImports` gives
 * it. An `import()` inside a loader is the loader's own, which `unguardedLoaders` checks.
 */
export function lazyImportsOutsideLoaders(file: string, source: string): readonly string[] {
  const calls = loaders(file, source);
  return parse(file, source)
    .module.dynamicImports.filter(
      ({ start }) => !calls.some((call) => start >= call.start && start < call.end),
    )
    .map(({ moduleRequest }) => specifierText(source, moduleRequest));
}
