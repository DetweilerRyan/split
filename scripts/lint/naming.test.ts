import { RuleTester } from 'oxlint/plugins-dev';
import { describe, expect, it } from 'vitest';

import plugin, { noLibraryWords } from './naming.ts';

// oxlint's RuleTester parses each case with oxlint's own parser, in this process, and runs the
// rule's visitors on it. It reports through the test runner it's given.
RuleTester.describe = describe;
RuleTester.it = it;
const tester = new RuleTester({ languageOptions: { parserOptions: { lang: 'ts' } } });

/** The options `.oxlintrc.json` gives the rule. */
const options = [
  {
    words: ['peer', 'awareness', 'presence', 'clientId', 'disconnected', 'liveblocks', 'yjs'],
  },
];

/** The rule's message for `name`, which holds `word`. */
function message(name: string, word: string) {
  return `\`${name}\` holds \`${word}\`, a library's word. Name the state in the words a person would use, and keep the library's in its adapter under src/sync/ or src/services/ (docs/engineering/naming.md#a-domain-states-name).`;
}

describe('the naming plugin', () => {
  it('is named naming, so its rule is naming/no-library-words', () => {
    expect(plugin.meta.name).toBe('naming');
    expect(plugin.rules).toEqual({ 'no-library-words': noLibraryWords });
  });
});

tester.run('no-library-words', noLibraryWords, {
  valid: [
    // A person's words.
    { code: "type WhoIsHere = { readonly status: 'online' | 'offline' };", options },
    { code: 'const here = people.filter((person) => person.online);', options },
    // A listed word inside another word isn't that word.
    { code: 'expect(read).toThrow(TypeError);', options },
    { code: "const peerless = 'unpresenced'; const clientIdeal = 1;", options },
    { code: 'const disconnectedness = 0; const yjsx = 1;', options },
    // A string that isn't a type: a message or a key may say anything.
    { code: "const note = 'what a peer stored';", options },
    // Comments aren't names.
    { code: '// What a peer stored.\nconst stored = 1;', options },
    // A number or boolean literal type isn't a name.
    { code: 'type N = 1 | true;', options },
    // A computed key, and strings that aren't a union's case: an array not `as const`, a call that
    // isn't z.enum or z.literal, and a value assigned with `as const` alone.
    { code: "const byWho = { ['peers']: 1 };", options },
    { code: "const statuses = ['online', 'disconnected'];", options },
    { code: "log('disconnected'); z.string('peer');", options },
    { code: "const said = 'disconnected' as const;", options },
    // With no words listed, nothing is reported.
    { code: 'const peers = [];', options: [{ words: [] }] },
  ],
  invalid: [
    {
      code: 'const peers = [];',
      options,
      errors: [{ message: message('peers', 'peer'), line: 1 }],
    },
    {
      code: 'function peerCount() {}',
      options,
      errors: [{ message: message('peerCount', 'peer'), line: 1 }],
    },
    {
      code: 'type Room = { readonly awareness: Awareness };',
      options,
      errors: [
        { message: message('awareness', 'awareness'), line: 1 },
        { message: message('Awareness', 'awareness'), line: 1 },
      ],
    },
    {
      code: 'const PRESENCE_TIMEOUT = 5;',
      options,
      errors: [{ message: message('PRESENCE_TIMEOUT', 'presence'), line: 1 }],
    },
    {
      code: 'const clientIds = new Set();\nconst byClientID = 1;',
      options,
      errors: [
        { message: message('clientIds', 'clientId'), line: 1 },
        { message: message('byClientID', 'clientId'), line: 2 },
      ],
    },
    {
      code: 'type LiveblocksStatus = string;\nimport * as yjs from "y";',
      options,
      errors: [
        { message: message('LiveblocksStatus', 'liveblocks'), line: 1 },
        { message: message('yjs', 'yjs'), line: 2 },
      ],
    },
    // An acronym in capitals, split from the word after it.
    {
      code: 'const YJSDoc = 1;\nconst PEERList = 2;',
      options,
      errors: [
        { message: message('YJSDoc', 'yjs'), line: 1 },
        { message: message('PEERList', 'peer'), line: 2 },
      ],
    },
    // A digit ends a word, and a listed word of several words counts run together.
    {
      code: 'const peer2 = 1;\nconst clientid = 2;',
      options,
      errors: [
        { message: message('peer2', 'peer'), line: 1 },
        { message: message('clientid', 'clientId'), line: 2 },
      ],
    },
    // A private name, and a quoted key in a type, an object and a class.
    {
      code: [
        'function make() {',
        '  return class Room {',
        '    #peers = 0;',
        "    'awareness' = 1;",
        '  };',
        '}',
        "type Seen = { 'presence': number };",
        "const seen = { 'liveblocks': 1 };",
      ].join('\n'),
      options,
      errors: [
        { message: message('peers', 'peer'), line: 3 },
        { message: message('awareness', 'awareness'), line: 4 },
        { message: message('presence', 'presence'), line: 7 },
        { message: message('liveblocks', 'liveblocks'), line: 8 },
      ],
    },
    // A union's cases written as values: z.enum, z.literal and an `as const` array.
    {
      code: [
        "const status = z.enum(['online', 'disconnected']);",
        "const gone = z.literal('disconnected');",
        "const statuses = ['online', 'disconnected'] as const;",
      ].join('\n'),
      options,
      errors: [
        { message: message('disconnected', 'disconnected'), line: 1 },
        { message: message('disconnected', 'disconnected'), line: 2 },
        { message: message('disconnected', 'disconnected'), line: 3 },
      ],
    },
    // A literal type: the cases of a union, where a state's name lives.
    {
      code: "type Connection = { readonly status: 'connected' | 'disconnected' };",
      options,
      errors: [{ message: message('disconnected', 'disconnected'), line: 1 }],
    },
    {
      code: 'function read(snapshot: Snapshot) {\n  return snapshot.peers;\n}',
      options,
      errors: [{ message: message('peers', 'peer'), line: 2 }],
    },
  ],
});
