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
