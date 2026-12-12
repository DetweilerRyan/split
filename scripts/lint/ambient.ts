// A local oxlint JS plugin that keeps types from being published to every file. Its one rule,
// `ambient/no-global-declarations`, reports `declare global`, a `global` block, and `declare module`
// with a quoted name, through which a file can hand any file a type with no import for rev-dep to
// check. ambient.md beside this file says what it reports and how to fix it.
// Node, and so oxlint, runs this as TypeScript by stripping the types, so use only syntax that
// erases: no enums, namespaces or parameter properties.
import type { NodeOf, Rule } from './rule.ts';

/** A `declare global`, `declare module`, `namespace` or `module` block's node. */
type ModuleNode = NodeOf<'TSModuleDeclaration'>;

/**
 * Whether `node` adds to the global scope, as `declare global` and a `global` block in a module
 * declaration do, or declares or augments a module by its quoted name, as `declare module 'x'`
 * does. A namespace named by an identifier is `typescript/no-namespace`'s.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
function isGlobal(node: ModuleNode): boolean {
  return node.kind === 'global' || node.id.type === 'Literal';
}

export const noGlobalDeclarations: Rule = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow `declare global` and `declare module`, which give every file a type',
    },
    messages: {
      global:
        "Export the type from a module and import it where it's used. A `declare global` or `declare module` block gives every file its types with no import, so the import rules can't check where they come from (docs/engineering/dependency-direction.md).",
    },
    schema: [],
  },
  create(context) {
    return {
      TSModuleDeclaration(node) {
        if (isGlobal(node)) context.report({ node, messageId: 'global' });
      },
    };
  },
};

export default {
  meta: { name: 'ambient' },
  rules: { 'no-global-declarations': noGlobalDeclarations },
} as const;
