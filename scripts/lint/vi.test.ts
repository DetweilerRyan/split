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
  ],
  invalid: [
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
