// Parses a source file with oxc-parser into its functions, each with its place, a label for
// findings and its complexity, and its comments.

import { parseSync } from 'oxc-parser';

import {
  type AstNode,
  children,
  complexity,
  COUNT_ALL,
  type Counting,
  isFunctionType,
  isNamed,
  isNode,
  parseNode,
} from './complexity.ts';
import { recursive } from './recursion.ts';
import { type Exports, type Imported, lookupAdds, type Readable, tablesIn } from './tables.ts';

/** A 1-based line and a 0-based column in UTF-16 units, as istanbul coverage reports use. */
export type Position = { readonly line: number; readonly column: number };
export type Range = { readonly start: Position; readonly end: Position };
export type Fn = Range & {
  /** Its own label, such as "changeDisplayCurrency" or "seed.items.forEach callback". */
  readonly label: string;
  /** Its label inside the functions around it: "RoomView > changeDisplayCurrency". */
  readonly name: string;
  readonly complexity: number;
  /** UTF-16 offsets of the function in its file. */
  readonly offset: { readonly start: number; readonly end: number };
  /** The functions it sits inside, outermost first. */
  readonly parents: readonly Fn[];
  /** Whether it's passed straight to a call, as `items.forEach(() => …)` passes its callback. */
  readonly passedToCall: boolean;
};
/** A function inside another, which it counts towards with `enclosing` counting. */
export type NestedFn = Fn & { readonly parents: readonly [Fn, ...(readonly Fn[])] };
export type Comment = {
  readonly type: 'Line' | 'Block';
  readonly value: string;
  readonly start: number;
  readonly end: number;
};
export type Parsed = {
  /** The functions scored: all of them, or with `enclosing` counting only the outermost. */
  readonly functions: readonly Fn[];
  /** With `enclosing` counting, the functions inside a scored one, which count towards it. */
  readonly nested: readonly NestedFn[];
  readonly comments: readonly Comment[];
  /**
   * The UTF-16 offsets of every simple statement, outermost first: an expression, a variable
   * declaration, a `return` or an export. Not a block, a loop, an `if`, a class or a function.
   */
  readonly statements: readonly { readonly start: number; readonly end: number }[];
  readonly position: (offset: number) => Position;
};

/** The statements a formatter might wrap a call in, which a @crap-allow comment can sit above. */
const SIMPLE_STATEMENTS = new Set([
  'ExpressionStatement',
  'VariableDeclaration',
  'ReturnStatement',
  'ExportNamedDeclaration',
  'ExportDefaultDeclaration',
]);

export class ParseError extends Error {
  override readonly name = 'ParseError';
}

/** Converts UTF-16 offsets in `source` to lines and columns. */
export function positions(source: string) {
  const lineStarts = [0];
  for (let i = source.indexOf('\n'); i !== -1; i = source.indexOf('\n', i + 1)) {
    lineStarts.push(i + 1);
  }
  return (offset: number): Position => {
    let low = 0;
    // Stryker disable next-line ArithmeticOperator: a `high` past the last line start only probes entries that don't exist, and `undefined <= offset` is false, so the search narrows back to the same line.
    let high = lineStarts.length - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if ((lineStarts[middle] ?? Infinity) <= offset) low = middle;
      else high = middle - 1;
    }
    return { line: low + 1, column: offset - (lineStarts[low] ?? 0) };
  };
}

/** The source text of `node`, if it's short enough to read as a name. */
function text(source: string, node: unknown) {
  if (!isNode(node)) return undefined;
  const value = source.slice(node.start, node.end);
  return value.length <= 40 && !value.includes('\n') ? value : undefined;
}

/** A label for a function, from its own name or what it's assigned or passed to. */
export function label(source: string, fn: AstNode, parent: AstNode) {
  const own = fn.id;
  // A function's `id`, when it has one, is an Identifier, whose name is a string.
  if (isNamed(own)) return own.name;
  return nameFromParent(source, fn, parent) ?? '(anonymous)';
}

/** The name a function's parent gives it, as `const f = …` names `f`, or nothing if it can't. */
function nameFromParent(source: string, fn: AstNode, parent: AstNode) {
  switch (parent.type) {
    case 'VariableDeclarator':
      return text(source, parent.id);
    case 'Property':
    case 'MethodDefinition':
    case 'PropertyDefinition':
      return text(source, parent.key);
    case 'AssignmentExpression':
      return text(source, parent.left);
    case 'CallExpression':
    case 'NewExpression':
      // A function the call calls, as an IIFE is, isn't passed to it, so it has no name.
      return passedToCall(fn, parent) ? callback(text(source, parent.callee)) : undefined;
    case 'ExportDefaultDeclaration':
      return 'default export';
  }
  return undefined;
}

