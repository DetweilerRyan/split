// A local oxlint JS plugin that keeps a library's words out of the code it's on for. Its one rule,
// `naming/no-library-words`, reports an identifier or a string literal type holding one of the words
// its options list. naming.md beside this file says what it reports and how to fix it.
// Node, and so oxlint, runs this as TypeScript by stripping the types, so use only syntax that
// erases: no enums, namespaces or parameter properties.
import type { RuleTester } from 'oxlint/plugins-dev';

/** An oxlint rule. oxlint exports the type only as what its RuleTester runs. */
type Rule = Parameters<RuleTester['run']>[1];

/** The visitors a rule's `create` returns. */
type Visitors = ReturnType<Extract<Rule, { readonly create: unknown }>['create']>;

/** An identifier, as oxlint's visitors are given it. */
type IdentifierNode = Parameters<NonNullable<Visitors['Identifier']>>[0];

/** A literal type, such as `'online'`, as oxlint's visitors are given it. */
type LiteralTypeNode = Parameters<NonNullable<Visitors['TSLiteralType']>>[0];

/**
 * The words in a name, in lower case: `clientIdOf` is `client id of`, `HTTPStatus` is `http status`
 * and `was_here` is `was here`.
 */
function wordsOf(name: string): string {
  return name
    .replaceAll(/([a-z\d])([A-Z])/g, '$1 $2')
    .replaceAll(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z\d]+/)
    .filter((word) => word !== '')
    .join(' ');
}

/**
 * The listed word a name holds, if any. A word counts whole, in the name's words, and in the
 * plural: `peer` matches `peers` and `peerCount`, not `TypeError`.
 */
function libraryWord(name: string, listed: readonly string[]): string | undefined {
  const words = ` ${wordsOf(name)} `;
  return listed.find((word) => {
    const wanted = wordsOf(word);
    return words.includes(` ${wanted} `) || words.includes(` ${wanted}s `);
  });
}

/** The words `.oxlintrc.json` lists in the rule's options. */
function listedWords(options: readonly unknown[]): readonly string[] {
  const words: unknown = Reflect.get(Object(options[0]), 'words');
  return Array.isArray(words) ? words.filter((word) => typeof word === 'string') : [];
}

export const noLibraryWords: Rule = {
  meta: {
    type: 'problem',
    docs: { description: "Disallow a library's words in names and string literal types" },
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
    function check(node: IdentifierNode | LiteralTypeNode, name: string) {
      const word = libraryWord(name, listed);
      if (word !== undefined)
        context.report({ node, messageId: 'libraryWord', data: { name, word } });
    }
    return {
      Identifier(node) {
        check(node, node.name);
      },
      TSLiteralType(node) {
        if (node.literal.type === 'Literal' && typeof node.literal.value === 'string') {
          check(node, node.literal.value);
        }
      },
    };
  },
};

export default {
  meta: { name: 'naming' },
  rules: { 'no-library-words': noLibraryWords },
} as const;
