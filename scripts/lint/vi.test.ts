import { RuleTester } from 'oxlint/plugins-dev';
import { describe, expect, it } from 'vitest';

import plugin, { byName } from './vi.ts';

// oxlint's RuleTester parses each case with oxlint's own parser, in this process, and runs the
// rule's visitors on it. It reports through the test runner it's given.
RuleTester.describe = describe;
RuleTester.it = it;
const tester = new RuleTester({ languageOptions: { parserOptions: { lang: 'tsx' } } });

describe('the vi plugin', () => {
  it('is named vi, so its rule is vi/by-name', () => {
    expect(plugin.meta.name).toBe('vi');
    expect(plugin.rules).toEqual({ 'by-name': byName });
  });
});

tester.run('by-name', byName, {
  valid: [
    // vi imported by its name, with vitest's other exports, and used as `vi.name`.
    "import { describe, expect, it, vi } from 'vitest';\nconst fetcher = vi.fn();",
    "import { vi } from 'vitest';\nvi.useFakeTimers();",
    "import { vi } from 'vitest';\nvi['useFakeTimers']();",
    "import { vi as vi } from 'vitest';\nvi.fn();",
    // A type, which reaches no value.
    "import { vi } from 'vitest';\ntype Mock = ReturnType<typeof vi.fn>;\ntype Vi = typeof vi;",
    'type Holder = { vi: number };',
    // Another object's property, or a key, named vi.
    'const page = { vi: 1 };\nexport const v = page.vi;',
    'class Lesson { vi = 1; vi2() { return this.vi; } }',
    // Another module's import named vitest or vi.
    "import { vitest } from './vitest-config';\nimport { vi } from './other';",
    // Anything else named vi, which isn't Vitest's: a method signature, an abstract method, an enum
    // member (vi is Vietnamese's locale code), a parameter, or a local that shadows the import.
    'type Locales = { vi(): string };',
    'abstract class Messages { abstract vi(): string; }',
    'enum Locale { vi = 1 }\nexport const v = Locale.vi;',
    'function label(vi: number) { return vi + 1; }',
    "import { vi } from 'vitest';\nfunction pick(vi: number) { const w = vi; return w; }",
    // A type-only import, which reaches no value.
    "import type { vi as V } from 'vitest';\nexport type Mock = V;",
    "import type * as T from 'vitest';\nexport type Mock = T.Mock;",
    "import { type vi as V, vi } from 'vitest';\nexport type Mock = V;\nvi.fn();",
    "export type { vi as V } from 'vitest';",
    "export type * from 'vitest';",
    // vi as a global, as Vitest's `globals` option gives it, used by name.
    'vi.useFakeTimers();',
    // Vitest's other exports, used as values, and exports from other modules.
    "import { describe, it, vi } from 'vitest';\ndescribe('a', () => { it('b', () => vi.fn()); });",
    "export * from './helpers';",
    "const helpers = await import('./helpers');",
    "export { helper } from './helpers';",
    'const a = 1;\nexport { a };',
  ],
  invalid: [
    // Round 2's bypasses: vi held in an object or a class field, used as a computed key, or
    // imported by a string name.
    {
      code: "import { vi } from 'vitest';\nconst t = { w: vi };\nt.w.useFakeTimers();",
      errors: [{ messageId: 'aliased', line: 2 }],
    },
    {
      code: "import { vi } from 'vitest';\nclass Tools { w = vi; }",
      errors: [{ messageId: 'aliased', line: 2 }],
    },
    {
      code: "import { vi } from 'vitest';\nconst obj = {};\nobj[vi];",
      errors: [{ messageId: 'aliased', line: 3 }],
    },
    {
      code: "import { 'vi' as v } from 'vitest';\nv.useFakeTimers();",
      errors: [{ messageId: 'renamed', line: 1 }],
    },
    // A computed key that isn't a string.
    {
      code: "import { vi } from 'vitest';\nvi[0];",
      errors: [{ messageId: 'aliased', line: 2 }],
    },
    // vi as a global, handed on as a value.
    {
      code: 'const w = vi;\nw.useFakeTimers();',
      errors: [{ messageId: 'aliased', line: 1 }],
    },
    // A renamed import, vitest's `vitest` export, and a namespace or default import of vitest.
    {
      code: "import { vi as v } from 'vitest';\nv.useFakeTimers();",
      errors: [{ messageId: 'renamed', line: 1 }],
    },
    {
      code: "import { vitest } from 'vitest';\nvitest.useFakeTimers();",
      errors: [{ messageId: 'renamed', line: 1 }],
    },
    {
      code: "import { vitest as v } from 'vitest';",
      errors: [{ messageId: 'renamed', line: 1 }],
    },
    {
      code: "import * as vt from 'vitest';\nvt.vi.useFakeTimers();",
      errors: [{ messageId: 'renamed', line: 1 }],
    },
    {
      code: "import vt from 'vitest';",
      errors: [{ messageId: 'renamed', line: 1 }],
    },
    {
      code: "const vt = await import('vitest');",
      errors: [{ messageId: 'renamed', line: 1 }],
    },
    {
      code: "export { vi as v } from 'vitest';",
      errors: [{ messageId: 'renamed', line: 1 }],
    },
    {
      code: "export * from 'vitest';",
      errors: [{ messageId: 'renamed', line: 1 }],
    },
    // vi as a value of its own, which another name can then hold.
    {
      code: "import { vi } from 'vitest';\nconst w = vi;\nw.useFakeTimers();",
      errors: [{ messageId: 'aliased', line: 2 }],
    },
    {
      code: "import { vi } from 'vitest';\nlet w;\nw = vi;",
      errors: [{ messageId: 'aliased', line: 3 }],
    },
    {
      code: "import { vi } from 'vitest';\nexport const tools = { vi };",
      errors: [{ messageId: 'aliased', line: 2 }],
    },
    {
      code: "import { vi } from 'vitest';\nuse(vi);",
      errors: [{ messageId: 'aliased', line: 2 }],
    },
    {
      code: "import { vi } from 'vitest';\nexport { vi };",
      errors: [{ messageId: 'aliased', line: 2 }],
    },
    {
      code: "import { vi } from 'vitest';\nconst name = 'useFakeTimers';\nvi[name]();",
      errors: [{ messageId: 'aliased', line: 3 }],
    },
  ],
});

// vi as a global that the linter's config declares, as oxlint's `globals` or a `vitest` env would:
// references resolve to the global scope's variable instead of staying unresolved.
const withGlobals = new RuleTester({
  languageOptions: { parserOptions: { lang: 'tsx' }, globals: { vi: 'readonly' } },
});

withGlobals.run('by-name, with vi as a configured global', byName, {
  valid: ['vi.useFakeTimers();', "vi['fn']();", 'function label(vi: number) { return vi; }'],
  invalid: [
    { code: 'const w = vi;\nw.useFakeTimers();', errors: [{ messageId: 'aliased', line: 1 }] },
    { code: 'use(vi);', errors: [{ messageId: 'aliased', line: 1 }] },
  ],
});

// A script's own top-level `var vi` lives in the global scope too, but it's defined in the file,
// so it isn't Vitest's.
const script = new RuleTester({
  languageOptions: { sourceType: 'script', parserOptions: { lang: 'js' } },
});

script.run('by-name, in a script that declares its own vi', byName, {
  valid: ['var vi = { fn() {} };\nuse(vi);'],
  invalid: [],
});
