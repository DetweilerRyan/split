// Reads RoomApp's `next/dynamic` loaders from its source, and whether each installs the polyfill
// first, which Next's module graph can't show.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.

import { posix } from 'node:path';

import { type Program, Visitor } from 'oxc-parser';

import { type AstNode, type Span, children, isNode, lineAt, parse, within } from './ast.ts';
import { TEMPORAL_POLYFILL } from './rules.ts';
import { linesOf, temporalUses } from './uses.ts';

/** The function TEMPORAL_POLYFILL exports, which each loader awaits before it imports. */
const INSTALL = 'loadTemporalPolyfill';

/**
 * The module `specifier` names from `file`, from the app's root with `/` separators and the
 * extension left as written, or `undefined` for a package. `@/` is the alias tsconfig.json's
 * `paths` gives `src/`. If the alias moves, the check still fails: the graph refuses the module the
 * import then names, which the list doesn't hold.
 */
function resolve(file: string, specifier: string): string | undefined {
  if (specifier.startsWith('@/')) return `src/${specifier.slice('@/'.length)}`;
  if (specifier.startsWith('.')) return posix.join(posix.dirname(file), specifier);
  return undefined;
}

/** Whether `specifier`, imported from `file`, names TEMPORAL_POLYFILL, with or without its extension. */
function namesPolyfill(file: string, specifier: string): boolean {
  const path = resolve(file, specifier);
  return path === TEMPORAL_POLYFILL || path === TEMPORAL_POLYFILL.replace(/\.ts$/, '');
}

/** The local names `program`, the module `file`, imports INSTALL by from TEMPORAL_POLYFILL, as a value. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxc-parser declares its tree mutable.
function installNames(file: string, program: Program): ReadonlySet<string> {
  return new Set(
    program.body.flatMap((statement) => {
      if (statement.type !== 'ImportDeclaration' || statement.importKind === 'type') return [];
      if (!namesPolyfill(file, statement.source.value)) return [];
      return statement.specifiers.flatMap((specifier) => {
        if (specifier.type !== 'ImportSpecifier' || specifier.importKind === 'type') return [];
        const { imported } = specifier;
        const name = imported.type === 'Identifier' ? imported.name : imported.value;
        return name === INSTALL ? [specifier.local.name] : [];
      });
    }),
  );
}

/** The fields of a pattern whose nodes bind names: not a property's key, nor a default value. */
const PATTERN_FIELDS: ReadonlySet<string> = new Set([
  'left',
  'argument',
  'elements',
  'properties',
  'value',
  'parameter',
]);

/** The names `pattern` binds, such as `a` and `b` in `{ a, b: [b] = [] }`. */
function patternNames(pattern: AstNode): readonly string[] {
  if (pattern.type === 'Identifier') return typeof pattern.name === 'string' ? [pattern.name] : [];
  return children(pattern).flatMap(([field, child]) =>
    PATTERN_FIELDS.has(field) ? patternNames(child) : [],
  );
}

/**
 * Each name bound under `node`, once per binding: by a declaration's name, a parameter, a caught
 * error, or an import. Any scope counts, so a name bound twice anywhere fails closed.
 */
function bindings(node: AstNode): readonly string[] {
  return children(node).flatMap(([field, child]) => {
    const binds =
      field === 'id' ||
      field === 'params' ||
      field === 'param' ||
      (field === 'local' && node.type.startsWith('Import'));
    return [...(binds ? patternNames(child) : []), ...bindings(child)];
  });
}

/**
 * A `next/dynamic` call: where it starts and ends, whether it installs the polyfill first, and the
 * spans of its loader that run after the polyfill.
 */
type Loader = Span & { readonly guarded: boolean; readonly after: readonly Span[] };

/** The name `statement` calls and awaits, as `await name();`, with nothing passed. */
function awaitedCall(statement: AstNode): string | undefined {
  const { expression } = statement;
  if (statement.type !== 'ExpressionStatement' || !isNode(expression)) return undefined;
  const { argument: call } = expression;
  if (expression.type !== 'AwaitExpression' || !isNode(call)) return undefined;
  const { callee } = call;
  if (call.type !== 'CallExpression' || !Array.isArray(call.arguments)) return undefined;
  if (call.arguments.length > 0 || !isNode(callee) || callee.type !== 'Identifier')
    return undefined;
  return typeof callee.name === 'string' ? callee.name : undefined;
}

