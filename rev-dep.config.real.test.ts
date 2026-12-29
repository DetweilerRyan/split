import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it, onTestFinished } from 'vitest';

// The rules in .rev-dep.config.jsonc, which docs/engineering/dependency-direction.md describes. If a
// rule is dropped or its pattern stops matching, the rest of the suite still passes, so this runs the
// real rev-dep with the real config on throwaway files laid out like the repository.
const config = fileURLToPath(new URL('./.rev-dep.config.jsonc', import.meta.url));
const revDep = fileURLToPath(new URL('./node_modules/.bin/rev-dep', import.meta.url));

const keep = 'export const k = 1;\n';

/** A Fontsource package's face, which only app/packagedFonts.ts may import (#434). */
const face = '@fontsource/fraunces/600-italic.css';

/**
 * Names that only look like one of the app's roots: the wrong folder, a prefix, a plural or another
 * extension. Each must count as code below a root.
 */
const rootLookalikes = [
  'app/x/pages.tsx',
  'app/x/mypage.tsx',
  'src/x/page.tsx',
  'app/x/mylayout.tsx',
  'src/x/layout.tsx',
  'app/x/route.tsx',
  'app/x/myroute.ts',
  'src/x/route.ts',
  'src/x/X.root.tsx',
] as const;

/** Source for `importer` that imports and re-exports `target`, a path from the root. */
function importing(importer: string, target: string): string {
  const path = posix.relative(posix.dirname(importer), target);
  return `export * from '${path.startsWith('.') ? path : `./${path}`}';\n`;
}

/**
 * One file in each folder a rule covers. rev-dep fails a rule whose pattern matches no files, so a
 * throwaway project needs them all to pass.
 */
const ruled: Readonly<Record<string, string>> = {
  'scripts/oxcrap/keep.ts': keep,
  'src/domain/keep.ts': keep,
  'src/utils/keep.ts': keep,
  'src/services/keep.ts': keep,
  'src/sync/keep.ts': keep,
  'convex/keep.ts': keep,
  'app/api/_keep/keep.ts': keep,
  'app/keep/route.ts': keep,
  'app/keep/page.tsx': keep,
  'app/keep/layout.tsx': keep,
  'app/keep.root.tsx': keep,
  'app/keep.slots.tsx': keep,
  'app/keep.setup.ts': keep,
  'app/keep.global-setup.ts': keep,
  'src/keep.testing.ts': keep,
  'src/keep.motion.testing.ts': keep,
  'src/keep.motion.browser.test.ts': keep,
  'src/keep.test.ts': keep,
  'app/keep.stories.tsx': keep,
  'e2e/keep.ts': keep,
  'test-environment/keep.ts': keep,
  'playwright.config.ts': keep,
  // rev-dep fails a denied module no file imports, so it imports the package `check` installs.
  'app/packagedFonts.ts': `import '${face}';\nexport const o = 1;\n`,
};

/**
 * The ruled folders, and one file in each other folder a rule's `allow` could be widened to. A
 * widened glob then matches files, so the boundary tests below fail on the import they let through,
 * not on rev-dep's check for a glob that matches nothing.
 */
const layout: Readonly<Record<string, string>> = {
  ...ruled,
  'scripts/keep.ts': keep,
  'src/keep.ts': keep,
  'src/env.ts': keep,
  'src/components/keep.ts': keep,
  'src/hooks/keep.ts': keep,
  'src/data/keep.ts': keep,
  'src/polyfills/keep.ts': keep,
  'app/keep.ts': keep,
};

/** A throwaway project holding the real config, the app's `@/` alias, `base` and `files`. */
function check(files: Readonly<Record<string, string>>, base = layout) {
  const cwd = mkdtempSync(join(tmpdir(), 'splitsmart-rev-dep-'));
  onTestFinished(() => rmSync(cwd, { recursive: true }));
  copyFileSync(config, join(cwd, '.rev-dep.config.jsonc'));
  const project = {
    // rev-dep resolves an npm package only when package.json declares it, as the real one does.
    'package.json': JSON.stringify({
      name: 'project',
      type: 'module',
      devDependencies: { 'oxc-parser': '0.157.0', '@fontsource/fraunces': '5.3.0' },
    }),
    'tsconfig.json': JSON.stringify({ compilerOptions: { paths: { '@/*': ['./src/*'] } } }),
    'node_modules/@fontsource/fraunces/package.json': JSON.stringify({
      name: '@fontsource/fraunces',
      version: '5.3.0',
    }),
    'node_modules/@fontsource/fraunces/600-italic.css': '',
    ...base,
    ...files,
  };
  for (const [path, content] of Object.entries(project)) {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), content);
  }
  // The same options `npm run lint` passes.
  const result = spawnSync(
    revDep,
    [
      'config',
      'run',
      '--list-all-issues',
      '--lint-config-rules',
      'orphan-file-globs,orphan-module-globs,overlapping-globs',
    ],
    {
      cwd,
      encoding: 'utf8',
      env: { ...process.env, NO_COLOR: '1' },
    },
  );
  return { status: result.status, output: result.stdout + result.stderr };
}

/** A module that a layer's rule refuses or allows, by its path from the root without `.ts`. */
function target(path: string) {
  return { [`${path}.ts`]: 'export const o = 1;\nexport type O = number;\n' };
}

/** A module at each of `paths`, as `target` writes one. */
function targets(paths: readonly string[]): Readonly<Record<string, string>> {
  return Object.fromEntries(paths.flatMap((path) => Object.entries(target(path))));
}

/**
 * Each way a file in `src/<layer>/` could import `src/<outside>.ts`, keyed by the importing file:
 * a parent folder, type-only, a re-export, a dynamic `import()`, the `@/` alias, and a path that
 * goes back up through a folder.
 */
function waysOut(layer: string, outside: string) {
  return {
    [`src/${layer}/parent.ts`]: `import { o } from '../${outside}.ts';\nexport const a = o;\n`,
    [`src/${layer}/typeonly.ts`]: `import type { O } from '../${outside}.ts';\nexport type T = O;\n`,
    [`src/${layer}/reexport.ts`]: `export { o } from '../${outside}.ts';\n`,
    [`src/${layer}/dynamic.ts`]: `export function load() {\n  return import('../${outside}.ts');\n}\n`,
    [`src/${layer}/alias.ts`]: `import { o } from '@/${outside}';\nexport const c = o;\n`,
    [`src/${layer}/a/b/deep.ts`]: `import { o } from '../b/../../../${outside}.ts';\nexport const d = o;\n`,
  };
}

/** Imports from `src/<layer>/` of each of `targets`, by path from the root, one file each. */
function importsOf(layer: string, targets: readonly string[]) {
  return Object.fromEntries(
    targets.map((path, index) => [
      `src/${layer}/imports${index}.ts`,
      `import { o } from '../../${path}.ts';\nexport const i${index} = o;\n`,
    ]),
  );
}

