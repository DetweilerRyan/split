// A local oxlint JS plugin that keeps Vitest's `vi` under its own name. Its one rule, `vi/by-name`,
// reports each way of reaching `vi` by another name, which the bans on `vi.stubGlobal`,
// `vi.useFakeTimers` and `vi.stubEnv` wouldn't see. vi.md beside this file says what it reports
// and how to fix it.
// Node, and so oxlint, runs this as TypeScript by stripping the types, so use only syntax that
// erases: no enums, namespaces or parameter properties.
import type { RuleTester } from 'oxlint/plugins-dev';

/** An oxlint rule. oxlint exports the type only as what its RuleTester runs. */
type Rule = Parameters<RuleTester['run']>[1];

/** What a rule's `create` is given. */
type Context = Parameters<Extract<Rule, { readonly create: unknown }>['create']>[0];

/** The visitors a rule's `create` returns. */
type Visitors = ReturnType<Extract<Rule, { readonly create: unknown }>['create']>;

/** An import's node, as oxlint's visitors are given it. */
type ImportNode = Parameters<NonNullable<Visitors['ImportDeclaration']>>[0];

/** A variable, as oxlint's scope analysis gives it. */
type Variable = ReturnType<Context['sourceCode']['getDeclaredVariables']>[number];

/** A reference to a variable, as oxlint's scope analysis gives it. */
type Reference = Variable['references'][number];

/** The module that exports `vi`. */
const VITEST = 'vitest';

/** A type's nodes, where `vi` reaches no value, as in `typeof vi.fn`. */
const TYPE_NODES: ReadonlySet<string> = new Set(['TSQualifiedName', 'TSTypeQuery']);

/** A string's value, when `node` is a string literal: the only node whose `value` is a string. */
function stringValue(node: Readonly<{ type: string; value?: unknown }>): string | undefined {
  return typeof node.value === 'string' ? node.value : undefined;
}

/**
 * Whether a reference to Vitest's `vi` reaches nothing new: `vi.name` or `vi['name']`, which the
 * bans see, or a type. Anything else hands `vi` on as a value, under another name.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
function isByName(reference: Reference): boolean {
  const node = reference.identifier;
  const { parent } = node;
  // `vi` is a member expression's object, or the computed key of one, as in `obj[vi]`, which isn't
  // a string, so it's refused.
  if (parent.type === 'MemberExpression') {
    return !parent.computed || stringValue(parent.property) !== undefined;
  }
  return TYPE_NODES.has(parent.type);
}

export const byName: Rule = {
  meta: {
    type: 'problem',
    docs: { description: 'Require Vitest’s `vi` to be imported and used under its own name' },
    messages: {
      renamed:
        "Import `vi` from 'vitest' as `vi`, and use only `vi.name`. Under another name, the bans on vi.stubGlobal, vi.useFakeTimers and vi.stubEnv can't see the call (docs/engineering/testing/testing-conventions.md).",
      aliased:
        "Use `vi` only as `vi.name`, never as a value of its own. Under another name, the bans on vi.stubGlobal, vi.useFakeTimers and vi.stubEnv can't see the call (docs/engineering/testing/testing-conventions.md).",
    },
    schema: [],
  },
  create(context) {
    /** Reports each reference to `variable`, Vitest's `vi`, that hands it on as a value. */
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's scope analysis gives mutable objects, which `allow` can't name.
    function checkReferences(references: readonly Reference[]) {
      for (const reference of references) {
        if (!isByName(reference)) {
          context.report({ node: reference.identifier, messageId: 'aliased' });
        }
      }
    }

    /**
     * Reports each value import of vitest that doesn't import `vi` as itself, and each reference to
     * the `vi` it imports that hands it on. A type-only import reaches no value.
     */
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
    function checkImport(node: ImportNode) {
      if (node.source.value !== VITEST || node.importKind === 'type') return;
      for (const specifier of node.specifiers) {
        if (specifier.type !== 'ImportSpecifier') {
          context.report({ node: specifier, messageId: 'renamed' });
          continue;
        }
        if (specifier.importKind === 'type') continue;
        const imported =
          specifier.imported.type === 'Identifier'
            ? specifier.imported.name
            : String(specifier.imported.value);
        if (imported === VITEST || (imported === 'vi' && specifier.local.name !== 'vi')) {
          context.report({ node: specifier, messageId: 'renamed' });
        } else if (imported === 'vi') {
          for (const variable of context.sourceCode.getDeclaredVariables(specifier)) {
            checkReferences(variable.references);
          }
        }
      }
    }

    return {
      ImportDeclaration: checkImport,
      ImportExpression(node) {
        if (stringValue(node.source) === VITEST) context.report({ node, messageId: 'renamed' });
      },
      ExportAllDeclaration(node) {
        if (node.source.value === VITEST && node.exportKind !== 'type') {
          context.report({ node, messageId: 'renamed' });
        }
      },
      ExportNamedDeclaration(node) {
        if (node.source?.value === VITEST && node.exportKind !== 'type') {
          context.report({ node, messageId: 'renamed' });
        }
      },
      // `vi` as a global, as Vitest's `globals` option gives it, with no import to follow.
      // A configured global, such as oxlint's `globals` or a `vitest` env gives, is a variable of
      // the global scope with no definition in the file, whose references resolve to it; one
      // nothing configures stays unresolved, in `through`.
      'Program:exit'(node) {
        const scope = context.sourceCode.getScope(node);
        const configured = scope.set.get('vi');
        checkReferences([
          ...scope.through.filter((reference) => reference.identifier.name === 'vi'),
          ...(configured?.defs.length === 0 ? configured.references : []),
        ]);
      },
    };
  },
};

export default {
  meta: { name: 'vi' },
  rules: { 'by-name': byName },
} as const;