/**
 * The statements of `body` after the first that `isInstall` accepts, which run after the polyfill.
 * A function declared among them is hoisted, so it could run before, and isn't one of them.
 */
function afterInstall(
  body: readonly AstNode[],
  isInstall: (statement: AstNode) => boolean,
): readonly Span[] {
  const index = body.findIndex(isInstall);
  if (index < 0) return [];
  return body
    .slice(index + 1)
    .filter((statement) => statement.type !== 'FunctionDeclaration')
    .map(({ start, end }) => ({ start, end }));
}

/** What RoomApp's source shows: its loaders, and each line of its own code that runs too early. */
export type LoaderSource = {
  readonly count: number;
  /** The line of each loader that doesn't install the polyfill before its `import()`. */
  readonly unguarded: readonly number[];
  /** Each line outside the loaders' code after their await that reads `Temporal`. */
  readonly temporal: readonly number[];
  /** Each line with an `import()` outside every loader. */
  readonly early: readonly number[];
};

/**
 * Each `next/dynamic` call in `program`. A loader is guarded only when it's a function written in
 * place, whose body awaits INSTALL() in a statement of its own, and makes each `import()` in a
 * later statement. The awaited name must be TEMPORAL_POLYFILL's import and bound nowhere else in
 * the module, and the call passes nothing. A loader must make an `import()`: one that imports
 * nothing would count with no chunk in Next's graph, so it could hide another loader from the
 * count. `next/dynamic` counts under any name, imported as the default or as `{ default as … }`.
 */
function loaders(
  file: string,
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxc-parser declares its tree mutable.
  program: Program & AstNode,
  importStarts: readonly number[],
): readonly Loader[] {
  const installs = installNames(file, program);
  const bound = bindings(program);
  function isInstall(statement: AstNode): boolean {
    const name = awaitedCall(statement);
    return (
      name !== undefined &&
      installs.has(name) &&
      bound.filter((binding) => binding === name).length === 1
    );
  }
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
  // oxlint-disable-next-line readonly/types -- the list the visitor below adds each loader to.
  const found: Loader[] = [];
  new Visitor({
    CallExpression(call) {
      if (call.callee.type !== 'Identifier' || !dynamicNames.has(call.callee.name)) return;
      const [loader] = call.arguments;
      const isFunction =
        loader?.type === 'ArrowFunctionExpression' || loader?.type === 'FunctionExpression';
      const body: readonly unknown[] =
        isFunction && loader.body?.type === 'BlockStatement' ? loader.body.body : [];
      const after = afterInstall(body.filter(isNode), isInstall);
      const imports = importStarts.filter((start) => within(start, [call]));
      const guarded = imports.length > 0 && imports.every((start) => within(start, after));
      found.push({ start: call.start, end: call.end, guarded, after });
    },
  }).visit(program);
  return found;
}

/**
 * RoomApp's source, `source` from `file`: how many `next/dynamic` loaders it has, the line of each
 * that doesn't install the polyfill first, and each line of its own code that may run before it.
 * Only a loader's own statements after its await may read `Temporal`, and every `import()` must
 * be in a loader.
 */
export function readLoaders(file: string, source: string): LoaderSource {
  const { program, module } = parse(file, source);
  if (!isNode(program)) throw new Error(`"${file}" parsed to no program.`);
  const importStarts = module.dynamicImports.map(({ start }) => start);
  const found = loaders(file, program, importStarts);
  return {
    count: found.length,
    unguarded: found.filter(({ guarded }) => !guarded).map(({ start }) => lineAt(source, start)),
    temporal: linesOf(
      source,
      temporalUses(
        program,
        found.flatMap(({ after }) => after),
      ),
    ),
    early: linesOf(
      source,
      importStarts.filter((start) => !within(start, found)),
    ),
  };
}
