// Parses a module's source, and walks its syntax tree without knowing each kind of node, for the
// checks that read a listed module's own code.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.

import { type ParseResult, parseSync, visitorKeys } from 'oxc-parser';

/** A node of oxc-parser's syntax tree, with each of its fields. */
export type AstNode = Readonly<Record<string, unknown>> & {
  readonly type: string;
  readonly start: number;
  readonly end: number;
};

/** A span of a module's source: from `start`, up to but not including `end`. */
export type Span = { readonly start: number; readonly end: number };

/** Whether `value` is a node of the syntax tree. */
export function isNode(value: unknown): value is AstNode {
  return (
    typeof value === 'object' &&
    value !== null &&
    'type' in value &&
    typeof value.type === 'string' &&
    'start' in value &&
    typeof value.start === 'number' &&
    'end' in value &&
    typeof value.end === 'number'
  );
}

/**
 * `node`'s children, under each of its fields that oxc-parser's visitor keys name, as
 * `[field, child]` pairs. A kind of node the keys don't know has every field searched, so a new
 * kind can't hide what it holds.
 */
export function children(node: AstNode): readonly (readonly [string, AstNode])[] {
  const keys = visitorKeys[node.type] ?? Object.keys(node);
  return keys.flatMap((key) => {
    const value = node[key];
    const values: readonly unknown[] = Array.isArray(value) ? value : [value];
    return values.filter(isNode).map((child) => [key, child] as const);
  });
}

/** `source` parsed, or an error naming `file` when it doesn't parse. */
export function parse(file: string, source: string): ParseResult {
  const result = parseSync(file, source);
  const [error] = result.errors;
  if (error !== undefined) throw new Error(`"${file}" doesn't parse: ${error.message}`);
  return result;
}

/** The line, from 1, that `offset` in `source` is on. */
export function lineAt(source: string, offset: number): number {
  return source.slice(0, offset).split('\n').length;
}

/** Whether `offset` falls inside one of `spans`. */
export function within(offset: number, spans: readonly Span[]): boolean {
  return spans.some(({ start, end }) => offset >= start && offset < end);
}