/** A callback's label, from the call it's passed to. A callee is never empty text. */
function callback(callee: string | undefined) {
  return callee !== undefined ? `${callee} callback` : undefined;
}

/**
 * The JSX attribute a handler is the value of, as in `onClick={() => …}`, from the node around a
 * function's JSX expression. A JSX child's expression sits in an element or fragment instead,
 * which has no name.
 */
function jsxAttribute(source: string, around: AstNode) {
  return text(source, around.name);
}

/** The two nodes around one below the top level: its parent, and that one's parent. */
type Around = readonly [parent: AstNode, grandparent: AstNode];

/** What one file's walk needs throughout: its text, how to count, and where each offset is. */
type Source = {
  readonly text: string;
  readonly counting: Counting;
  readonly position: (offset: number) => Position;
  /** The lookup tables the module can read, own and imported, and the uses a local hides. */
  readonly tables: Readable;
};
/** A `Fn` as the walk builds it, before `countRecursion` adds to its complexity. */
type Counted = Omit<Fn, 'complexity'> & {
  // oxlint-disable-next-line readonly/types -- countRecursion adds to it in place: a nested function's `parents` holds this Fn itself, so a copy would leave them stale.
  complexity: number;
};
/** What a walk finds: each function with the node it came from, and the simple statements. */
type Found = {
  // oxlint-disable-next-line readonly/types -- walk() adds to one list in place, so deeply nested code needs no copy at each level.
  readonly functions: { readonly fn: Counted; readonly node: AstNode }[];
  // oxlint-disable-next-line readonly/types -- walk() adds to one list in place, as for `functions`.
  readonly nested: NestedFn[];
  // oxlint-disable-next-line readonly/types -- walk() adds to one list in place, as for `functions`.
  readonly statements: { readonly start: number; readonly end: number }[];
};

/**
 * Adds the functions and simple statements in `node` and below it to `into`, in source order.
 * Adding to one list, rather than joining each child's, keeps each level of the tree
 * to one small stack frame, as deeply nested code needs.
 */
function walk(
  node: AstNode,
  [parent, grandparent]: Around,
  enclosing: readonly Fn[],
  source: Source,
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- walk() adds to one list in place, so deeply nested code needs no copy at each level.
  into: Found,
): void {
  const inside = record(node, parent, enclosing, source, into, () =>
    parent.type === 'JSXExpressionContainer'
      ? (jsxAttribute(source.text, grandparent) ?? '(anonymous)')
      : label(source.text, node, parent),
  );
  for (const child of children(node)) walk(child, [node, parent], inside, source, into);
}

/** Walks a node at the top level, whose parent is the Program. A JSX expression is never one. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- it adds to `into` in place, as walk() does.
function walkTop(node: AstNode, program: AstNode, source: Source, into: Found): void {
  const inside = record(node, program, [], source, into, () => label(source.text, node, program));
  for (const child of children(node)) walk(child, [node, program], inside, source, into);
}

/**
 * Adds `node` to `into` if it's a simple statement or a function, and returns the functions
 * around its children: `enclosing`, and `node` too if it's a function, labelled by `labelOf`.
 */
function record(
  node: AstNode,
  parent: AstNode,
  enclosing: readonly Fn[],
  source: Source,
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- it adds to `into` in place, as walk() does.
  into: Found,
  labelOf: () => string,
): readonly Fn[] {
  if (SIMPLE_STATEMENTS.has(node.type)) into.statements.push({ start: node.start, end: node.end });
  if (!isFunctionType(node.type) || !isNode(node.body)) return enclosing;
  const [outer, ...rest] = enclosing;
  if (outer !== undefined) {
    const parents: NestedFn['parents'] = [outer, ...rest];
    const fn = describe(node, parent, labelOf(), parents, source);
    into.functions.push({ fn, node });
    into.nested.push(fn);
    return [...enclosing, fn];
  }
  const fn = describe(node, parent, labelOf(), [], source);
  into.functions.push({ fn, node });
  return [fn];
}

