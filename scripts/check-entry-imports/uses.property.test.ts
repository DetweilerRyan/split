import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { readTemporalUses } from './uses.ts';

/** A line's code, given a number to name what it declares, and whether it reads `Temporal`. */
type Line = { readonly code: (n: number) => string; readonly reads: boolean };

/** How code may read `Temporal`: the global, a property of the global object, or a value. */
const read = fc
  .constantFrom(
    (n: number) => `const v${n} = Temporal.Now.instant();`,
    (n: number) => `const v${n} = globalThis.Temporal;`,
    (n: number) => `const v${n} = globalThis['Temporal'];`,
    (n: number) => `const v${n} = window[\`Temporal\`];`,
    (n: number) => `const v${n} = { Temporal };`,
    (n: number) => `const { Temporal: v${n} } = globalThis;`,
    (n: number) => `const { ['Temporal']: v${n} } = globalThis;`,
    (n: number) => `const v${n} = globalThis[('Temporal')];`,
    (n: number) => `const v${n} = globalThis['Temporal' as const];`,
    (n: number) => `const v${n} = globalThis['Temporal' satisfies string];`,
    (n: number) => `const v${n} = globalThis['Temporal'!];`,
    (n: number) => `const v${n} = (Temporal as unknown) satisfies unknown;`,
    (n: number) => `const v${n} = Temporal!;`,
    (n: number) => `const v${n} = <Temporal.Clock />;`,
    (n: number) => `function f${n}(at = Temporal.Now) { return at; }`,
  )
  .map((code): Line => ({ code, reads: true }));

/** Code that names `Temporal` without reading it: in a comment, a string or a type, or as a key. */
const lookAlike = fc
  .constantFrom(
    (n: number) => `/* Temporal.Now ${n} */`,
    (n: number) => `const v${n} = 'Temporal';`,
    (n: number) => `const v${n} = 'Temporal' in globalThis;`,
    (n: number) => `const v${n} = typeof Temporal;`,
    (n: number) => `const v${n}: Temporal.Instant | null = null;`,
    (n: number) => `type T${n} = Temporal.Instant;`,
    (n: number) => `interface I${n} { at: Temporal.Instant }`,
    (n: number) => `function f${n}(): Temporal.Instant | null { return null; }`,
    (n: number) => `const v${n} = new Set<Temporal.Instant>();`,
    (n: number) => `const v${n} = { Temporal: 1 };`,
    (n: number) => `class C${n} { Temporal() { return 1; } }`,
    (n: number) => `const v${n} = <time Temporal="1" />;`,
  )
  .map((code): Line => ({ code, reads: false }));

/** Where a line's code sits: at the module's top, exported or not, or in a function or a block. */
const place = fc.constantFrom(
  (code: string) => code,
  (code: string) => (code.startsWith('/*') ? code : `export ${code}`),
  (code: string, n: number) => `function g${n}() { ${code} }`,
  (code: string) => `{ ${code} }`,
);

describe('readTemporalUses', () => {
  it('reports the line of each read of Temporal, wherever it sits, and of nothing else', () => {
    fc.assert(
      fc.property(
        fc.array(fc.tuple(fc.oneof(read, lookAlike), place), { maxLength: 8 }),
        (lines) => {
          const source = [
            "'use client';",
            ...lines.map(([{ code }, at], index) => at(code(index), index)),
          ].join('\n');

          expect(readTemporalUses('app/page.tsx', source)).toEqual(
            lines.flatMap(([{ reads }], index) => (reads ? [index + 2] : [])),
          );
        },
      ),
      {
        examples: [
          // Found by a local run on #302.
          [
            [
              [
                { code: (n: number) => `const v${n} = globalThis[('Temporal')];`, reads: true },
                (code: string) => code,
              ],
            ],
          ],
          // Found by a local run on #302.
          [
            [
              [
                { code: (n: number) => `const { ['Temporal']: v${n} } = globalThis;`, reads: true },
                (code: string) => code,
              ],
            ],
          ],
        ],
      },
    );
  });
});
