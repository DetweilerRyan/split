// A local oxlint JS plugin that keeps Vitest's `vi` under its own name. Its one rule, `vi/by-name`,
// reports each way of reaching `vi` by another name, which the bans on `vi.stubGlobal` and
// `vi.useFakeTimers` wouldn't see. vi.md beside this file says what it reports and how to fix it.
// Node, and so oxlint, runs this as TypeScript by stripping the types, so use only syntax that
// erases: no enums, namespaces or parameter properties.
import type { RuleTester } from 'oxlint/plugins-dev';

/** An oxlint rule. oxlint exports the type only as what its RuleTester runs. */
type Rule = Parameters<RuleTester['run']>[1];

/** The visitors a rule's `create` returns. */
type Visitors = ReturnType<Extract<Rule, { readonly create: unknown }>['create']>;

/** An identifier node, as oxlint's visitors are given it. */
type IdentifierNode = Parameters<NonNullable<Visitors['Identifier']>>[0];

/** An import's node, as oxlint's visitors are given it. */
type ImportNode = Parameters<NonNullable<Visitors['ImportDeclaration']>>[0];

/** The module that exports `vi`. */
const VITEST = 'vitest';

/** Where `vi` may stand without reaching a value: an import's specifier, or a type. */
const TYPE_OR_IMPORT: ReadonlySet<string> = new Set([
  'ImportSpecifier',
  'TSTypeQuery',
  'TSQualifiedName',
  'TSPropertySignature',
]);

/** A string's value, when `node` is a string literal. */
function stringValue(node: Readonly<{ type: string; value?: unknown }>): string | undefined {
  return node.type === 'Literal' && typeof node.value === 'string' ? node.value : undefined;
}

/**
 * Whether the identifier `vi` stands where it reaches nothing new: as `vi.name` or `vi['name']`, as
 * another object's property, as a property's key, or in a type.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
function isByName(node: IdentifierNode): boolean {
  const { parent } = node;
  if (parent.type === 'MemberExpression') {
    return parent.object === node
      ? !parent.computed || stringValue(parent.property) !== undefined
      : !parent.computed;
  }
  // A shorthand property and `export { vi }` hold vi twice, as a key or exported name and as the
  // value: report only the value. A re-export from vitest is the export's own report.
  if (parent.type === 'Property') {
    return parent.shorthand ? parent.value !== node : parent.key === node && !parent.computed;
  }
  if (parent.type === 'ExportSpecifier') {
    const exported = parent.parent;
    return (
      parent.local !== node ||
      (exported.type === 'ExportNamedDeclaration' && exported.source !== null)
    );
  }
  if (parent.type === 'MethodDefinition' || parent.type === 'PropertyDefinition') {
    return parent.key === node && !parent.computed;
  }
  // The import's own visitor checks an import of `vi`, and a type reaches no value.
  return TYPE_OR_IMPORT.has(parent.type);
}

export const byName: Rule = {
  meta: {
    type: 'problem',
    docs: { description: 'Require Vitest’s `vi` to be imported and used under its own name' },
    messages: {
      renamed:
        "Import `vi` from 'vitest' as `vi`, and use only `vi.name`. Under another name, the bans on vi.stubGlobal and vi.useFakeTimers can't see the call (docs/engineering/testing/testing-conventions.md).",
      aliased:
        "Use `vi` only as `vi.name`, never as a value of its own. Under another name, the bans on vi.stubGlobal and vi.useFakeTimers can't see the call (docs/engineering/testing/testing-conventions.md).",
    },
    schema: [],
  },
  create(context) {
    /** Reports each specifier of an import of vitest that doesn't import `vi`, or another name, as itself. */
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
    function checkImport(node: ImportNode) {
      if (node.source.value !== VITEST) return;
      for (const specifier of node.specifiers) {
        if (specifier.type !== 'ImportSpecifier') {
          context.report({ node: specifier, messageId: 'renamed' });
          continue;
        }
        const imported =
          specifier.imported.type === 'Identifier'
            ? specifier.imported.name
            : String(specifier.imported.value);
        if (imported === VITEST || (imported === 'vi' && specifier.local.name !== 'vi')) {
          context.report({ node: specifier, messageId: 'renamed' });
        }
      }
    }
    return {
      ImportDeclaration: checkImport,
      ImportExpression(node) {
        if (stringValue(node.source) === VITEST) context.report({ node, messageId: 'renamed' });
      },
      ExportAllDeclaration(node) {
        if (node.source.value === VITEST) context.report({ node, messageId: 'renamed' });
      },
      ExportNamedDeclaration(node) {
        if (node.source?.value === VITEST) context.report({ node, messageId: 'renamed' });
      },
      Identifier(node) {
        if (node.name === 'vi' && !isByName(node)) context.report({ node, messageId: 'aliased' });
      },
    };
  },
};

export default {
  meta: { name: 'vi' },
  rules: { 'by-name': byName },
} as const;