/** A function node as a scored `Fn`: its name, complexity and place, inside `parents`. */
function describe<Parents extends readonly Fn[]>(
  node: AstNode,
  parent: AstNode,
  own: string,
  parents: Parents,
  source: Source,
): Counted & { readonly parents: Parents } {
  return {
    label: own,
    name: [...parents.map((outer) => outer.label), own].join(' > '),
    complexity: complexity(node, source.counting, (child) =>
      source.counting.lookupTables ? lookupAdds(child, source.tables, source.counting) : 0,
    ),
    offset: { start: node.start, end: node.end },
    start: source.position(node.start),
    end: source.position(node.end),
    parents,
    passedToCall: passedToCall(node, parent),
  };
}

/**
 * Adds 1 to each scored function in a recursion cycle. A call counts towards the scored function
 * it's written in; it reaches a function only if that function is scored itself.
 */
function countRecursion(
  program: AstNode,
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- it adds 1 to each recursive function's complexity in place, before parse returns it as a readonly Fn.
  found: Found['functions'],
  scored: readonly Fn[],
  counting: Counting,
) {
  const enclosing = counting.nestedFunctions === 'enclosing';
  const byNode = new Map(found.map(({ fn, node }) => [node, fn]));
  const scoredSet = new Set(scored);
  const cycles = recursive(
    program,
    (node) => {
      const fn = byNode.get(node);
      // Stryker disable next-line OptionalChaining: `callerOf` is given only `context.fn`, which `callsInFunction` sets to a node of the three function types. oxc gives each a body (a bodyless signature is a TSDeclareFunction or TSEmptyBodyFunctionExpression), and the walk records every one, so `fn` is never undefined here.
      return enclosing ? (fn?.parents[0] ?? fn) : fn;
    },
    (node) => {
      const fn = byNode.get(node);
      // Stryker disable next-line ConditionalExpression,LogicalOperator: with `own` counting every function is scored; with `enclosing`, `callerOf` gives every call to an outermost function, so an unscored nested one never calls out and can't be in a cycle, whether calls reach it or not.
      return fn !== undefined && scoredSet.has(fn) ? fn : undefined;
    },
  );
  // In place: a nested function's `parents` holds its outer `Fn` itself, so a copy would break it.
  for (const { fn } of found) if (cycles.has(fn)) fn.complexity += 1;
}

/** Whether `node` is passed straight to a call, as `items.forEach(() => …)` passes its callback. */
function passedToCall(node: AstNode, parent: AstNode) {
  // Only a call or a `new` has `arguments`.
  return Array.isArray(parent.arguments) && parent.arguments.includes(node);
}

/**
 * A file's functions, comments and simple statements. `imported(from)` gives what the module an
 * import names exports, relative or aliased, `from` as the file writes it, so the tables and
 * functions it imports count as they do in their own module; with none given, only the file's own
 * do.
 */
export function parse(
  file: string,
  source: string,
  counting: Counting = COUNT_ALL,
  imported: Imported = () => undefined,
): Parsed {
  const result = parseSync(file, source);
  const [error] = result.errors;
  if (error !== undefined) throw new ParseError(`Couldn't parse "${file}": ${error.message}`);
  const program = parseNode(result.program);
  const position = positions(source);
  const tables = tablesIn(program, imported).readable;
  const found: Found = { functions: [], nested: [], statements: [] };
  // The Program is neither a function nor a simple statement, so the walk starts below it.
  for (const child of children(program)) {
    walkTop(child, program, { text: source, counting, position, tables }, found);
  }
  const enclosing = counting.nestedFunctions === 'enclosing';
  const all = found.functions.map(({ fn }) => fn);
  const scored = enclosing ? all.filter((fn) => fn.parents.length === 0) : all;
  if (counting.recursion) countRecursion(program, found.functions, scored, counting);
  const comments = result.comments.map(({ type, value, start, end }) => ({
    type,
    value,
    start,
    end,
  }));
  return {
    functions: scored,
    nested: enclosing ? found.nested : [],
    comments,
    statements: found.statements,
    position,
  };
}

/**
 * The lookup tables and functions a module exports, for a file that imports them. A module that
 * doesn't parse exports none here; it's reported when it's scored itself.
 */
export function moduleExports(file: string, source: string): Exports {
  const result = parseSync(file, source);
  if (result.errors.length > 0) return { tables: new Map(), functions: new Set() };
  return tablesIn(parseNode(result.program)).exported;
}
