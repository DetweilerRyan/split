// A local oxlint JS plugin that keeps a library's words out of the code it's on for. Its one rule,
// `naming/no-library-words`, reports a name or a union's string case holding one of the words its
// options list. naming.md beside this file says what it reports and how to fix it.
// Node, and so oxlint, runs this as TypeScript by stripping the types, so use only syntax that
// erases: no enums, namespaces or parameter properties.
import type { RuleTester } from 'oxlint/plugins-dev';

/** An oxlint rule. oxlint exports the type only as what its RuleTester runs. */
type Rule = Parameters<RuleTester['run']>[1];

/** The visitors a rule's `create` returns. */
type Visitors = ReturnType<Extract<Rule, { readonly create: unknown }>['create']>;

/** An identifier, as oxlint's visitors are given it. */
type IdentifierNode = Parameters<NonNullable<Visitors['Identifier']>>[0];

/** A private name, such as `#here`, as oxlint's visitors are given it. */
type PrivateNode = Parameters<NonNullable<Visitors['PrivateIdentifier']>>[0];

/** A literal, as oxlint's visitors are given it. */
type LiteralNode = Parameters<NonNullable<Visitors['Literal']>>[0];

/** Any node of oxlint's tree but the program's, which has no parent. */
type AnyNode = NonNullable<IdentifierNode['parent']>;

/** The zod calls whose strings are a union's cases: `z.enum([…])` and `z.literal(…)`. */
const CASE_CALLS: ReadonlySet<string> = new Set(['enum', 'literal']);

/** The nodes whose non-computed key is a name, such as `'here'` in `{ 'here': 1 }`. */
const KEYED: ReadonlySet<string> = new Set([
  'Property',
  'PropertyDefinition',
  'MethodDefinition',
  'TSPropertySignature',
]);

/**
 * The words in a name, in lower case: `clientIdOf` is `client id of`, `HTTPStatus` is `http status`,
 * `was_here` is `was here` and `room2` is `room 2`.
 */
function wordsOf(name: string): string {
  return name
    .replaceAll(/([a-z\d])([A-Z])/g, '$1 $2')
    .replaceAll(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replaceAll(/([A-Za-z])(\d)/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z\d]+/)
    .filter((word) => word !== '')
    .join(' ');
}

/**
 * The listed word a name holds, if any. A word counts whole, in the name's words, and in the
 * plural: `peer` matches `peers` and `peerCount`, not `TypeError`. A listed word of several words
 * also counts run together: `clientId` matches `clientid`.
 */
function libraryWord(name: string, listed: readonly string[]): string | undefined {
  const words = ` ${wordsOf(name)} `;
  return listed.find((word) => {
    const wanted = wordsOf(word);
    return [wanted, wanted.replaceAll(' ', '')].some(
      (form) => words.includes(` ${form} `) || words.includes(` ${form}s `),
    );
  });
}

/** Whether `node` is `z.enum(…)` or `z.literal(…)`, called on any object. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
function isCaseCall(node: AnyNode | null): boolean {
  return (
    node?.type === 'CallExpression' &&
    node.callee.type === 'MemberExpression' &&
    !node.callee.computed &&
    node.callee.property.type === 'Identifier' &&
    CASE_CALLS.has(node.callee.property.name)
  );
}

/** Whether `node` is `[…] as const`. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
function isConstArray(node: AnyNode): boolean {
  const { parent } = node;
  return (
    node.type === 'ArrayExpression' &&
    parent?.type === 'TSAsExpression' &&
    parent.typeAnnotation.type === 'TSTypeReference' &&
    parent.typeAnnotation.typeName.type === 'Identifier' &&
    parent.typeAnnotation.typeName.name === 'const'
  );
}

/**
 * Whether a string literal is a name or a union's case: a literal type, a non-computed key, an
 * argument of `z.literal(…)`, or an element of `z.enum([…])` or of an `as const` array.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
function isNameOrCase(node: LiteralNode): boolean {
  const { parent } = node;
  if (parent.type === 'TSLiteralType' || isCaseCall(parent)) return true;
  if (KEYED.has(parent.type)) {
    return 'key' in parent && parent.key === node && !('computed' in parent && parent.computed);
  }
  return parent.type === 'ArrayExpression' && (isCaseCall(parent.parent) || isConstArray(parent));
}

/** The words `.oxlintrc.json` lists in the rule's options. */
function listedWords(options: readonly unknown[]): readonly string[] {
  const words: unknown = Reflect.get(Object(options[0]), 'words');
  return Array.isArray(words) ? words.filter((word) => typeof word === 'string') : [];
}

export const noLibraryWords: Rule = {
  meta: {
    type: 'problem',
    docs: { description: "Disallow a library's words in names and a union's string cases" },
    messages: {
      libraryWord:
        "`{{name}}` holds `{{word}}`, a library's word. Name the state in the words a person would use, and keep the library's in its adapter under src/sync/ or src/services/ (docs/engineering/naming.md#a-domain-states-name).",
    },
    schema: [
      {
        type: 'object',
        properties: { words: { type: 'array', items: { type: 'string' } } },
        required: ['words'],
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const listed = listedWords(context.options);
    /** Reports `node` when `name` holds a listed word. */
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
    function check(node: IdentifierNode | PrivateNode | LiteralNode, name: string) {
      const word = libraryWord(name, listed);
      if (word !== undefined)
        context.report({ node, messageId: 'libraryWord', data: { name, word } });
    }
    return {
      Identifier(node) {
        check(node, node.name);
      },
      PrivateIdentifier(node) {
        check(node, node.name);
      },
      Literal(node) {
        if (typeof node.value === 'string' && isNameOrCase(node)) check(node, node.value);
      },
    };
  },
};

export default {
  meta: { name: 'naming' },
  rules: { 'no-library-words': noLibraryWords },
} as const;
