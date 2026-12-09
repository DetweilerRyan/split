import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { readLoaders } from './parse.ts';

/**
 * How RoomApp gets the function its loader awaits, as module-level code: the import from
 * src/polyfills/temporal.ts, or a dodge that names something else loadTemporalPolyfill.
 */
type Install = {
  readonly module: string;
  readonly awaited: string;
  readonly params: string;
  readonly real: boolean;
};

/** The import from src/polyfills/temporal.ts, by any path that names it, under any name. */
const realInstall = fc
  .record({
    path: fc.constantFrom(
      '@/polyfills/temporal',
      '@/polyfills/temporal.ts',
      '../src/polyfills/temporal',
      './../src/polyfills/temporal',
    ),
    name: fc.constantFrom('loadTemporalPolyfill', 'install'),
  })
  .map(({ path, name }): Install => ({
    module:
      name === 'loadTemporalPolyfill'
        ? `import { loadTemporalPolyfill } from '${path}';`
        : `import { loadTemporalPolyfill as ${name} } from '${path}';`,
    awaited: `await ${name}();`,
    params: '',
    real: true,
  }));

/** A loader's await that doesn't install the polyfill, though it looks as if it might. */
const fakeInstall = fc
  .constantFrom(
    ['async function loadTemporalPolyfill() {}', 'await loadTemporalPolyfill();', ''],
    [
      "import { loadTemporalPolyfill } from './polyfills/temporal';",
      'await loadTemporalPolyfill();',
      '',
    ],
    [
      "import { loadTemporalPolyfill } from '@/polyfills/temporal/other';",
      'await loadTemporalPolyfill();',
      '',
    ],
    [
      "import type { loadTemporalPolyfill } from '@/polyfills/temporal';",
      'await loadTemporalPolyfill();',
      '',
    ],
    [
      "import { other as loadTemporalPolyfill } from '@/polyfills/temporal';",
      'await loadTemporalPolyfill();',
      '',
    ],
    [
      "import { loadTemporalPolyfill } from '@/polyfills/temporal';",
      'await loadTemporalPolyfill({});',
      '',
    ],
    [
      "import { loadTemporalPolyfill } from '@/polyfills/temporal';",
      'void loadTemporalPolyfill();',
      '',
    ],
    [
      "import { loadTemporalPolyfill } from '@/polyfills/temporal';",
      'await (loadTemporalPolyfill)();',
      '',
    ],
    [
      "import { loadTemporalPolyfill } from '@/polyfills/temporal';",
      'await loadTemporalPolyfill();',
      'loadTemporalPolyfill',
    ],
    [
      "import { loadTemporalPolyfill } from '@/polyfills/temporal';",
      'const loadTemporalPolyfill = async () => {}; await loadTemporalPolyfill();',
      '',
    ],
  )
  .map(([module, awaited, params]): Install => ({ module, awaited, params, real: false }));

/** Where the loader's `import()` sits, and whether that runs only after the await. */
type Placement = { readonly before: string; readonly after: string; readonly late: boolean };

const placement = fc.constantFrom<Placement>(
  { before: '', after: "return import('./a');", late: true },
  { before: '', after: "const load = () => import('./a'); return load();", late: true },
  { before: '', after: "if (ready) { return import('./a'); } return null;", late: true },
  { before: "const a = import('./a');", after: 'return a;', late: false },
  { before: '', after: "return early(); function early() { return import('./a'); }", late: false },
  { before: "if (ready) return import('./a');", after: 'return null;', late: false },
);

/** Code with nothing to do with the polyfill, before or after the await. */
const filler = fc.constantFrom('', 'const ready = true;', 'console.log(ready);');

describe('readLoaders', () => {
  it('passes a loader only when it awaits the real install, then imports after it', () => {
    fc.assert(
      fc.property(
        fc.oneof(realInstall, fakeInstall),
        placement,
        filler,
        filler,
        (install, { before, after, late }, first, last) => {
          const source = [
            "import dynamic from 'next/dynamic';",
            'const ready = true;',
            install.module,
            `export const A = dynamic(async (${install.params}) => {`,
            `  ${first} ${before}`,
            `  ${install.awaited}`,
            `  ${last} ${after}`,
            '});',
          ].join('\n');

          expect(readLoaders('app/RoomApp.tsx', source)).toEqual({
            count: 1,
            unguarded: install.real && late ? [] : [4],
            temporal: [],
            early: [],
          });
        },
      ),
    );
  });
});
