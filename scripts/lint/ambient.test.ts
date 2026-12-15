import { RuleTester } from 'oxlint/plugins-dev';
import { describe, expect, it } from 'vitest';

import plugin, { noGlobalDeclarations } from './ambient.ts';

// oxlint's RuleTester parses each case with oxlint's own parser, in this process, and runs the
// rule's visitors on it. It reports through the test runner it's given.
RuleTester.describe = describe;
RuleTester.it = it;
const tester = new RuleTester({ languageOptions: { parserOptions: { lang: 'ts' } } });

/** One of the rule's problems, on `line`. */
function global(line = 1) {
  return { messageId: 'global', line };
}

/** The rule's problem for a script-style declaration file. */
const script = { messageId: 'script', line: 1 };

describe('the ambient plugin', () => {
  it('is named ambient, so its rule is ambient/no-global-declarations', () => {
    expect(plugin.meta.name).toBe('ambient');
    expect(plugin.rules).toEqual({ 'no-global-declarations': noGlobalDeclarations });
  });
});

tester.run('no-global-declarations', noGlobalDeclarations, {
  valid: [
    // A type a module exports, which a file must import to use.
    "import type { K } from '@/sync/store';\nexport type SyncK = K;",
    'export type Row = { readonly name: string };',
    // A namespace named by an identifier, which typescript/no-namespace refuses instead.
    'namespace Shapes { export type Box = number; }',
    'declare namespace Shapes { type Box = number; }',
    'module Shapes { export type Box = number; }',
    // A dotted namespace name, whose id is neither an identifier nor a string.
    'namespace A.B { export type C = number; }',
    // A declaration file that is a module, by an export, an import or `import x = require()`.
    { code: 'export {};\ninterface Leak { readonly name: string }', filename: 'types.d.ts' },
    { code: "import type { K } from './k';\nexport type Leak = K;", filename: 'types.d.ts' },
    { code: 'export = Shapes;\ndeclare const Shapes: number;', filename: 'types.d.ts' },
    {
      code: "import Shapes = require('./shapes');\ntype Box = Shapes.Box;",
      filename: 'types.d.ts',
    },
    // An empty declaration file declares nothing.
    { code: '', filename: 'empty.d.ts' },
    { code: '// Nothing yet.\n', filename: 'empty.d.ts' },
    // A script-style `.ts` file, which `moduleDetection: "force"` makes a module.
    { code: 'interface Leak { readonly name: string }', filename: 'leak.ts' },
    { code: 'interface Leak { readonly name: string }', filename: 'leak.d.tsx' },
    { code: 'const leak = 1;', filename: 'leak.d.js' },
    { code: 'interface Leak { readonly name: string }', filename: 'leakd.ts' },
    { code: 'interface Leak { readonly name: string }', filename: 'leak.d.css.tsx' },
    { code: 'interface Leak { readonly name: string }', filename: 'leak.d.a.b.ts' },
    // A top-level declaration, which needs no block.
    'declare const version: string;',
    // A string that only mentions the forms.
    'export const help = \'declare global { } and declare module "x" { }\';',
  ],
  invalid: [
    // The fourth review's route: an exempt file publishing a type from src/sync/ to every file.
    {
      code: "import type { K } from '@/sync/store';\ndeclare global {\n  type SyncK = K;\n}\nexport {};",
      errors: [global(2)],
    },
    // A1: a script-style file importing inside a module declaration, and publishing globally.
    {
      code: "declare module 'x' {\n  import type { K } from '@/sync/store';\n  global {\n    type SyncK = K;\n  }\n}",
      errors: [global(1), global(3)],
    },
    // An augmentation of a package, which can hand a type on through the package's own API.
    {
      code: "export {};\ndeclare module 'vitest' {\n  interface ProvidedContext { readonly url: string }\n}",
      errors: [global(2)],
    },
    { code: 'declare module "x";', errors: [global()] },
    {
      code: "declare module 'x/*' { const value: string; export default value; }",
      errors: [global()],
    },
    // A UMD global: the module's exports, as a namespace every file sees.
    {
      code: "export type { RoomProvider } from '@/sync/yjsProvider';\nexport as namespace SyncNS;",
      errors: [global(2)],
    },
    // A script-style declaration file, whose every declaration is global.
    { code: 'interface Leak { readonly name: string }', filename: 'leak.d.ts', errors: [script] },
    { code: 'declare const version: string;', filename: 'app/types/leak.d.ts', errors: [script] },
    // Every declaration file name TypeScript knows, which it keeps global just the same.
    { code: 'type Leak = string;', filename: 'leak.d.mts', errors: [script] },
    { code: 'type Leak = string;', filename: 'leak.d.cts', errors: [script] },
    { code: 'type Leak = string;', filename: 'styles.d.css.ts', errors: [script] },
    { code: 'type Leak = string;', filename: 'data.d.json.mts', errors: [script] },
    // `import x = A.B` only names a namespace, so the file stays global.
    { code: 'import Box = Shapes.Box;\ntype Leak = Box;', filename: 'leak.d.ts', errors: [script] },
    // Nested in a namespace, or with no `declare` where the parser allows it.
    { code: 'declare namespace Shapes { global { type Box = number; } }', errors: [global()] },
  ],
});
