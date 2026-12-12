// A local oxlint JS plugin that keeps types from being published to every file. Its one rule,
// `ambient/no-global-declarations`, reports `declare global`, a `global` block, `declare module`
// with a quoted name, `export as namespace`, and a `.d.ts` with no top-level import or export,
// through each of which a file can hand any file a type with no import for rev-dep to check.
// ambient.md beside this file says what it reports and how to fix it.
// Node, and so oxlint, runs this as TypeScript by stripping the types, so use only syntax that
// erases: no enums, namespaces or parameter properties.
import type { NodeOf, Rule } from './rule.ts';

/** A `declare global`, `declare module`, `namespace` or `module` block's node. */
type ModuleNode = NodeOf<'TSModuleDeclaration'>;

/** A file's root node. */
type ProgramNode = NodeOf<'Program'>;

/** A top-level statement, as a file's root node holds it. */
type Statement = ProgramNode['body'][number];

/** The top-level statements that make a file a module, so that what it declares stays its own. */
const MODULE_STATEMENTS: ReadonlySet<string> = new Set([
  'ImportDeclaration',
  'ExportNamedDeclaration',
  'ExportDefaultDeclaration',
  'ExportAllDeclaration',
  'TSExportAssignment',
]);

/**
 * Whether `statement` makes its file a module: an import or export, or `import x = require('…')`.
 * `import x = A.B` only names a namespace, and leaves a file global.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
function makesModule(statement: Statement): boolean {
  if (statement.type === 'TSImportEqualsDeclaration') {
    return statement.moduleReference.type === 'TSExternalModuleReference';
  }
  return MODULE_STATEMENTS.has(statement.type);
}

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
      description:
        'Disallow `declare global`, `declare module`, `export as namespace` and a script-style `.d.ts`, which give every file a type',
    },
    messages: {
      script:
        "Add `export {};` or an import, so this declaration file's types stay its own. A `.d.ts` with no top-level import or export gives every file its types with no import, so the import rules can't check where they come from (docs/engineering/dependency-direction.md).",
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
      // `export as namespace X`, which makes a module's exports a global namespace, X.
      TSNamespaceExportDeclaration(node) {
        context.report({ node, messageId: 'global' });
      },
      // A script-style declaration file. TypeScript's `moduleDetection: "force"` makes every other
      // file a module, but leaves a `.d.ts` global.
      Program(node) {
        if (
          context.filename.endsWith('.d.ts') &&
          node.body.length > 0 &&
          !node.body.some(makesModule)
        ) {
          context.report({ node, messageId: 'script' });
        }
      },
    };
  },
};

export default {
  meta: { name: 'ambient' },
  rules: { 'no-global-declarations': noGlobalDeclarations },
} as const;