describe('.rev-dep.config.jsonc', () => {
  it('fails each way scripts/oxcrap/ could import from outside itself', () => {
    const { status, output } = check({
      'src/x.ts': 'export const x = 1;\n',
      'scripts/shared.ts': 'export const s = 1;\n',
      'scripts/oxcrap/parent.ts': "import { s } from '../shared.ts';\nexport const a = s;\n",
      'scripts/oxcrap/typeonly.ts':
        "import type { X } from '../../src/x.ts';\nexport type T = X;\n",
      'scripts/oxcrap/reexport.ts': "export { s } from '../shared.ts';\n",
      'scripts/oxcrap/dynamic.ts': "export const load = () => import('../shared.ts');\n",
      'scripts/oxcrap/alias.ts': "import { x } from '@/x';\nexport const c = x;\n",
      'scripts/oxcrap/features/steps/deep.ts':
        "import { x } from '../screenplay/../../../../src/x.ts';\nexport const d = x;\n",
    });

    expect(status).toBe(1);
    for (const [file, target] of [
      ['parent', 'scripts/shared.ts'],
      ['typeonly', 'src/x.ts'],
      ['reexport', 'scripts/shared.ts'],
      ['dynamic', 'scripts/shared.ts'],
      ['alias', 'src/x.ts'],
      ['features/steps/deep', 'src/x.ts'],
    ]) {
      expect(output).toContain(`scripts/oxcrap/${file}.ts -> ${target} (NOT ALLOWED)`);
    }
    expect(output).toContain('Module Boundary Issues (6)');
  });

  it('fails an import it can’t resolve, which the rule couldn’t check', () => {
    const cwd = mkdtempSync(join(tmpdir(), 'splitsmart-rev-dep-outside-'));
    onTestFinished(() => rmSync(cwd, { recursive: true }));
    writeFileSync(join(cwd, 'x.ts'), 'export const x = 1;\n');
    const { status, output } = check({
      'scripts/oxcrap/absolute.ts': `import { x } from '${join(cwd, 'x.ts')}';\nexport const a = x;\n`,
      'scripts/oxcrap/computed.ts': 'export const load = (path: string) => import(path);\n',
    });

    expect(status).toBe(1);
    expect(output).toContain('Unresolved Imports (2)');
    expect(output).toContain('scripts/oxcrap/absolute.ts');
    expect(output).toContain('scripts/oxcrap/computed.ts');
  });

  it('lets scripts/oxcrap/ import its own files, from any of its folders, and Node and npm', () => {
    const { status, output } = check({
      'node_modules/oxc-parser/package.json': JSON.stringify({ name: 'oxc-parser', main: 'x.js' }),
      'node_modules/oxc-parser/x.js': 'export const parseSync = 1;\n',
      'scripts/oxcrap/allow.ts': 'export const b = 1;\n',
      'scripts/oxcrap/features/screenplay/actor.ts': 'export const c = 1;\n',
      'scripts/oxcrap/features/steps/x.steps.ts':
        "import { c } from '../screenplay/actor.ts';\nimport { b } from '../../allow.ts';\nimport { readFileSync } from 'node:fs';\nimport { parseSync } from 'oxc-parser';\nexport const all = [b, c, readFileSync, parseSync];\n",
    });

    expect(output).toContain('All checks passed!');
    expect(status).toBe(0);
  });

  /**
   * The other ruled files a ruled file's rule also matches: a motion helper is a test helper, and a
   * motion test a test. Each goes with it, so its rule has no file left to match.
   */
  const alsoMatched: Readonly<Record<string, readonly string[]>> = {
    'src/keep.testing.ts': ['src/keep.motion.testing.ts'],
    'src/keep.test.ts': ['src/keep.motion.browser.test.ts'],
  };

  it.each(Object.keys(ruled))(
    'fails when no file matches %s’s rule, so it can’t quietly stop applying',
    (path) => {
      const gone = new Set([path, ...(alsoMatched[path] ?? [])]);
      const rest = Object.fromEntries(Object.entries(layout).filter(([key]) => !gone.has(key)));
      const { status, output } = check({ 'scripts/other.ts': keep }, rest);

      expect(status).toBe(1);
      expect(output).toContain('Config lint:');
      expect(output).not.toContain('Config lint: no issues');
    },
  );

  it('fails a function in convex/ that imports anything but convex/, src/domain/ and src/utils/', () => {
    const outside = [
      'app/r/page',
      'src/components/Button',
      'src/hooks/useThing',
      'src/services/api',
      'src/sync/store',
      'scripts/tool',
      'e2e/steps',
    ];
    const { status, output } = check({
      ...targets(outside),
      ...Object.fromEntries(
        outside.map((path, index) => [
          `convex/model/imports${index}.ts`,
          `import { o } from '../../${path}.ts';\nexport const i${index} = o;\n`,
        ]),
      ),
      'convex/typeonly.ts': "import type { O } from '@/components/Button';\nexport type T = O;\n",
      'convex/reexport.ts': "export { o } from '../src/services/api.ts';\n",
    });

    expect(status).toBe(1);
    for (const [index, path] of outside.entries()) {
      expect(output).toContain(`convex/model/imports${index}.ts -> ${path}.ts (NOT ALLOWED)`);
    }
    expect(output).toContain('convex/typeonly.ts -> src/components/Button.ts (NOT ALLOWED)');
    expect(output).toContain('convex/reexport.ts -> src/services/api.ts (NOT ALLOWED)');
  });

  it('lets the app, a route and a function use the code generated in convex/_generated/', () => {
    const { status } = check({
      'convex/_generated/api.ts':
        "import type * as rooms from '../rooms.ts';\nexport const api = {} as { rooms: typeof rooms };\n",
      'convex/_generated/server.ts': 'export const query = 1;\n',
      'convex/rooms.ts':
        "import { query } from './_generated/server.ts';\nexport const get = query;\n",
      'app/r/view.root.tsx':
        "import { api } from '../../convex/_generated/api.ts';\nexport const a = api;\n",
      'app/r/_view/list.tsx':
        "import { api } from '../../../convex/_generated/api.ts';\nexport const b = api;\n",
      'app/api/rooms/route.ts':
        "import { api } from '../../../convex/_generated/api.ts';\nexport const c = api;\n",
    });

    expect(status).toBe(0);
  });

  it('lets convex/ import its own files, src/domain/ and src/utils/', () => {
    const { status } = check({
      ...targets(['src/domain/room', 'src/utils/text']),
      'convex/model/merge.ts': 'export const m = 1;\n',
      'convex/rooms.ts':
        "import { o } from '../src/domain/room.ts';\nimport { o as q } from '@/utils/text';\nimport { m } from './model/merge.ts';\nexport const all = [o, q, m];\n",
    });

    expect(status).toBe(0);
  });

  it('leaves files outside the ruled folders free to import from anywhere', () => {
    const { status } = check({
      ...target('src/x'),
      'scripts/other.ts': "import { x } from '../src/x.ts';\nexport const o = x;\n",
      'e2e/steps.ts':
        "import { k } from '../src/sync/keep.ts';\nimport { o } from '../src/services/api.ts';\nexport const v = [k, o];\n",
      ...target('src/services/api'),
    });

    expect(status).toBe(0);
  });

  // Server-only code beside its route, from the owner's decision on #239. Every importer outside
  // app/api/ is refused, in each way in, including from a look-alike folder; app/api/ may import
  // its own files from any of its folders.
  describe('app/api/', () => {
    const server = 'app/api/mcp/_mcp-route/rooms';

    it('fails each way a file outside it could import it', () => {
      const importers = {
        'app/r/parent.ts': `import { o } from '../../${server}.ts';\nexport const a = o;\n`,
        'app/r/typeonly.ts': `import type { O } from '../../${server}.ts';\nexport type T = O;\n`,
        'app/r/reexport.ts': `export { o } from '../../${server}.ts';\n`,
        'app/r/dynamic.ts': `export function load() {\n  return import('../../${server}.ts');\n}\n`,
        'app/r/a/b/deep.ts': `import { o } from '../b/../../../../${server}.ts';\nexport const d = o;\n`,
        'app/apis/lookalike.ts': `import { o } from '../../${server}.ts';\nexport const l = o;\n`,
        'src/components/view.ts': `import { o } from '../../${server}.ts';\nexport const v = o;\n`,
        'scripts/tool.ts': `import { o } from '../${server}.ts';\nexport const t = o;\n`,
      };
      const { status, output } = check({ ...target(server), ...importers });

      expect(output).toContain('Config lint: no issues');
      for (const importer of Object.keys(importers)) {
        expect(output).toContain(`    ${importer}\n     ➞ ${server}.ts`);
      }
      expect(output).toContain(
        `Restricted Direct Importers Issues (${Object.keys(importers).length})`,
      );
      expect(status).toBe(1);
    });

    it('lets app/api/ import its own files, from any of its folders', () => {
      const { status, output } = check({
        ...target(server),
        'app/api/mcp/route.ts': "import { o } from './_mcp-route/rooms.ts';\nexport const r = o;\n",
        'app/api/other/route.ts':
          "import { o } from '../mcp/_mcp-route/rooms.ts';\nexport const s = o;\n",
      });

      expect(output).toContain('All checks passed!');
      expect(status).toBe(0);
    });
  });

  // oxCrap stays a tool of its own, from the owner's decision on #368. Every importer outside
  // scripts/oxcrap/ is refused, in each way in, from each folder, from a test and from a look-alike
  // folder. The `@/` alias maps only to src/, so it can't reach oxCrap. oxCrap importing its own
  // files is allowed by the oxCrap test above.
  describe('scripts/oxcrap/ importers', () => {
    const tool = 'scripts/oxcrap/features/screenplay/actor';

    it('fails each way a file outside it could import it', () => {
      const importers = {
        'root.config.ts': `import { o } from './${tool}.ts';\nexport const r = o;\n`,
        'scripts/parent.ts': `import { o } from './oxcrap/features/screenplay/actor.ts';\nexport const a = o;\n`,
        'scripts/typeonly.ts': `import type { O } from '../${tool}.ts';\nexport type T = O;\n`,
        'scripts/reexport.ts': `export { o } from '../${tool}.ts';\n`,
        'scripts/dynamic.ts': `export function load() {\n  return import('../${tool}.ts');\n}\n`,
        'scripts/a/b/deep.ts': `import { o } from '../b/../../../${tool}.ts';\nexport const d = o;\n`,
        'scripts/oxcrapx/lookalike.ts': `import { o } from '../../${tool}.ts';\nexport const l = o;\n`,
        'e2e/screenplay/actor.ts': `import { o } from '../../${tool}.ts';\nexport const e = o;\n`,
        'e2e/x.test.ts': `import { o } from '../${tool}.ts';\nexport const t = o;\n`,
        'src/components/view.ts': `import { o } from '../../${tool}.ts';\nexport const v = o;\n`,
        'app/page.ts': `import { o } from '../${tool}.ts';\nexport const p = o;\n`,
      };
      const { status, output } = check({ ...target(tool), ...importers });

      expect(output).toContain('Config lint: no issues');
      for (const importer of Object.keys(importers)) {
        expect(output).toContain(`    ${importer}\n     ➞ ${tool}.ts`);
      }
      expect(output).toContain(
        `Restricted Direct Importers Issues (${Object.keys(importers).length})`,
      );
      expect(status).toBe(1);
    });
  });

  // The end-to-end suite's own folder, and the services the test suites run against, from the
  // owner's decision on #431. Each refuses every other importer, in each way in, from each folder,
  // from a test, a setup file, a playwright.config.ts below the root and a look-alike folder. No
  // alias maps to either folder.
  describe('e2e/ and test-environment/ importers', () => {
    /** Each way a file outside `path`'s folder could import it, keyed by the importer. */
    function waysIn(path: string) {
      return {
        'app/r/parent.ts': `import { o } from '../../${path}.ts';\nexport const a = o;\n`,
        'app/r/typeonly.ts': `import type { O } from '../../${path}.ts';\nexport type T = O;\n`,
        'app/r/reexport.ts': `export { o } from '../../${path}.ts';\n`,
        'app/r/dynamic.ts': `export function load() {\n  return import('../../${path}.ts');\n}\n`,
        'app/r/a/b/deep.ts': `import { o } from '../b/../../../../${path}.ts';\nexport const d = o;\n`,
        'app/x.service.test.ts': `import { o } from '../${path}.ts';\nexport const t = o;\n`,
        'src/components/view.ts': `import { o } from '../../${path}.ts';\nexport const v = o;\n`,
        'app/playwright.config.ts': `import { o } from '../${path}.ts';\nexport const p = o;\n`,
        'vitest.config.ts': `import { o } from './${path}.ts';\nexport const c = o;\n`,
      };
    }

    /** Asserts that `files` fail on each of `importers`, with each importer's import of `landing`. */
    function expectRefused(
      files: Readonly<Record<string, string>>,
      importers: readonly string[],
      landing: string,
    ) {
      const { status, output } = check(files);

      expect(output).toContain('Config lint: no issues');
      for (const importer of importers) {
        expect(output).toContain(`    ${importer}\n     ➞ ${landing}`);
      }
      expect(output).toContain(`Restricted Direct Importers Issues (${importers.length})`);
      expect(status).toBe(1);
    }

    it('fails each way a file outside e2e/ but its root could import it', () => {
      const suite = 'e2e/screenplay/actor';
      const importers = {
        ...waysIn(suite),
        'scripts/tool.ts': `import { o } from '../${suite}.ts';\nexport const s = o;\n`,
        'app/x.global-setup.ts': `import { o } from '../${suite}.ts';\nexport const g = o;\n`,
        'test-environment/server.ts': `import { o } from '../${suite}.ts';\nexport const e = o;\n`,
        'e2ex/lookalike.ts': `import { o } from '../${suite}.ts';\nexport const l = o;\n`,
      };

      expectRefused({ ...target(suite), ...importers }, Object.keys(importers), `${suite}.ts`);
    });

    it('fails each way a file but a suite’s root could import test-environment/', () => {
      const service = 'test-environment/devServer';
      const importers = {
        ...waysIn(service),
        'scripts/a/prepare.ts': `import { o } from '../../${service}.ts';\nexport const s = o;\n`,
        'e2e/screenplay/tasks.ts': `import { o } from '../../${service}.ts';\nexport const e = o;\n`,
        'e2e/x.test.ts': `import { o } from '../${service}.ts';\nexport const t = o;\n`,
        'test-environmentx/lookalike.ts': `import { o } from '../${service}.ts';\nexport const l = o;\n`,
      };

      expectRefused({ ...target(service), ...importers }, Object.keys(importers), `${service}.ts`);
    });

    // The suite's root holds the dev server's key and URL in its config, so nothing may import it,
    // from the owner's "Close both" on #431. Playwright loads it by path.
    it('fails every importer of the root playwright.config.ts', () => {
      const importers = {
        'app/api/rooms/route.ts':
          "import config from '../../../playwright.config.ts';\nexport const r = config;\n",
        'e2e/screenplay/actor.ts':
          "import type config from '../../playwright.config.ts';\nexport type C = typeof config;\n",
        'scripts/tool.ts': "export { default } from '../playwright.config.ts';\n",
        'app/x.global-setup.ts':
          "export function load() {\n  return import('../playwright.config.ts');\n}\n",
      };

      expectRefused(
        { 'playwright.config.ts': 'export default { use: {} };\n', ...importers },
        Object.keys(importers),
        'playwright.config.ts',
      );
    });

    it('lets a playwright.config.ts below the root be imported', () => {
      const { status, output } = check({
        'scripts/oxcrap/features/playwright.config.ts': 'export default { use: {} };\n',
        'scripts/oxcrap/features/steps.ts':
          "import config from './playwright.config.ts';\nexport const s = config;\n",
      });

      expect(output).toContain('All checks passed!');
      expect(status).toBe(0);
    });

    it('lets e2e/ import its own files, from any of its folders, and its root import it', () => {
      const { status, output } = check({
        ...target('e2e/screenplay/actor'),
        'e2e/steps/x.steps.ts':
          "import { o } from '../screenplay/actor.ts';\nexport const s = o;\n",
        'e2e/screenplay/tasks.ts': "import { o } from './actor.ts';\nexport const t = o;\n",
        'playwright.config.ts':
          "import { o } from './e2e/screenplay/actor.ts';\nexport const p = o;\n",
      });

      expect(output).toContain('All checks passed!');
      expect(status).toBe(0);
    });

    it('lets the root playwright.config.ts, a global setup and its own files import test-environment/', () => {
      const { status, output } = check({
        ...target('test-environment/devServer'),
        'playwright.config.ts':
          "import { o } from './test-environment/devServer.ts';\nexport const p = o;\n",
        'app/x.global-setup.ts':
          "import { o } from '../test-environment/devServer.ts';\nexport const g = o;\n",
        'test-environment/a/other.ts':
          "import { o } from '../devServer.ts';\nexport const t = o;\n",
        'app/x.service.test.ts': "import { g } from './x.global-setup.ts';\nexport const s = g;\n",
      });

      expect(output).toContain('All checks passed!');
      expect(status).toBe(0);
    });

    // The two side doors a review found on #431, closed by the owner's "Close both": production
    // code reaching test-environment/ through a global setup, or through scripts/. Each door is
    // refused where production code steps through it.
    it('fails production code reaching test-environment/ through a global setup or a script', () => {
      const service = 'test-environment/devServer';
      const { status, output } = check({
        ...target(service),
        'app/x.global-setup.ts': `export { o } from '../${service}.ts';\n`,
        'app/api/rooms/route.ts':
          "import { o } from '../../x.global-setup.ts';\nexport const r = o;\n",
        'scripts/relay.ts': `export { o } from '../${service}.ts';\n`,
        'app/r/view.ts': "import { o } from '../../scripts/relay.ts';\nexport const v = o;\n",
      });

      expect(output).toContain('Config lint: no issues');
      expect(output).toContain('    app/api/rooms/route.ts\n     ➞ app/x.global-setup.ts');
      expect(output).toContain(`    scripts/relay.ts\n     ➞ ${service}.ts`);
      expect(output).toContain('Restricted Direct Importers Issues (2)');
      expect(status).toBe(1);
    });
  });

  // Our own layers, from the owner's decisions on #370 and #377 (docs/engineering/composition-roots.md).
  // Every file in app/ and src/ is refused each of them, in each way out and from each folder,
  // including from a look-alike of an exempt name. Roots, a container's slots module, tests,
  // stories, helpers, setup files and the layers themselves are allowed, and so is every folder the
  // rule doesn't cover. Then only a root, a test or a story may import a root; only a root and
  // stories a slots module; and only a test or a story a test or a story, so no exempt file can
  // pass the layers on.
  describe('our own layers, below a composition root', () => {
    /** Asserts that `files` fail on each of `importers`, with each importer's import of `landing`. */
    function expectRefused(
      files: Readonly<Record<string, string>>,
      importers: readonly string[],
      landing: string,
    ) {
      const { status, output } = check(files);

      expect(output).toContain('Config lint: no issues');
      for (const importer of importers) {
        expect(output).toContain(`    ${importer}\n     ➞ ${landing}`);
      }
      expect(output).toContain(`Restricted Direct Importers Issues (${importers.length})`);
      expect(status).toBe(1);
    }

    /** Each way a file in `app/r/_view/` could import `path`, from the root, keyed by the importer. */
    function waysIn(path: string) {
      return {
        'app/r/_view/parent.ts': `import { o } from '../../../${path}.ts';\nexport const a = o;\n`,
        'app/r/_view/typeonly.ts': `import type { O } from '../../../${path}.ts';\nexport type T = O;\n`,
        'app/r/_view/reexport.ts': `export { o } from '../../../${path}.ts';\n`,
        'app/r/_view/dynamic.ts': `export function load() {\n  return import('../../../${path}.ts');\n}\n`,
        'app/r/_view/alias.tsx': `import { o } from '@/${path.replace(/^src\//, '')}';\nexport const c = o;\n`,
        'app/r/_view/a/b/deep.ts': `import { o } from '../b/../../../../../${path}.ts';\nexport const d = o;\n`,
        'src/components/view.tsx': `import { o } from '../../${path}.ts';\nexport const v = o;\n`,
        'src/hooks/useView.ts': `import { o } from '../../${path}.ts';\nexport const u = o;\n`,
      };
    }

    it.each(['src/sync/store', 'src/services/api'])(
      'fails each way code below a root could import %s',
      (path) => {
        const importers = waysIn(path);
        const { status, output } = check({ ...target(path), ...importers });

        expect(output).toContain('Config lint: no issues');
        for (const importer of Object.keys(importers)) {
          expect(output).toContain(`    ${importer}\n     ➞ ${path}.ts`);
        }
        expect(output).toContain(
          `Restricted Direct Importers Issues (${Object.keys(importers).length})`,
        );
        expect(status).toBe(1);
      },
    );

    // Outside app/api/, the rule that keeps server-only code there refuses these too, so the
    // importers are a route's own files, below its route.ts. The `@/` alias maps only to src/.
    it('fails each way code below a route could import a module under app/api/_<name>/', () => {
      const service = 'app/api/_limits/rate';
      const importers = {
        'app/api/mcp/_mcp-route/parent.ts': `import { o } from '../../_limits/rate.ts';\nexport const a = o;\n`,
        'app/api/mcp/_mcp-route/typeonly.ts': `import type { O } from '../../_limits/rate.ts';\nexport type T = O;\n`,
        'app/api/mcp/_mcp-route/reexport.ts': `export { o } from '../../_limits/rate.ts';\n`,
        'app/api/mcp/_mcp-route/dynamic.ts': `export function load() {\n  return import('../../_limits/rate.ts');\n}\n`,
        'app/api/mcp/_mcp-route/a/b/deep.ts': `import { o } from '../b/../../../../_limits/rate.ts';\nexport const d = o;\n`,
        'app/api/mcp/handler.ts': `import { o } from '../_limits/rate.ts';\nexport const h = o;\n`,
      };
      const { status, output } = check({ ...target(service), ...importers });

      expect(output).toContain('Config lint: no issues');
      for (const importer of Object.keys(importers)) {
        expect(output).toContain(`    ${importer}\n     ➞ ${service}.ts`);
      }
      expect(output).toContain(
        `Restricted Direct Importers Issues (${Object.keys(importers).length})`,
      );
      expect(status).toBe(1);
    });

    it('fails a file whose name only looks like an exempt one', () => {
      const lookalikes = [
        'app/r/_view/View.rooted.tsx',
        'app/r/_view/root.tsx',
        'app/r/_view/View.root.ts',
        'app/r/_view/pages.tsx',
        'app/r/_view/route.tsx',
        'app/r/_view/slots.tsx',
        'app/r/_view/View.slots.ts',
        'app/r/_view/View.tests.ts',
        'app/r/_view/Evil.test.leak.ts',
        'app/r/_view/view.js',
        'app/r/_view/stories.tsx',
        'app/r/_view/setup.ts',
        'app/r/_view/View.setups.ts',
        'app/r/_view/View.setup.tsx',
        'app/api_x/x.ts',
        ...rootLookalikes,
        'src/x/X.slots.tsx',
      ];
      const files = Object.fromEntries(
        lookalikes.map((importer, index) => [
          importer,
          `import { o } from '@/sync/store';\nexport const l${index} = o;\n`,
        ]),
      );
      const { status, output } = check({ ...target('src/sync/store'), ...files });

      expect(output).toContain('Config lint: no issues');
      for (const importer of lookalikes) {
        expect(output).toContain(`    ${importer}\n     ➞ src/sync/store.ts`);
      }
      expect(output).toContain(`Restricted Direct Importers Issues (${lookalikes.length})`);
      expect(status).toBe(1);
    });

    it('lets roots, slots modules, tests, stories, helpers and the layers themselves import them', () => {
      const all =
        "import { s } from '@/sync/store';\nimport { a } from '@/services/api';\nexport const all = [s, a];\n";
      const { status, output } = check({
        'src/sync/store.ts': 'export const s = 1;\n',
        'src/sync/cache.ts': "import { s } from './store.ts';\nexport const c = s;\n",
        'src/services/api.ts': 'export const a = 1;\n',
        'src/services/cache.ts': "import { a } from './api.ts';\nexport const c = a;\n",
        'app/api/_limits/rate.ts': `import { s } from '@/sync/store';\nexport const r = s;\n`,
        'app/api/_limits/read.ts': "import { r } from './rate.ts';\nexport const d = r;\n",
        'app/api/mcp/route.ts':
          "import { r } from '../_limits/rate.ts';\nimport { h } from './_mcp-route/help.ts';\nexport const m = [r, h];\n",
        'app/api/mcp/_mcp-route/help.ts': "import { g } from './guard.ts';\nexport const h = g;\n",
        'app/api/mcp/_mcp-route/guard.ts': 'export const g = 1;\n',
        'app/api/mcp/_mcp-route/help.test.ts':
          "import { r } from '../../_limits/rate.ts';\nexport const t = r;\n",
        'app/r/page.tsx': `${all}import { v } from './_view/View.root.tsx';\nimport { slots } from './_view/View.slots.tsx';\nexport const p = [v, slots];\n`,
        'app/r/layout.tsx': `${all}import { slots } from './_view/View.slots.tsx';\nexport const l = slots;\n`,
        'app/r/page.browser.test.tsx': "import { p } from './page.tsx';\nexport const t = p;\n",
        'app/App.root.tsx': "export const load = () => import('./r/_view/View.root.tsx');\n",
        'app/browser.setup.ts': all,
        'src/polyfills/temporal.setup.ts': all,
        'app/service.global-setup.ts': all,
        'app/r/_view/View.story.test.ts':
          "import { v } from './View.stories.tsx';\nexport const s = v;\n",
        'app/r/_view/View.root.tsx': `${all}import { slots } from './View.slots.tsx';\nexport const v = slots;\n`,
        'app/r/_view/View.slots.tsx': `${all}export const slots = 1;\n`,
        'app/r/_view/View.stories.tsx': `${all}import { slots } from './View.slots.tsx';\nexport const v = slots;\n`,
        'app/r/_view/View.browser.test.tsx': all,
        'app/r/_view/view.test.ts': all,
        'app/r/_view/view.testing.ts': all,
        'src/hooks/useView.browser.test.ts': all,
        'src/components/view.stories.tsx': all,
        'src/domain/x.ts': 'export const x = 1;\n',
        'e2e/steps.ts': all,
      });

      expect(output).toContain('All checks passed!');
      expect(status).toBe(0);
    });

    // A barrel anywhere else in app/ or src/ would pass our own layers on to the code below a
    // root that imports it. The session's call on #377.
    it('fails a file in any other folder of app/ or src/ importing them', () => {
      const importers = [
        'src/lib/index.ts',
        'src/data/presets.ts',
        'src/polyfills/dialog.ts',
        'src/env.ts',
        'src/x.ts',
        'app/_shared/index.ts',
      ];
      const files = Object.fromEntries(
        importers.map((importer, index) => [
          importer,
          index === 0
            ? "export * from '../sync/store.ts';\n"
            : `import { o } from '@/sync/store';\nexport const b${index} = o;\n`,
        ]),
      );
      expectRefused({ ...target('src/sync/store'), ...files }, importers, 'src/sync/store.ts');
    });

    // The owner's decision on #377: a file named .root.tsx can't re-export our own layers to a
    // component, nor can a root export a helper built on them for components to use.
    it('fails a file other than a root, a test or a story importing a root', () => {
      const roots = {
        'app/r/_view/Sync.root.tsx': "export * from '@/sync/store';\n",
        'app/r/_view/View.root.tsx':
          "import { o } from '@/sync/store';\nexport const helper = () => o;\n",
        'app/r/page.tsx': "export { o } from '@/sync/store';\n",
        'app/r/layout.tsx': 'export const l = 1;\n',
        'app/api/mcp/route.ts': 'export const r = 1;\n',
        'app/browser.setup.ts': 'export const s = 1;\n',
        'app/service.global-setup.ts': 'export const g = 1;\n',
      };
      /** Each importer, the root it imports, and how. */
      const imports: readonly (readonly [importer: string, root: string, code: string])[] = [
        ['app/r/_view/Card.tsx', 'app/r/_view/Sync.root.tsx', "export * from './Sync.root.tsx';\n"],
        [
          'app/r/_view/useHelper.ts',
          'app/r/_view/View.root.tsx',
          "import { helper } from './View.root.tsx';\nexport const h = helper;\n",
        ],
        [
          'app/r/_view/View.slots.tsx',
          'app/r/_view/View.root.tsx',
          "import { helper } from './View.root.tsx';\nexport const s = helper;\n",
        ],
        [
          'app/r/_view/View.testing.ts',
          'app/r/_view/View.root.tsx',
          "import { helper } from './View.root.tsx';\nexport const t = helper;\n",
        ],
        [
          'app/r/_view/Nav.tsx',
          'app/r/page.tsx',
          "import { o } from '../page.tsx';\nexport const n = o;\n",
        ],
        [
          'src/components/Frame.tsx',
          'app/r/layout.tsx',
          "import { l } from '../../app/r/layout.tsx';\nexport const f = l;\n",
        ],
        [
          'app/api/mcp/_mcp-route/x.ts',
          'app/api/mcp/route.ts',
          "import { r } from '../route.ts';\nexport const x = r;\n",
        ],
        [
          'src/hooks/useSetup.ts',
          'app/browser.setup.ts',
          "import { s } from '../../app/browser.setup.ts';\nexport const u = s;\n",
        ],
        [
          'src/hooks/useGlobal.ts',
          'app/service.global-setup.ts',
          "import { g } from '../../app/service.global-setup.ts';\nexport const u = g;\n",
        ],
        [
          'src/polyfills/temporal.setup.ts',
          'app/r/page.tsx',
          "import { o } from '../../app/r/page.tsx';\nexport const t = o;\n",
        ],
      ];
      const { status, output } = check({
        ...target('src/sync/store'),
        ...roots,
        ...Object.fromEntries(imports.map(([importer, , code]) => [importer, code])),
      });

      expect(output).toContain('Config lint: no issues');
      for (const [importer, root] of imports) {
        expect(output).toContain(`    ${importer}\n     ➞ ${root}`);
      }
      expect(output).toContain(`Restricted Direct Importers Issues (${imports.length})`);
      expect(status).toBe(1);
    });

    // A test or a story may import our own layers, so app code importing one could reach them.
    // The session's call on #377.
    it('fails a file other than a test or a story importing a test or a story', () => {
      const files = {
        'app/r/_view/View.stories.tsx': "export * from '@/sync/store';\n",
        'src/hooks/useX.browser.test.ts': "export * from '@/sync/store';\n",
        'app/r/_view/View.tsx': "import { o } from './View.stories.tsx';\nexport const v = o;\n",
        'src/hooks/useX.ts': "import { o } from './useX.browser.test.ts';\nexport const u = o;\n",
        'app/r/_view/View.testing.ts':
          "import { o } from './View.stories.tsx';\nexport const h = o;\n",
      };
      const { status, output } = check({ ...target('src/sync/store'), ...files });

      expect(output).toContain('Config lint: no issues');
      expect(output).toContain('    app/r/_view/View.tsx\n     ➞ app/r/_view/View.stories.tsx');
      expect(output).toContain('    src/hooks/useX.ts\n     ➞ src/hooks/useX.browser.test.ts');
      expect(output).toContain(
        '    app/r/_view/View.testing.ts\n     ➞ app/r/_view/View.stories.tsx',
      );
      expect(output).toContain('Restricted Direct Importers Issues (3)');
      expect(status).toBe(1);
    });

    it.each([
      ['a root', 'app/r/_view/View.root.tsx'],
      ['a slots module', 'app/r/_view/View.slots.tsx'],
    ])('fails a file whose name only looks like a root importing %s', (_, landing) => {
      const importers = Object.fromEntries(
        rootLookalikes.map((importer) => [importer, importing(importer, landing)]),
      );
      expectRefused({ [landing]: 'export const o = 1;\n', ...importers }, rootLookalikes, landing);
    });

    // rev-dep matches a name against folders too, so a file in a folder named like a page counts as
    // a page in every rule: what may import a page is all that may import it.
    it('fails a component importing a file in a folder named like a page', () => {
      const landing = 'app/x/page.tsx/evil.ts';
      const importer = 'app/x/_view/Card.tsx';
      expectRefused(
        {
          [landing]: "export * from '@/sync/store';\n",
          [importer]: importing(importer, landing),
          ...target('src/sync/store'),
        },
        [importer],
        landing,
      );
    });

    it('fails a file other than a route, page, layout, .root.tsx or story importing a slots module', () => {
      const slots = 'app/r/_view/View.slots';
      const importers = {
        'app/r/_view/View.tsx': `import { o } from './View.slots.tsx';\nexport const v = o;\n`,
        'app/r/_view/Other.slots.tsx': `import { o } from './View.slots.tsx';\nexport const s = o;\n`,
        'app/r/_view/View.browser.test.tsx': `import { o } from './View.slots.tsx';\nexport const t = o;\n`,
        'app/r/_view/View.testing.tsx': `import { o } from './View.slots.tsx';\nexport const h = o;\n`,
        'app/r/_view/View.stories.ts': `import { o } from './View.slots.tsx';\nexport const l = o;\n`,
        'src/components/view.tsx': `import { o } from '../../${slots}.tsx';\nexport const c = o;\n`,
      };
      const { status, output } = check({
        [`${slots}.tsx`]: 'export const o = 1;\n',
        ...importers,
      });

      expect(output).toContain('Config lint: no issues');
      for (const importer of Object.keys(importers)) {
        expect(output).toContain(`    ${importer}\n     ➞ ${slots}.tsx`);
      }
      expect(output).toContain(
        `Restricted Direct Importers Issues (${Object.keys(importers).length})`,
      );
      expect(status).toBe(1);
    });
  });

  // The app's fonts stay behind one module of ours, as docs/engineering/dependencies.md asks (#434):
  // no file but app/packagedFonts.ts may import a Fontsource package, directly or through another
  // file, and any file may import app/packagedFonts.ts.
  describe('the Fontsource packages', () => {
    it('fails each file but app/packagedFonts.ts importing a Fontsource package', () => {
      const importers = {
        'app/layout.tsx': `import '${face}';\nexport const l = 1;\n`,
        'src/components/fonts.ts': `import '${face}';\nexport const c = 1;\n`,
        'app/browser-tests.setup.ts': `import '${face}';\nexport const s = 1;\n`,
        '.storybook/preview.ts': `import '${face}';\nexport const p = 1;\n`,
        'app/r/view.test.tsx': `import '${face}';\nexport const t = 1;\n`,
      };
      const { status, output } = check(importers);

      expect(output).toContain('Config lint: no issues');
      for (const importer of Object.keys(importers)) {
        expect(output).toContain(`    ${importer}\n     ➞ ${face}`);
      }
      expect(output).toContain(`Restricted Imports Issues (${Object.keys(importers).length})`);
      expect(status).toBe(1);
    });

    it('lets the layout, a component, the setup, the preview and a test import app/packagedFonts.ts', () => {
      const { status, output } = check({
        'app/layout.tsx': `import './packagedFonts.ts';\nexport const l = 1;\n`,
        'app/r/view.tsx': `import { o } from '../packagedFonts.ts';\nexport const v = o;\n`,
        'app/browser-tests.setup.ts': `import { o } from './packagedFonts.ts';\nexport const s = o;\n`,
        '.storybook/preview.ts': `import { o } from '../app/packagedFonts.ts';\nexport const p = o;\n`,
        'app/fonts.test.ts': `import { o } from './packagedFonts.ts';\nexport const t = o;\n`,
      });

      expect(output).toContain('All checks passed!');
      expect(status).toBe(0);
    });
  });

  // A test helper, from the owner's decisions on #283 and #305. Every importer that isn't a Vitest
  // test, a story or another helper is refused, in each way in and from each folder, including a
  // look-alike name; tests, stories and helpers anywhere, and a `.tsx` helper, are allowed.
  describe('*.testing.ts', () => {
    const helper = 'src/domain/receipt/issues.testing';

    it('fails each way a file that isn’t a Vitest test could import it', () => {
      const importers = {
        'src/domain/receipt/parent.ts': `import { o } from './issues.testing.ts';\nexport const a = o;\n`,
        'src/domain/receipt/typeonly.ts': `import type { O } from './issues.testing.ts';\nexport type T = O;\n`,
        'src/domain/receipt/reexport.ts': `export { o } from './issues.testing.ts';\n`,
        'src/domain/receipt/dynamic.ts': `export function load() {\n  return import('./issues.testing.ts');\n}\n`,
        'src/components/alias.ts': `import { o } from '@/domain/receipt/issues.testing';\nexport const c = o;\n`,
        'src/domain/a/b/deep.ts': `import { o } from '../b/../../receipt/issues.testing.ts';\nexport const d = o;\n`,
        'app/View.tsx': `import { o } from '../${helper}.ts';\nexport const v = o;\n`,
        'src/domain/receipt/issues.tests.ts': `import { o } from './issues.testing.ts';\nexport const l = o;\n`,
        'src/domain/receipt/test.ts': `import { o } from './issues.testing.ts';\nexport const m = o;\n`,
        'src/domain/receipt/issues.stories.ts': `import { o } from './issues.testing.ts';\nexport const s = o;\n`,
        'src/domain/receipt/stories.tsx': `import { o } from './issues.testing.ts';\nexport const n = o;\n`,
      };
      const { status, output } = check({ ...target(helper), ...importers });

      expect(output).toContain('Config lint: no issues');
      for (const importer of Object.keys(importers)) {
        expect(output).toContain(`    ${importer}\n     ➞ ${helper}.ts`);
      }
      expect(output).toContain(
        `Restricted Direct Importers Issues (${Object.keys(importers).length})`,
      );
      expect(status).toBe(1);
    });

    // A helper and a file that isn't a Vitest test importing it, in each folder of `layout`, in
    // e2e/, under app/ as `.tsx`, and with other extensions. A rule that lets a folder import, or
    // stops covering a helper there or of that extension, fails on that pair.
    it('fails a file that isn’t a Vitest test, in any folder, importing a helper of any extension', () => {
      const pairs: readonly (readonly [importer: string, helper: string])[] = [
        ['scripts/use.ts', 'scripts/help.testing.ts'],
        ['app/api/use.ts', 'app/api/help.testing.ts'],
        ['src/sync/use.ts', 'src/sync/help.testing.ts'],
        ['src/services/use.ts', 'src/services/help.testing.ts'],
        ['src/utils/use.ts', 'src/utils/help.testing.ts'],
        ['src/hooks/use.ts', 'src/hooks/help.testing.ts'],
        ['e2e/x.steps.ts', 'e2e/help.testing.ts'],
        ['e2e/x.spec.ts', 'e2e/help.testing.ts'],
        ['app/r/View.tsx', 'app/r/View.testing.tsx'],
        ['src/domain/mts/use.ts', 'src/domain/mts/help.testing.mts'],
        ['src/domain/js/use.ts', 'src/domain/js/help.testing.js'],
      ];
      const files = Object.fromEntries(
        pairs.flatMap(([importer, file], index) => [
          [file, 'export const o = 1;\n'],
          [importer, `import { o } from './${basename(file)}';\nexport const u${index} = o;\n`],
        ]),
      );
      const { status, output } = check(files);

      expect(output).toContain('Config lint: no issues');
      for (const [importer, file] of pairs) {
        expect(output).toContain(`    ${importer}\n     ➞ ${file}`);
      }
      expect(output).toContain(`Restricted Direct Importers Issues (${pairs.length})`);
      expect(status).toBe(1);
    });

    /** A file two folders below the root that imports the helper as `name`. */
    function via(name: string) {
      return `import { o } from '../../${helper}.ts';\nexport const ${name} = o;\n`;
    }

    it('lets tests, stories and other helpers import it, from any folder', () => {
      const { status, output } = check({
        ...target(helper),
        'src/domain/receipt/issues.test.ts':
          "import { o } from './issues.testing.ts';\nexport const u = o;\n",
        'src/domain/receipt/issues.property.test.ts':
          "import type { O } from './issues.testing.ts';\nexport type P = O;\n",
        'src/sync/codec.real.test.ts': via('r'),
        'app/r/View.browser.test.tsx': via('b'),
        'app/r/View.stories.tsx': via('s'),
        'src/hooks/render.testing.tsx': via('h'),
        'src/hooks/render.test.ts':
          "import { h } from './render.testing.tsx';\nexport const t = h;\n",
      });

      expect(output).toContain('All checks passed!');
      expect(status).toBe(0);
    });
  });

  // A motion helper, from the owner's decision on #467, carried out on #472: it waits on real motion
  // or real time, so only a motion test or another motion helper may import it. A browser test,
  // which runs on simulated time, is refused, as are every other test, a story and a helper that
  // works on both kinds of time.
  describe('*.motion.testing.ts', () => {
    const helper = 'src/components/ui/Drawer.motion.testing';

    it('fails a browser test, or anything else that isn’t a motion test or a motion helper, importing it', () => {
      const importers = {
        'src/components/ui/Drawer.browser.test.tsx': `import { o } from './Drawer.motion.testing.ts';\nexport const b = o;\n`,
        'src/components/ui/Drawer.escape.browser.test.ts': `import type { O } from './Drawer.motion.testing.ts';\nexport type B = O;\n`,
        'src/components/ui/Drawer.test.ts': `import { o } from './Drawer.motion.testing.ts';\nexport const u = o;\n`,
        'src/components/ui/Drawer.motion.test.ts': `import { o } from './Drawer.motion.testing.ts';\nexport const m = o;\n`,
        'src/components/ui/Drawer.stories.tsx': `import { o } from './Drawer.motion.testing.ts';\nexport const s = o;\n`,
        'src/components/ui/Drawer.testing.tsx': `export { o } from './Drawer.motion.testing.ts';\n`,
        'app/r/View.browser.test.tsx': `import { o } from '@/components/ui/Drawer.motion.testing';\nexport const v = o;\n`,
        // A browser test of a motion helper, which runs on simulated time.
        'src/components/ui/Drawer.motion.testing.browser.test.tsx': `import { o } from './Drawer.motion.testing.ts';\nexport const t = o;\n`,
      };
      const { status, output } = check({ ...target(helper), ...importers });

      // No error: the browser test of a motion helper is both a test and a helper by name, which
      // rev-dep's config lint warns of, as it does in the repository.
      expect(output).toMatch(/Config lint: (?:no issues|0 errors)/u);
      for (const importer of Object.keys(importers)) {
        expect(output).toContain(`    ${importer}\n     ➞ ${helper}.ts`);
      }
      expect(output).toContain(
        `Restricted Direct Importers Issues (${Object.keys(importers).length})`,
      );
      expect(status).toBe(1);
    });

    it('lets motion tests of either extension, a helper’s motion test and other motion helpers import it', () => {
      const { status, output } = check({
        ...target(helper),
        'src/components/ui/Drawer.motion.browser.test.tsx': `import { o } from './Drawer.motion.testing.ts';\nexport const t = o;\n`,
        'src/components/ui/Drawer.testing.motion.browser.test.tsx': `import { o } from './Drawer.motion.testing.ts';\nexport const h = o;\n`,
        'app/r/View.motion.browser.test.ts': `import type { O } from '../../${helper}.ts';\nexport type V = O;\n`,
        'app/r/View.motion.testing.tsx': `import { o } from '@/components/ui/Drawer.motion.testing';\nexport const w = o;\n`,
        'app/r/View.motion.browser.test.tsx': `import { w } from './View.motion.testing.tsx';\nexport const x = w;\n`,
      });

      expect(output).toContain('All checks passed!');
      expect(status).toBe(0);
    });
  });

  // The layers in docs/engineering/code-layout.md, from #94. Each refuses `outside`, under src/, in
  // each way out, and a direct import of each path in `refused`, from the root. Every folder here
  // already holds a file from `layout`, so a rule widened to one fails on the import it lets
  // through, which each test asserts, and not on the config lint.
  const unruled = ['src/RoomView', 'src/data/presets', 'src/polyfills/dialog', 'app/page'];
  describe.each([
    {
      layer: 'domain',
      outside: 'sync/store',
      refused: [
        'src/services/api',
        'src/components/view',
        'src/hooks/useView',
        'src/env',
        ...unruled,
      ],
      allowed: ['src/domain/money/currency', 'src/utils/qr'],
    },
    {
      layer: 'utils',
      outside: 'domain/money/currency',
      refused: [
        'src/sync/store',
        'src/services/api',
        'src/components/view',
        'src/hooks/useView',
        'src/env',
        ...unruled,
      ],
      allowed: ['src/utils/qr'],
    },
    {
      layer: 'services',
      outside: 'sync/store',
      refused: ['src/components/view', 'src/hooks/useView', 'src/env', ...unruled],
      allowed: ['src/services/cache', 'src/domain/money/currency', 'src/utils/qr'],
    },
    {
      layer: 'sync',
      outside: 'components/view',
      // The environment too, since #299's third pull request: the room's root parses it.
      refused: ['src/services/api', 'src/hooks/useView', 'src/env', ...unruled],
      allowed: ['src/sync/store', 'src/domain/money/currency', 'src/utils/qr'],
    },
  ])('src/$layer/', ({ layer, outside, refused, allowed }) => {
    it(`fails each way it could import src/${outside}.ts`, () => {
      const { status, output } = check({
        ...target(`src/${outside}`),
        ...waysOut(layer, outside),
      });

      expect(output).toContain('Config lint: no issues');
      for (const file of ['parent', 'typeonly', 'reexport', 'dynamic', 'alias', 'a/b/deep']) {
        expect(output).toContain(`src/${layer}/${file}.ts -> src/${outside}.ts (NOT ALLOWED)`);
      }
      expect(output).toContain('Module Boundary Issues (6)');
      expect(status).toBe(1);
    });

    it('fails an import of each other folder it may not use', () => {
      const { status, output } = check({
        ...targets(refused),
        ...importsOf(layer, refused),
      });

      expect(output).toContain('Config lint: no issues');
      for (const [index, path] of refused.entries()) {
        expect(output).toContain(`src/${layer}/imports${index}.ts -> ${path}.ts (NOT ALLOWED)`);
      }
      expect(output).toContain(`Module Boundary Issues (${refused.length})`);
      expect(status).toBe(1);
    });

    it(`lets it import ${allowed.map((path) => path.split('/').slice(0, 2).join('/')).join(', ')}`, () => {
      const { status, output } = check({
        ...targets(allowed),
        ...importsOf(layer, allowed),
        [`src/${layer}/a/b/deep.ts`]: `import { o } from '../b/../../../../${allowed[0]}.ts';\nexport const d = o;\n`,
      });

      expect(output).toContain('All checks passed!');
      expect(status).toBe(0);
    });
  });
});
