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
    // Nested in a namespace, or with no `declare` where the parser allows it.
    { code: 'declare namespace Shapes { global { type Box = number; } }', errors: [global()] },
  ],
});
