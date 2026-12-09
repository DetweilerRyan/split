// Reads RoomApp's `next/dynamic` loaders from its source, and whether each installs the polyfill
// first, which Next's module graph can't show.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.
import { type ParseResult, Visitor, parseSync } from 'oxc-parser';

/** `source` parsed, or an error naming `file` when it doesn't parse. */
function parse(file: string, source: string): ParseResult {
  const result = parseSync(file, source);
  const [error] = result.errors;
  if (error !== undefined) throw new Error(`${file} doesn't parse: ${error.message}`);
  return result;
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
 * `import()` it makes, and it makes one. A loader that imports nothing would count with no chunk in
 * Next's graph, so it could hide another loader from the count. `next/dynamic` counts under any name, imported as the default or as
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
      const imports = importStarts.filter((start) => start >= call.start && start < call.end);
      const guarded =
        install !== undefined &&
        imports.length > 0 &&
        importStarts.every(
          (start) => start < call.start || start >= call.end || start >= install.end,
        );
      found.push({ start: call.start, end: call.end, guarded });
    },
  }).visit(program);
  return found;
}

/**
 * The `next/dynamic` loaders in `source`: how many there are, and the line of each that doesn't
 * install the polyfill first.
 */
export function readLoaders(
  file: string,
  source: string,
): { readonly count: number; readonly unguarded: readonly number[] } {
  const found = loaders(file, source);
  return {
    count: found.length,
    unguarded: found.filter(({ guarded }) => !guarded).map(({ start }) => lineAt(source, start)),
  };
}
