import fc from 'fast-check';
import { RuleTester } from 'oxlint/plugins-dev';
import { describe, it } from 'vitest';

import { byName } from './vi.ts';

// Random test files from a small grammar that knows what it writes: which lines the rule must
// report, and why. A file reaches Vitest's `vi` through one of the imports that keep its name, or
// as a global. Its lines use `vi` by name, hand it on as a value, or only look like it: a key, an
// enum member, a parameter that shadows it, a label, a string. Other imports of vitest rename `vi`
// or reach it another way, or are type-only or from another module. The code is only parsed.

// RuleTester reports through the test runner it's given. Run its cases in place, so a failing
// case throws inside the property and fast-check can shrink it.
function inPlace(_text: string, fn: () => void) {
  fn();
}
RuleTester.describe = inPlace;
RuleTester.it = inPlace;
const tester = new RuleTester({ languageOptions: { parserOptions: { lang: 'ts' } } });

/** What the rule must report on a line: nothing, an import of vi by another name, or vi as a value. */
type Verdict = 'none' | 'renamed' | 'aliased';

/** A line of code, written for its place in the file, and its verdict. */
type Line = { readonly code: (index: number) => string; readonly verdict: Verdict };

/** A line of `code`, with each `$i` in it replaced by its index, so its names are its own. */
function line(code: string, verdict: Verdict): Line {
  return { code: (index) => code.replaceAll('$i', String(index)), verdict };
}

/** The imports that give the file Vitest's `vi` under its own name, or none, for the global. */
const reach = fc.constantFrom(
  "import { vi } from 'vitest';",
  "import { describe, expect, it, vi } from 'vitest';",
  "import { vi as vi } from 'vitest';",
  "import { 'vi' as vi } from 'vitest';",
  "import { type Mock, vi } from 'vitest';",
  '',
);

/** Other imports: of vitest, which reach vi another way, and look-alikes the rule leaves alone. */
const otherImport = fc.constantFrom(
  line("import { vi as v$i } from 'vitest';", 'renamed'),
  line("import { 'vi' as v$i } from 'vitest';", 'renamed'),
  line("import { vitest } from 'vitest';", 'renamed'),
  line("import { vitest as t$i } from 'vitest';", 'renamed'),
  line("import * as vt$i from 'vitest';", 'renamed'),
  line("import vt$i from 'vitest';", 'renamed'),
  line("export * from 'vitest';", 'renamed'),
  line("export { vi as e$i } from 'vitest';", 'renamed'),
  line("import type { vi as V$i } from 'vitest';", 'none'),
  line("import type * as T$i from 'vitest';", 'none'),
  line("import { type vi as W$i } from 'vitest';", 'none'),
  line("export type { vi as X$i } from 'vitest';", 'none'),
  line("export type * from 'vitest';", 'none'),
  line("const m$i = await import('vitest');", 'renamed'),
  line("const n$i = await import('./other');", 'none'),
  line("export * from './other';", 'none'),
  line("export { helper as h$i } from './other';", 'none'),
  line("import { vi as o$i } from './other';", 'none'),
  line("import { vitest as config$i } from './vitest-config';", 'none'),
);

/** Lines that use `vi` by name, which the bans on its methods see. */
const byNameLine = fc.constantFrom(
  line('vi.fn();', 'none'),
  line("vi['useFakeTimers']();", 'none'),
  line('vi.fn().mockReturnValue(1);', 'none'),
  line('const mock$i = vi.fn();', 'none'),
  { code: (index: number) => `type T${index} = ReturnType<typeof vi.fn>;`, verdict: 'none' },
  { code: (index: number) => `type U${index} = typeof vi;`, verdict: 'none' },
);

/** Lines that hand `vi` on as a value, in each place a value can go. */
const valueLine = fc.constantFrom<Line>(
  { code: (index) => `const w${index} = vi;`, verdict: 'aliased' },
  { code: (index) => `let w${index}; w${index} = vi;`, verdict: 'aliased' },
  { code: (index) => `const t${index} = { w: vi };`, verdict: 'aliased' },
  { code: (index) => `const t${index} = { vi };`, verdict: 'aliased' },
  { code: (index) => `const { fn: f${index} } = vi;`, verdict: 'aliased' },
  { code: (index) => `class C${index} { w = vi; }`, verdict: 'aliased' },
  { code: (index) => `function g${index}() { return vi; }`, verdict: 'aliased' },
  { code: (index) => `const h${index} = () => vi;`, verdict: 'aliased' },
  line('use(vi);', 'aliased'),
  line('use(...[vi]);', 'aliased'),
  line('obj[vi];', 'aliased'),
  line('vi[name]();', 'aliased'),
  line('const pick$i = flag ? vi : other;', 'aliased'),
  line('other ?? vi;', 'aliased'),
);

/** Lines that only look like `vi`, which aren't Vitest's. */
const lookalikeLine = fc.constantFrom<Line>(
  { code: (index) => `const o${index} = { vi: 1 };`, verdict: 'none' },
  line('other.vi;', 'none'),
  line("other['vi'];", 'none'),
  { code: (index) => `class K${index} { vi = 1; vi2() { return this.vi; } }`, verdict: 'none' },
  { code: (index) => `type L${index} = { vi(): string };`, verdict: 'none' },
  { code: (index) => `abstract class M${index} { abstract vi(): string; }`, verdict: 'none' },
  { code: (index) => `enum E${index} { vi = 1 }`, verdict: 'none' },
  {
    code: (index) => `function p${index}(vi: number) { const w = vi; return w; }`,
    verdict: 'none',
  },
  { code: (index) => `const q${index} = (vi: number) => [vi];`, verdict: 'none' },
  line('vi: for (;;) break vi;', 'none'),
  line("const text$i = 'vi = vi';", 'none'),
  line('// const w = vi;', 'none'),
);

/** A test file, and the problems the rule must report in it, in source order. */
const testFile = fc
  .tuple(
    reach,
    fc.uniqueArray(otherImport, { maxLength: 3, selector: (each) => each.code(0) }),
    fc.array(fc.oneof(byNameLine, valueLine, lookalikeLine), { minLength: 1, maxLength: 6 }),
  )
  .map(([first, imports, body]) => {
    const lines = [...imports, ...body];
    const codes = lines.map((each, index) => each.code(index));
    const offset = first === '' ? 1 : 2;
    return {
      code: [...(first === '' ? [] : [first]), ...codes].join('\n'),
      errors: lines.flatMap((each, index) =>
        each.verdict === 'none' ? [] : [{ messageId: each.verdict, line: index + offset }],
      ),
    };
  });

describe('vi/by-name', () => {
  it('reports exactly the lines that reach vi by another name, wherever they stand', () => {
    fc.assert(
      fc.property(testFile, ({ code, errors }) => {
        tester.run(
          'by-name',
          byName,
          errors.length === 0
            ? { valid: [code], invalid: [] }
            : { valid: [], invalid: [{ code, errors }] },
        );
      }),
    );
  });
});
