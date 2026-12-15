// Finds where a listed module's own code uses `Temporal`, which Next's module graph can't show,
// since the global needs no import.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.

import { type AstNode, type Span, children, isNode, lineAt, parse, within } from './ast.ts';

/** The name the check looks for. */
const TEMPORAL = 'Temporal';

/** The fields whose nodes hold only types, which TypeScript erases. */
const TYPE_FIELDS: ReadonlySet<string> = new Set([
  'typeAnnotation',
  'returnType',
  'typeParameters',
  'typeArguments',
  'superTypeArguments',
  'implements',
]);

/**
 * The nodes whose code never runs as the module's own: type declarations, which TypeScript erases,
 * and imports, which load another module, so the module graph checks them.
 */
const SKIPPED: ReadonlySet<string> = new Set([
  'TSInterfaceDeclaration',
  'TSTypeAliasDeclaration',
  'TSDeclareFunction',
  'ImportDeclaration',
]);

/** The wrappers that leave the value inside them as it is: parentheses, casts and `!`. */
const WRAPPERS: ReadonlySet<string> = new Set([
  'ParenthesizedExpression',
  'TSAsExpression',
  'TSSatisfiesExpression',
  'TSNonNullExpression',
  'TSTypeAssertion',
]);

/** `node` without the wrappers around it, such as `'Temporal'` in `('Temporal' as const)`. */
function unwrap(node: AstNode): AstNode {
  return WRAPPERS.has(node.type) && isNode(node.expression) ? unwrap(node.expression) : node;
}

/**
 * Whether `wrapped` is the string `Temporal`, quoted or in a template with nothing in it, under
 * any wrappers.
 */
function isTemporalString(wrapped: AstNode): boolean {
  const node = unwrap(wrapped);
  if (node.type === 'Literal') return node.value === TEMPORAL;
  if (node.type !== 'TemplateLiteral' || !Array.isArray(node.quasis)) return false;
  const quasis: readonly unknown[] = node.quasis;
  const [only] = quasis;
  const value: unknown = isNode(only) ? only.value : undefined;
  return (
    quasis.length === 1 &&
    typeof value === 'object' &&
    value !== null &&
    'cooked' in value &&
    value.cooked === TEMPORAL
  );
}

/** Whether `node` is a name, in code or JSX, that reads `Temporal`. */
function isTemporalName(node: AstNode): boolean {
  return (node.type === 'Identifier' || node.type === 'JSXIdentifier') && node.name === TEMPORAL;
}

/**
 * Whether `child`, under `node`'s field `field`, holds no code that reads anything: a type, a
 * property's name in a literal or class, a JSX attribute's name, or what `typeof Temporal` tests,
 * which reads nothing that isn't there.
 */
function isInert(node: AstNode, field: string, child: AstNode): boolean {
  if (TYPE_FIELDS.has(field) || SKIPPED.has(child.type)) return true;
  if (child.importKind === 'type' || child.exportKind === 'type') return true;
  if (field === 'key' && node.computed === false) return true;
  if (node.type === 'JSXAttribute' && field === 'name') return true;
  return node.type === 'UnaryExpression' && node.operator === 'typeof' && isTemporalName(child);
}

/**
 * The keys `node` reads by, when it's a destructuring pattern, such as `Temporal` in
 * `const { Temporal: T } = globalThis` or `'Temporal'` in `const { ['Temporal']: T } = globalThis`.
 */
function destructuredKeys(node: AstNode): readonly AstNode[] {
  if (node.type !== 'ObjectPattern' || !Array.isArray(node.properties)) return [];
  const properties: readonly unknown[] = node.properties;
  return properties.flatMap((property) =>
    isNode(property) && isNode(property.key) ? [property.key] : [],
  );
}

/**
 * Where code under `node` reads `Temporal`: a name, a property such as `globalThis.Temporal`, a
 * property named by the string, such as `globalThis['Temporal']`, or one a pattern destructures.
 * A comment is no use, and nor is a string anywhere but a member's or pattern's key: the owner chose
 * to leave such deliberate dodges unseen (README.meta.md). So
 * `Reflect.get(globalThis, 'Temporal')` and `const k = 'Temporal'; globalThis[k]` aren't seen.
 */
function usesUnder(node: AstNode): readonly number[] {
  if (isTemporalName(node)) return [node.start];
  const property =
    node.type === 'MemberExpression' && isNode(node.property) && isTemporalString(node.property)
      ? [node.property.start]
      : [];
  const destructured = destructuredKeys(node)
    .filter((key) => isTemporalName(key) || isTemporalString(key))
    .map(({ start }) => start);
  const keyed = [...property, ...destructured];
  return [
    ...keyed,
    ...children(node).flatMap(([field, child]) =>
      isInert(node, field, child) ? [] : usesUnder(child),
    ),
  ];
}

/** Where `program` reads `Temporal` outside `allowed`, as offsets into its source. */
export function temporalUses(program: AstNode, allowed: readonly Span[]): readonly number[] {
  return usesUnder(program).filter((offset) => !within(offset, allowed));
}

/** The lines of `source` that read `Temporal`, each once. */
export function readTemporalUses(file: string, source: string): readonly number[] {
  const { program } = parse(file, source);
  if (!isNode(program)) throw new Error(`"${file}" parsed to no program.`);
  return linesOf(source, temporalUses(program, []));
}

/** The line each of `offsets` in `source` is on, each line once, in order. */
export function linesOf(source: string, offsets: readonly number[]): readonly number[] {
  return [...new Set(offsets.map((offset) => lineAt(source, offset)))].sort((a, b) => a - b);
}
