import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parse } from 'jsonc-parser';
import { describe, expect, it, onTestFinished } from 'vitest';

// The package bans in .oxlintrc.json's overrides for src/domain/ and src/services/, from #94, and for
// app/, from #336, which docs/engineering/dependency-direction.md describes, the code design
// principles' checks from #116 and #292, and the composition-root checks from #299, which
// code-design-principles.meta.md lists. An override's globs match paths relative to the config, so
// this copies the real config into a throwaway project, links in the repository's own lint plugin,
// and runs the real oxlint on files laid out like the repository.
const config = fileURLToPath(new URL('./.oxlintrc.json', import.meta.url));
const plugins = fileURLToPath(new URL('./scripts/lint', import.meta.url));
const oxlint = fileURLToPath(new URL('./node_modules/oxlint/bin/oxlint', import.meta.url));
const convexPlugin = fileURLToPath(
  new URL('./node_modules/@convex-dev/eslint-plugin', import.meta.url),
);

/**
 * What oxlint reports in `files`, with its exit status, in its `unix` format, or as JSON, which
 * also holds a rule's help, where `no-restricted-properties` puts its message.
 */
function runOxlint(files: Readonly<Record<string, string>>, format: 'unix' | 'json' = 'unix') {
  const cwd = mkdtempSync(join(tmpdir(), 'splitsmart-oxlint-'));
  onTestFinished(() => rmSync(cwd, { recursive: true }));
  copyFileSync(config, join(cwd, '.oxlintrc.json'));
  // The app's libraries, so type-aware rules know `Temporal`'s types, as in the repository.
  writeFileSync(
    join(cwd, 'tsconfig.json'),
    JSON.stringify({ compilerOptions: { lib: ['dom', 'esnext'], strict: true } }),
  );
  // Node's process and Vitest's vi, as globals, which the test files name as the repository's do.
  writeFileSync(
    join(cwd, 'globals.d.ts'),
    'declare var process: { readonly env: Readonly<Record<string, string | undefined>> };\n' +
      'declare var vi: {\n' +
      '  stubGlobal(name: string, value: unknown): void;\n' +
      '  useFakeTimers(): void;\n' +
      '  stubEnv(name: string, value: string): void;\n' +
      '};\n',
  );
  mkdirSync(join(cwd, 'scripts'));
  symlinkSync(plugins, join(cwd, 'scripts/lint'));
  // Convex's lint plugin, which the config names as a package, so oxlint looks for it here.
  mkdirSync(join(cwd, 'node_modules/@convex-dev'), { recursive: true });
  symlinkSync(convexPlugin, join(cwd, 'node_modules/@convex-dev/eslint-plugin'));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), content);
  }
  const result = spawnSync(
    process.execPath,
    [oxlint, '-c', '.oxlintrc.json', '--format', format, ...Object.keys(files)],
    { cwd, encoding: 'utf8' },
  );
  return { status: result.status, output: result.stdout };
}

/** The `[rule]` of each problem oxlint reports in `files`, as `path:line [rule]`. */
function lint(files: Readonly<Record<string, string>>) {
  const result = runOxlint(files);
  return {
    status: result.status,
    problems: result.output
      .split('\n')
      .filter((line) => line.includes('['))
      .map((line) => line.replace(/^([^:]+:\d+):\d+: .* \[(?:Error|Warning)\/(.*)\]$/, '$1 [$2]'))
      .toSorted(),
  };
}

/** One file per package, under `folder`, importing it in the plainest way. */
function importsOf(folder: string, packages: readonly string[]) {
  return Object.fromEntries(
    packages.map((name, index) => [
      `${folder}/imports${index}.ts`,
      `import * as p from '${name}';\nexport { p };\n`,
    ]),
  );
}

/** The problems `importsOf(folder, packages)` should get, one per file. */
function refusals(folder: string, packages: readonly string[]) {
  return packages
    .map((_, index) => `${folder}/imports${index}.ts:1 [eslint(no-restricted-imports)]`)
    .toSorted();
}

const ui = ['react', 'react/jsx-runtime', 'react-dom/client', 'next', 'next/link', 'lucide-react'];
// Yjs itself, which only src/domain/room/ in the domain may import since #401, and the sync
// providers, which no folder of it may.
const yjs = ['yjs', 'yjs/dist/yjs.mjs'];
const providers = [
  'y-indexeddb',
  'y-webrtc',
  'y-protocols/awareness',
  '@liveblocks/client',
  '@liveblocks/client/internal',
];
// The data service's packages, which the domain may not import. The app may, since that's where
// its generated code is used, in a component and in a route alike.
const dataService = ['convex/values', 'convex/browser', 'convex-helpers'];
// The data service's React client, which only a composition root may import.
const reactClient = ['convex/react', 'convex/react-clerk'];
// Its components, by each way one is imported: only a composition root or a function in convex/.
const components = [
  '@convex-dev/presence',
  '@convex-dev/presence/react',
  '@convex-dev/presence/react-native',
  '@convex-dev/presence/facepile',
  '@convex-dev/another-component/react',
];
const rootsOnly = [...reactClient, ...components];
const sync = [...yjs, ...providers];
const storage = ['idb', 'idb-keyval', 'localforage', 'dexie/dist/dexie.mjs'];
const server = ['next/server', '@vercel/functions', 'mcp-handler', '@modelcontextprotocol/server'];
// Names that only start like a banned package, and relative paths with a banned package's name.
const lookalikes = ['zod', 'reactive', 'next-intl', 'yjs-helpers', './y-axis', './react/b'];

describe('.oxlintrc.json’s package bans', () => {
  it('refuses UI, Yjs, sync-provider, browser-storage and server packages in src/domain/', () => {
    const banned = [...ui, ...sync, ...dataService, ...rootsOnly, ...storage, ...server];

    expect(lint(importsOf('src/domain', banned))).toEqual({
      status: 1,
      problems: refusals('src/domain', banned),
    });
  });

  it('refuses a banned package in src/domain/ however it’s imported', () => {
    const { status, problems } = lint({
      'src/domain/forms.ts': [
        "import type { Persistence } from 'y-indexeddb';",
        "export { useMemo } from 'react';",
        "export * from '@liveblocks/client';",
        "export * as Y from 'y-webrtc';",
        'export function load() {',
        "  return import('react-dom');",
        '}',
        'export type D = Persistence;',
        '',
      ].join('\n'),
    });

    expect(status).toBe(1);
    // Its `export *` lines make it a barrel file too, which oxlint reports on its first line.
    expect(problems).toEqual(
      [
        ...[1, 2, 3, 4, 6].map(
          (line) => `src/domain/forms.ts:${line} [eslint(no-restricted-imports)]`,
        ),
        'src/domain/forms.ts:1 [oxc(no-barrel-file)]',
      ].toSorted(),
    );
  });

  it('refuses JSX in src/domain/, which imports react/jsx-runtime with no import statement', () => {
    expect(
      // It returns unknown: with no React installed here, the JSX's type is any.
      lint({ 'src/domain/badge.tsx': 'export function Badge(): unknown {\n  return <i />;\n}\n' }),
    ).toEqual({ status: 1, problems: ['src/domain/badge.tsx:2 [react(jsx-filename-extension)]'] });
  });

  it('lets src/domain/ import plain libraries and look-alike names', () => {
    expect(lint(importsOf('src/domain', lookalikes))).toEqual({ status: 0, problems: [] });
  });

  it('lets src/domain/room/ import yjs itself, the room document’s types (#401)', () => {
    expect(lint(importsOf('src/domain/room', [...yjs, ...lookalikes]))).toEqual({
      status: 0,
      problems: [],
    });
  });

  it('refuses UI, sync-provider, browser-storage and server packages in src/domain/room/', () => {
    const banned = [...ui, ...providers, ...dataService, ...rootsOnly, ...storage, ...server];

    expect(lint(importsOf('src/domain/room', banned))).toEqual({
      status: 1,
      problems: refusals('src/domain/room', banned),
    });
  });

  it('refuses UI and sync packages in src/services/', () => {
    const banned = [...ui, ...sync, 'next/server'];

    expect(lint(importsOf('src/services', banned))).toEqual({
      status: 1,
      problems: refusals('src/services', banned),
    });
  });

  it('lets src/services/ import browser storage, server packages and look-alike names', () => {
    const allowed = [...storage, ...server.filter((name) => name !== 'next/server'), ...lookalikes];

    expect(lint(importsOf('src/services', allowed))).toEqual({ status: 0, problems: [] });
  });

  it('refuses sync packages in app/, at any depth, however it’s imported', () => {
    const { status, problems } = lint({
      ...importsOf('app/r/[room]', sync),
      'app/page.tsx': [
        "import type { Doc } from 'yjs';",
        "export { useRoom } from '@liveblocks/react';",
        'export function load() {',
        "  return import('y-indexeddb');",
        '}',
        'export type D = Doc;',
        '',
      ].join('\n'),
    });

    expect({ status, problems }).toEqual({
      status: 1,
      problems: [
        ...refusals('app/r/[room]', sync),
        ...[1, 2, 4].map((line) => `app/page.tsx:${line} [eslint(no-restricted-imports)]`),
      ].toSorted(),
    });
  });

  it('lets app/ import UI, storage and server packages and look-alike names', () => {
    const allowed = [...ui, ...storage, ...server, ...lookalikes];

    expect(lint(importsOf('app/r', allowed))).toEqual({ status: 0, problems: [] });
  });

  it('lets the app, its routes, src/sync/ and src/services/ import the data service’s packages', () => {
    expect(
      lint({
        ...importsOf('app/r/[room]/_room-view', dataService),
        ...importsOf('app/api/rooms', dataService),
        ...importsOf('src/sync', dataService),
        ...importsOf('src/services', dataService),
      }),
    ).toEqual({ status: 0, problems: [] });
  });

  it('refuses the data service’s React client and its components everywhere but a composition root', () => {
    const below = [
      'app/r/[room]/_room-view',
      'app/api/_rooms',
      'src/sync',
      'src/hooks',
      'src/components',
      'src/services',
      'src/utils',
      'test-environment',
    ];
    const { status, problems } = lint({
      ...Object.fromEntries(
        below.flatMap((folder) => Object.entries(importsOf(folder, rootsOnly))),
      ),
      'app/r/[room]/_room-view/typeonly.ts':
        "import type { ConvexReactClient } from 'convex/react';\nexport type C = ConvexReactClient;\n",
      // Files that aren't roots, though each sits beside one or helps test one.
      'app/r/[room]/error.tsx': "import * as p from 'convex/react';\nexport { p };\n",
      'app/r/[room]/Room.stories.tsx': "import * as p from 'convex/react';\nexport { p };\n",
      'app/r/[room]/room.testing.ts': "import * as p from 'convex/react';\nexport { p };\n",
      'src/services/api.test.ts': "import * as p from 'convex/react';\nexport { p };\n",
    });

    expect({ status, problems }).toEqual({
      status: 1,
      problems: [
        ...below.flatMap((folder) => refusals(folder, rootsOnly)),
        'app/r/[room]/_room-view/typeonly.ts:1 [eslint(no-restricted-imports)]',
        'app/r/[room]/error.tsx:1 [eslint(no-restricted-imports)]',
        'app/r/[room]/Room.stories.tsx:1 [eslint(no-restricted-imports)]',
        'app/r/[room]/room.testing.ts:1 [eslint(no-restricted-imports)]',
        'src/services/api.test.ts:1 [eslint(no-restricted-imports)]',
      ].toSorted(),
    });
  });

  it('lets a function in convex/ import a component, and never the React client', () => {
    expect(
      lint({
        ...importsOf('convex', ['@convex-dev/presence', '@convex-dev/presence/convex.config']),
        ...importsOf('convex/model', reactClient),
      }),
    ).toEqual({ status: 1, problems: refusals('convex/model', reactClient) });
  });

  it('lets a route, a page, a layout, a root and a test import the React client and the presence hook', () => {
    const uses =
      "import * as p from 'convex/react';\nimport * as h from '@convex-dev/presence/react';\nexport { h, p };\n";

    expect(
      lint({
        'app/r/[room]/page.tsx': uses,
        'app/layout.tsx': uses,
        'app/api/rooms/route.ts': uses,
        'app/r/[room]/_room-view/RoomView.root.tsx': uses,
        'app/r/[room]/_room-view/room.test.ts': uses,
        'src/sync/room.test.ts': uses,
      }),
    ).toEqual({ status: 0, problems: [] });
  });

  it('lets app/api/ and the app’s tests import sync packages', () => {
    const tests = Object.fromEntries(
      ['app/r/view.test.ts', 'app/r/view.browser.test.tsx', 'app/r/view.service.test.ts'].map(
        (path) => [path, "import * as Y from 'yjs';\nexport { Y };\n"],
      ),
    );

    expect(lint({ ...importsOf('app/api/rooms', sync), ...tests })).toEqual({
      status: 0,
      problems: [],
    });
  });

  it('leaves the other folders free to import any package', () => {
    const all = [...ui, ...sync, ...storage, ...server];

    expect(lint(importsOf('src/sync', all))).toEqual({ status: 0, problems: [] });
  });
});

// #418: import/no-relative-parent-imports in the src/** override. The src/ folders include each
// package-ban override's, to show none of them drops the rule.
const srcFolders = ['src/utils', 'src/sync', 'src/domain', 'src/domain/room', 'src/services'];
// A parent folder however the path reaches it, and the parent folder itself.
const parents = ['../coupon/couponCode', '../../env', './../a', '..', '../'];

/** `importsOf(folder, names)` for each of `srcFolders`. */
function importsInSrc(names: readonly string[]) {
  return Object.fromEntries(
    srcFolders.flatMap((folder) => Object.entries(importsOf(folder, names))),
  );
}

describe('import/no-relative-parent-imports in src/', () => {
  it('refuses a ../ import in every src/ folder, including each package-ban override’s', () => {
    expect(lint(importsInSrc(parents))).toEqual({
      status: 1,
      problems: srcFolders
        .flatMap((folder) =>
          parents.map(
            (_, index) => `${folder}/imports${index}.ts:1 [import(no-relative-parent-imports)]`,
          ),
        )
        .toSorted(),
    });
  });

  it('refuses a ../ import however it’s written, in a test and a story too', () => {
    const { status, problems } = lint({
      'src/components/x/X.stories.tsx':
        "import { args } from '../shared/args';\nexport { args };\n",
      'src/domain/basket/basketTotal.test.ts': [
        "import type { Coupon } from '../coupon/coupon';",
        "export { couponCode } from '../coupon/couponCode';",
        "export * as money from '../money/money';",
        'export function load() {',
        "  return import('../coupon/coupon');",
        '}',
        'export type C = Coupon;',
        '',
      ].join('\n'),
    });

    expect({ status, problems }).toEqual({
      status: 1,
      // Its `export *` line makes it a barrel file too, which oxlint reports on its first line.
      problems: [
        ...[1, 2, 3, 5].map(
          (line) =>
            `src/domain/basket/basketTotal.test.ts:${line} [import(no-relative-parent-imports)]`,
        ),
        'src/domain/basket/basketTotal.test.ts:1 [oxc(no-barrel-file)]',
        'src/components/x/X.stories.tsx:1 [import(no-relative-parent-imports)]',
      ].toSorted(),
    });
  });

  it('lets src/ import through @/, from its own folder, and from an internal/ folder below it', () => {
    const allowed = ['@/domain/coupon/couponCode', './couponCode', './internal/Row', './a..b'];

    expect(lint(importsInSrc(allowed))).toEqual({ status: 0, problems: [] });
  });

  it('lets app/ import ../ within itself, and leaves scripts/ alone, as the owner decided on #411', () => {
    const files = {
      ...importsOf('app/r/[room]/_room-view', parents),
      ...importsOf('app/api/rooms', parents),
      ...importsOf('scripts/tools', parents),
    };

    expect(lint(files)).toEqual({ status: 0, problems: [] });
  });
});

/** One file per name, under `folder`, reading it as a value. */
function readsOf(folder: string, names: readonly string[]) {
  return Object.fromEntries(
    names.map((name, index) => [`${folder}/reads${index}.ts`, `export const a = ${name};\n`]),
  );
}

/** The problems `readsOf(folder, names)` should get, one per file, from `rule`. */
function readRefusals(folder: string, names: readonly string[], rule: string) {
  return names.map((_, index) => `${folder}/reads${index}.ts:1 [${rule}]`).toSorted();
}

describe('.oxlintrc.json’s code design principle checks', () => {
  it('refuses Date anywhere, as a value, through globalThis, window or self, or as a type', () => {
    const banned = {
      'app/now.ts': 'export const now = Date.now();\n',
      'src/domain/epoch.ts': 'export const epoch = new Date(0);\n',
      'scripts/global.ts': 'export const D = globalThis.Date;\n',
      'scripts/window.ts': 'export const D = window.Date;\n',
      'src/services/type.ts': 'export type When = { readonly at: Date };\n',
      'e2e/self.ts': 'export const D = self.Date;\n',
      // In app/ and src/, the composition-root checks refuse globalThis itself.
      'src/sync/global.ts': 'export const D = globalThis.Date;\n',
    };

    expect(lint(banned)).toEqual({
      status: 1,
      problems: [
        'app/now.ts:1 [eslint(no-restricted-globals)]',
        // A bare self is also one of #437's mistakable globals.
        'e2e/self.ts:1 [eslint(no-restricted-globals)]',
        'e2e/self.ts:1 [eslint(no-restricted-properties)]',
        'scripts/global.ts:1 [eslint(no-restricted-properties)]',
        'scripts/window.ts:1 [eslint(no-restricted-properties)]',
        'src/domain/epoch.ts:1 [eslint(no-restricted-globals)]',
        'src/services/type.ts:1 [typescript(no-restricted-types)]',
        'src/sync/global.ts:1 [eslint(no-restricted-globals)]',
      ],
    });
  });

  it('refuses eval, new Function and Proxy anywhere', () => {
    const banned = {
      'app/run.ts': "eval('1');\n",
      'src/sync/build.ts': "export const f = new Function('return 1');\n",
      'scripts/call.ts': "export const g = Function('return 1');\n",
      'src/utils/wrap.ts': 'export const p = new Proxy({}, {});\n',
    };

    expect(lint(banned)).toEqual({
      status: 1,
      problems: [
        'app/run.ts:1 [eslint(no-eval)]',
        'scripts/call.ts:1 [eslint(no-new-func)]',
        // Type-aware linting (#120) turns on no-implied-eval, which also sees a Function call.
        'scripts/call.ts:1 [typescript(no-implied-eval)]',
        'src/sync/build.ts:1 [eslint(no-new-func)]',
        'src/sync/build.ts:1 [typescript(no-implied-eval)]',
        'src/utils/wrap.ts:1 [eslint(no-restricted-globals)]',
      ],
    });
  });

  it('refuses a barrel file, however few modules it passes through', () => {
    expect(
      lint({
        'src/utils/a.ts': 'export const a = 1;\n',
        'src/utils/index.ts': "export * from './a';\n",
      }),
    ).toEqual({ status: 1, problems: ['src/utils/index.ts:1 [oxc(no-barrel-file)]'] });
  });

  it('refuses a module-level let everywhere but src/sync/', () => {
    const state = 'export let count = 0;\n';

    expect(
      lint({
        'src/domain/count.ts': state,
        'app/count.ts': state,
        'scripts/count.ts': state,
        'src/sync/count.ts': state,
        'src/sync/nested/count.ts': state,
      }),
    ).toEqual({
      status: 1,
      problems: [
        'app/count.ts:1 [functional(no-module-let)]',
        'scripts/count.ts:1 [functional(no-module-let)]',
        'src/domain/count.ts:1 [functional(no-module-let)]',
      ],
    });
  });

  it('refuses reassigning a read-only global, and adding to a built-in’s prototype, anywhere', () => {
    const banned = {
      'app/assign.ts': 'Object = Array;\n',
      'scripts/assign.ts': 'globalThis = {};\n',
      'src/sync/extend.ts': 'Array.prototype.last = 1;\n',
      'e2e/extend.ts': "Object.defineProperty(String.prototype, 'shout', { value: 1 });\n",
    };

    expect(lint(banned)).toEqual({
      status: 1,
      problems: [
        'app/assign.ts:1 [eslint(no-global-assign)]',
        'e2e/extend.ts:1 [eslint(no-extend-native)]',
        'scripts/assign.ts:1 [eslint(no-global-assign)]',
        'src/sync/extend.ts:1 [eslint(no-extend-native)]',
      ],
    });
  });

  it('lets code change its own object, even one with a prototype property', () => {
    const own =
      'const shapes = { prototype: { sides: 0 } };\nshapes.prototype.sides = 4;\nexport { shapes };\n';

    expect(lint({ 'src/sync/own.ts': own })).toEqual({ status: 0, problems: [] });
  });
});

// The globals only a composition root names, from #299: the global objects themselves, the
// browser's APIs, and the platform's network, randomness, timers, clock and process.
const globalObjects = ['globalThis', 'self', 'window'];
const browserGlobals = [
  'document',
  'navigator',
  'location',
  'history',
  'localStorage',
  'sessionStorage',
  'indexedDB',
  'caches',
  'confirm',
  'alert',
  'prompt',
  'matchMedia',
  'WebSocket',
  'addEventListener',
  'removeEventListener',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'requestIdleCallback',
];
const platformGlobals = [
  'crypto',
  'fetch',
  'setTimeout',
  'clearTimeout',
  'setInterval',
  'clearInterval',
  'queueMicrotask',
  'performance',
  'process',
];
const rootGlobals = [...globalObjects, ...browserGlobals, ...platformGlobals];
// The browser globals whose names read like a local's, from #437: ESLint's
// confusing-browser-globals list, less the obsolete `opera`, `defaultStatus` and `defaultstatus`,
// plus `origin`. Every file names one through `window`, so a bare name is a slip.
const mistakableGlobals = [
  'addEventListener',
  'blur',
  'close',
  'closed',
  'confirm',
  'event',
  'external',
  'find',
  'focus',
  'frameElement',
  'frames',
  'history',
  'innerHeight',
  'innerWidth',
  'length',
  'location',
  'locationbar',
  'menubar',
  'moveBy',
  'moveTo',
  'name',
  'onblur',
  'onerror',
  'onfocus',
  'onload',
  'onresize',
  'onunload',
  'open',
  'opener',
  'origin',
  'outerHeight',
  'outerWidth',
  'pageXOffset',
  'pageYOffset',
  'parent',
  'print',
  'removeEventListener',
  'resizeBy',
  'resizeTo',
  'screen',
  'screenLeft',
  'screenTop',
  'screenX',
  'screenY',
  'scroll',
  'scrollbars',
  'scrollBy',
  'scrollTo',
  'scrollX',
  'scrollY',
  'self',
  'status',
  'statusbar',
  'stop',
  'toolbar',
  'top',
];
/** `rootGlobals`, each as a file that may name a global names it: a mistakable one through `window`. */
const rootGlobalsNamed = rootGlobals.map((name) =>
  mistakableGlobals.includes(name) ? `window.${name}` : name,
);
// The clock and randomness, reached through a property of a global the rule allows.
const hiddenInputs = ['Temporal.Now.instant()', 'Math.random()'];
// Folders that aren't roots, below app/ and src/, src/domain/ among them.
const belowRoots = ['app', 'app/r/[room]/_room-view', 'app/api/_rooms', 'src/sync', 'src/domain'];

/**
 * The one intl problem `readsIn(folders, rootGlobals)` also gets in each folder: `navigator` handed
 * on, which intl/no-default-locale reports wherever it's on, below a root or not (#300).
 */
function navigatorHandedOn(folders: readonly string[]) {
  const index = rootGlobals.indexOf('navigator');
  // oxlint names a file in the root folder without a leading `./`, as `posix.join` does.
  return folders.map(
    (folder) => `${posix.join(folder, `reads${index}.ts`)}:1 [intl(no-default-locale)]`,
  );
}

/** `readsOf` for each folder in `folders`. */
function readsIn(folders: readonly string[], names: readonly string[]) {
  return Object.fromEntries(folders.flatMap((folder) => Object.entries(readsOf(folder, names))));
}

/** `readRefusals` for each folder in `folders`, sorted. */
function refusalsIn(folders: readonly string[], names: readonly string[], rule: string) {
  return folders.flatMap((folder) => readRefusals(folder, names, rule)).toSorted();
}

/** Every global and hidden input a root may name, read in one file, as `rootGlobalsNamed` names it. */
const everyGlobal = `export const reads = [${[...rootGlobalsNamed, ...hiddenInputs, 'process.env.HOME'].join(', ')}];\n`;

/** Proxy, Date, vi.stubGlobal, vi.useFakeTimers and vi.stubEnv, which no override lets a file of the app's use. */
const alwaysBanned = [
  'export const p = new Proxy({}, {});',
  'export const now = Date.now();',
  "vi.stubGlobal('fetch', undefined);",
  'vi.useFakeTimers();',
  "vi.stubEnv('TZ', 'UTC');",
  '',
].join('\n');

/**
 * `lint`, keeping only the restricted globals and properties. A computed key and a destructured
 * method also break dot-notation and the type-aware rules, which aren't what these tests check.
 */
function restrictions(files: Readonly<Record<string, string>>) {
  const { status, problems } = lint(files);
  return { status, problems: problems.filter((problem) => problem.includes('(no-restricted-')) };
}

/** A restricted global's name, or a restricted property as `object.property`. */
type Restriction = { readonly name?: string; readonly object?: string; readonly property?: string };

/**
 * The globals and properties banned by the one override whose files are `files`, by name only:
 * each copy words its messages for its own folder.
 */
function banOf(files: readonly string[]) {
  const { overrides } = parse(readFileSync(config, 'utf8')) as {
    readonly overrides: readonly {
      readonly files: readonly string[];
      readonly rules: Readonly<Record<string, readonly (string | Restriction)[]>>;
    }[];
  };
  const matching = overrides.filter(
    (override) =>
      override.files.join() === files.join() && 'no-restricted-globals' in override.rules,
  );
  expect(matching).toHaveLength(1);
  return matching.map(({ rules }) =>
    ['no-restricted-globals', 'no-restricted-properties'].map((rule) =>
      (rules[rule] ?? [])
        // The first element is the severity. A later string is a global's bare name.
        .slice(1)
        .map((entry) =>
          typeof entry === 'string' ? entry : (entry.name ?? `${entry.object}.${entry.property}`),
        ),
    ),
  );
}

describe('.oxlintrc.json’s composition-root checks', () => {
  it('refuses each global below a root in app/ and src/, src/domain/ included', () => {
    expect(lint(readsIn(belowRoots, rootGlobals))).toEqual({
      status: 1,
      problems: [
        ...refusalsIn(belowRoots, rootGlobals, 'eslint(no-restricted-globals)'),
        ...navigatorHandedOn(belowRoots),
      ].toSorted(),
    });
  });

  it('refuses the clock and randomness below a root', () => {
    expect(lint(readsIn(belowRoots, hiddenInputs))).toEqual({
      status: 1,
      problems: refusalsIn(belowRoots, hiddenInputs, 'eslint(no-restricted-properties)'),
    });
  });

  it('refuses a global read through globalThis, self or window, destructured or computed', () => {
    const reads = [
      ...['fetch', 'localStorage', 'crypto', 'Date'].flatMap((name) =>
        globalObjects.map((object) => `${object}.${name}`),
      ),
      "globalThis['fetch']",
      "self['set' + 'Timeout']",
    ];
    const files = {
      ...readsIn(['app', 'src/domain'], reads),
      'src/sync/destructured.ts': 'export const { localStorage } = globalThis;\n',
      'src/hooks/window.ts': 'export const { fetch: get } = window;\n',
    };

    expect(restrictions(files)).toEqual({
      status: 1,
      problems: [
        ...refusalsIn(['app', 'src/domain'], reads, 'eslint(no-restricted-globals)'),
        'src/hooks/window.ts:1 [eslint(no-restricted-globals)]',
        'src/sync/destructured.ts:1 [eslint(no-restricted-globals)]',
      ].toSorted(),
    });
  });

  it('refuses a member of a global, a call through one, and a typeof check', () => {
    const source = [
      'export const width = window.innerWidth;',
      'export const title = document.title;',
      "export const added = addEventListener('pagehide', () => undefined);",
      'export const server = typeof window === "undefined";',
      'export const path = location.pathname;',
      'export const timer: ReturnType<typeof setTimeout> | undefined = undefined;',
      '',
    ].join('\n');

    expect(lint({ 'app/forms.ts': source })).toEqual({
      status: 1,
      problems: [1, 2, 3, 4, 5, 6].map(
        (line) => `app/forms.ts:${line} [eslint(no-restricted-globals)]`,
      ),
    });
  });

  it('refuses the clock and randomness reached by a computed key or destructuring', () => {
    const files = {
      'app/computed.ts': "export const now = Temporal['Now'].instant();\n",
      'app/destructured.ts': 'export const { random } = Math;\n',
      'src/sync/computed.ts': "export const r = Math['random']();\n",
    };

    expect(restrictions(files)).toEqual({
      status: 1,
      problems: [
        'app/computed.ts:1 [eslint(no-restricted-properties)]',
        'app/destructured.ts:1 [eslint(no-restricted-properties)]',
        'src/sync/computed.ts:1 [eslint(no-restricted-properties)]',
      ],
    });
  });

  it('refuses process.env as process, and as the environment, however it’s read', () => {
    const reads = ['process.env.HOME', "process.env['HOME']", "process['env']"];
    const files = {
      ...readsOf('src/sync', reads),
      'src/sync/destructured.ts': 'export const { env } = process;\n',
    };

    expect(restrictions(files)).toEqual({
      status: 1,
      problems: [
        ...readRefusals('src/sync', reads, 'eslint(no-restricted-globals)'),
        ...readRefusals('src/sync', reads, 'eslint(no-restricted-properties)'),
        'src/sync/destructured.ts:1 [eslint(no-restricted-globals)]',
        'src/sync/destructured.ts:1 [eslint(no-restricted-properties)]',
      ].toSorted(),
    });
  });

  it('lets code below a root log, time out a request, and use a parameter named like a global', () => {
    const allowed = [
      "console.warn('here')",
      'AbortSignal.timeout(1000)',
      "['here'].map((fetch) => fetch)",
      "['here'].map((location) => location)",
      "Temporal.PlainDate.from('2026-01-01')",
      'Math.max(1, 2)',
    ];

    expect(lint(readsIn(belowRoots, allowed))).toEqual({ status: 0, problems: [] });
  });

  it('lets each root, test, test helper, setup file and polyfill name a global', () => {
    const exempt = [
      'app/api/rooms/route.ts',
      'app/r/[room]/page.tsx',
      'app/page.tsx',
      'app/r/[room]/layout.tsx',
      'app/r/[room]/_room-view/RoomView.root.tsx',
      'app/page.test.ts',
      'app/r/[room]/_room-view/Field.browser.test.tsx',
      'src/sync/store.test.ts',
      'src/sync/store.testing.ts',
      'app/r/[room]/_room-view/fakes.testing.tsx',
      'app/browser-tests.setup.ts',
      'app/service-tests.global-setup.ts',
      'src/polyfills/temporal.ts',
      'src/polyfills/temporal.setup.ts',
    ];

    // The intl rules stay on in all but the roots, so `navigator` handed on is reported there.
    const roots = new Set([
      'app/api/rooms/route.ts',
      'app/r/[room]/page.tsx',
      'app/page.tsx',
      'app/r/[room]/layout.tsx',
      'app/r/[room]/_room-view/RoomView.root.tsx',
    ]);
    // A browser test runs on simulated time (#438), and a test helper works on it too (#472), so
    // their three timers that wait for time to pass, `setTimeout`, `setInterval` and
    // `requestIdleCallback`, are reported there too.
    const onSimulatedTime = [
      'app/r/[room]/_room-view/Field.browser.test.tsx',
      'src/sync/store.testing.ts',
      'app/r/[room]/_room-view/fakes.testing.tsx',
    ];
    expect(lint(Object.fromEntries(exempt.map((path) => [path, everyGlobal])))).toEqual({
      status: 1,
      problems: [
        ...exempt
          .filter((path) => !roots.has(path))
          .map((path) => `${path}:1 [intl(no-default-locale)]`),
        ...onSimulatedTime.flatMap((path) =>
          Array.from({ length: 3 }, () => `${path}:1 [motion(no-real-time)]`),
        ),
      ].toSorted(),
    });
  });

  it('still refuses Proxy, Date and the vi bans in a root, a test and a polyfill', () => {
    const files = {
      'app/r/[room]/_room-view/RoomView.root.tsx': alwaysBanned,
      'app/page.test.ts': alwaysBanned,
      'src/polyfills/temporal.ts': alwaysBanned,
    };

    expect(lint(files)).toEqual({
      status: 1,
      problems: Object.keys(files)
        .flatMap((path) => [
          `${path}:1 [eslint(no-restricted-globals)]`,
          `${path}:2 [eslint(no-restricted-globals)]`,
          `${path}:3 [eslint(no-restricted-properties)]`,
          `${path}:4 [eslint(no-restricted-properties)]`,
          `${path}:5 [eslint(no-restricted-properties)]`,
        ])
        .toSorted(),
    });
  });

  it('refuses a global in a file named like a root or a setup file, outside where they live', () => {
    const lookalikes = [
      'src/sync/route.ts',
      'src/components/page.tsx',
      'src/hooks/layout.tsx',
      'src/components/Room.root.tsx',
      'app/r/[room]/_room-view/RoomView.root.ts',
      'app/api/rooms/route.tsx',
      'app/polyfills/temporal.ts',
      'src/sync/store.test-helpers.ts',
      // Only the four setup files are exempt, by path, not any file named like one.
      'app/r/[room]/_room-view/room.setup.ts',
      'src/sync/sync.global-setup.ts',
      'app/api/browser-tests.setup.ts',
    ];

    expect(
      lint(Object.fromEntries(lookalikes.map((path) => [path, 'export const f = fetch;\n']))),
    ).toEqual({
      status: 1,
      problems: lookalikes.map((path) => `${path}:1 [eslint(no-restricted-globals)]`).toSorted(),
    });
  });

  it('keeps the full ban on src/domain/’s tests and test helpers', () => {
    const files = {
      'src/domain/id.test.ts': 'export const id = crypto.randomUUID();\n',
      'src/domain/receipt/seed.testing.ts': 'export const f = globalThis.fetch;\n',
      'src/domain/clock.test.ts': 'export const now = Temporal.Now.instant();\n',
      'src/domain/stub.test.ts': "vi.stubGlobal('fetch', undefined);\n",
    };

    expect(lint(files)).toEqual({
      status: 1,
      problems: [
        'src/domain/clock.test.ts:1 [eslint(no-restricted-properties)]',
        'src/domain/id.test.ts:1 [eslint(no-restricted-globals)]',
        'src/domain/receipt/seed.testing.ts:1 [eslint(no-restricted-globals)]',
        'src/domain/stub.test.ts:1 [eslint(no-restricted-properties)]',
      ],
    });
  });

  it('applies the same ban to src/domain/ as to the rest of app/ and src/', () => {
    expect(banOf(['src/domain/**'])).toEqual(banOf(['app/**', 'src/**']));
  });

  it('refuses vi.stubGlobal in a test anywhere, called or destructured', () => {
    const files = {
      'app/r/[room]/_room-view/Field.browser.test.tsx': "vi.stubGlobal('fetch', undefined);\n",
      'src/sync/store.test.ts': 'export const { stubGlobal } = vi;\n',
      'scripts/tool.test.ts': "vi['stubGlobal']('fetch', undefined);\n",
      'e2e/steps.test.ts': "vi.stubGlobal('fetch', undefined);\n",
    };

    expect(restrictions(files)).toEqual({
      status: 1,
      problems: Object.keys(files)
        .map((path) => `${path}:1 [eslint(no-restricted-properties)]`)
        .toSorted(),
    });
  });

  it('refuses a global in the files the temporary #299 override exempted, since its last PR removed it', () => {
    const files = {
      'app/api/_request-limits/rateLimit.ts': 'export const p = performance;\n',
      'src/env.ts': 'export const p = performance;\n',
    };

    expect(lint(files)).toEqual({
      status: 1,
      problems: [
        'app/api/_request-limits/rateLimit.ts:1 [eslint(no-restricted-globals)]',
        'src/env.ts:1 [eslint(no-restricted-globals)]',
      ],
    });
  });

  it('leaves the folders outside app/ and src/ free to name them', () => {
    const folders = ['scripts', 'e2e', '.'];

    // Only the intl rules, which cover every folder, report `navigator` handed on.
    expect(lint(readsIn(folders, [...rootGlobalsNamed, ...hiddenInputs]))).toEqual({
      status: 1,
      problems: navigatorHandedOn(folders).toSorted(),
    });
  });

  it('names core and shell in each message, and what to do instead', () => {
    const { status, output } = runOxlint({
      'app/a.ts': 'export const a = globalThis;\n',
      'app/b.ts': 'export const b = document;\n',
      'app/c.ts': 'export const c = fetch;\n',
      'app/d.ts': 'export const d = process;\n',
      'app/e.ts': 'export const e = location;\n',
    });

    expect(status).toBe(1);
    expect(output).toContain(
      "app/a.ts:1:18: Unexpected use of 'globalThis'. Only a composition root names a global, and reading one through globalThis, self or window still names it. Take what you need as an argument from the root that builds this code (core and shell, docs/engineering/code-design-principles.md).",
    );
    expect(output).toContain(
      "app/b.ts:1:18: Unexpected use of 'document'. Only a composition root names a global. Take this browser API, or what an adapter builds from it, as an argument from the root that builds this code (core and shell, docs/engineering/code-design-principles.md, and docs/engineering/react.md).",
    );
    expect(output).toContain(
      "app/c.ts:1:18: Unexpected use of 'fetch'. Only a composition root names a global. Take the network, a scheduler, the clock or randomness as an argument from the root that builds this code (core and shell, docs/engineering/code-design-principles.md).",
    );
    expect(output).toContain(
      "app/d.ts:1:18: Unexpected use of 'process'. Only a composition root names a global. Take what this code needs from the process as an argument from the root that builds this code (core and shell, docs/engineering/code-design-principles.md).",
    );
    expect(output).toContain(
      "app/e.ts:1:18: Unexpected use of 'location'. Only a composition root names a global. Read the URL through next/navigation, or take this as an argument from the root that builds this code (core and shell, docs/engineering/code-design-principles.md, and docs/engineering/react.md).",
    );
  });

  it('gives src/domain/ its own messages, which name no props, contexts or next', () => {
    const { status, output } = runOxlint({
      'src/domain/a.ts': 'export const a = globalThis;\n',
      'src/domain/b.ts': 'export const b = location;\n',
      'src/domain/c.ts': 'export const c = crypto;\n',
    });

    expect(status).toBe(1);
    expect(output).toContain(
      "src/domain/a.ts:1:18: Unexpected use of 'globalThis'. src/domain/ has no effects: take what this gives as an argument, and let the shell pass it in. Reading a global through globalThis, self or window still names it (core and shell, docs/engineering/code-design-principles.md).",
    );
    expect(output).toContain(
      "src/domain/b.ts:1:18: Unexpected use of 'location'. src/domain/ has no effects: take what this gives as an argument, and let the shell pass it in (core and shell, docs/engineering/code-design-principles.md).",
    );
    expect(output).toContain(
      "src/domain/c.ts:1:18: Unexpected use of 'crypto'. src/domain/ has no hidden inputs: take the time or the random value as an argument, and let the shell pass it in (core and shell, docs/engineering/code-design-principles.md).",
    );
  });

  it('refuses vi.useFakeTimers in a test anywhere, even where a global may be named', () => {
    const files = {
      'app/r/[room]/_room-view/Toast.browser.test.tsx': 'vi.useFakeTimers();\n',
      'app/r/[room]/_room-view/RoomView.root.tsx': 'vi.useFakeTimers();\n',
      'src/sync/store.test.ts': 'export const { useFakeTimers } = vi;\n',
      'src/domain/clock.test.ts': 'vi.useFakeTimers();\n',
      'src/polyfills/temporal.test.ts': 'vi.useFakeTimers();\n',
      'scripts/tool.test.ts': "vi['useFakeTimers']();\n",
      'e2e/steps.test.ts': 'vi.useFakeTimers();\n',
    };

    expect(restrictions(files)).toEqual({
      status: 1,
      problems: Object.keys(files)
        .map((path) => `${path}:1 [eslint(no-restricted-properties)]`)
        .toSorted(),
    });
  });

  it("lets Convex's tests use fake timers, and refuses them the rest", () => {
    // Convex's test library reads the clock and the timers itself, so a test can't pass it a fake
    // of either, and its guide moves a scheduled function's time with Vitest's fake timers.
    const allowed = {
      'convex/presence.test.ts': 'vi.useFakeTimers();\n',
      'convex/model/rooms.test.ts': 'vi.useFakeTimers();\n',
    };
    const refused = {
      'convex/presence.ts': 'vi.useFakeTimers();\n',
      'convex/rooms.test.ts': "vi.stubGlobal('fetch', undefined);\n",
      'convex/rooms.property.test.ts': "vi.stubEnv('TZ', 'UTC');\n",
      'convex/model/presence.test.ts': 'export const now = globalThis.Date.now();\n',
      'src/sync/convexRoom.test.ts': 'vi.useFakeTimers();\n',
    };

    // Every rule, not only the bans: a file that uses them is otherwise clean.
    expect(lint(allowed)).toEqual({ status: 0, problems: [] });
    expect(restrictions(refused)).toEqual({
      status: 1,
      problems: Object.keys(refused)
        .map((path) => `${path}:1 [eslint(no-restricted-properties)]`)
        .toSorted(),
    });
  });

  it('refuses vi.stubEnv in a test anywhere, even where a global may be named', () => {
    // #300: a test passes the variables, or the locale and time zone, rather than changing them.
    const files = {
      'app/r/[room]/_room-view/Toast.browser.test.tsx': "vi.stubEnv('TZ', 'UTC');\n",
      'app/r/[room]/_room-view/RoomView.root.tsx': "vi.stubEnv('TZ', 'UTC');\n",
      'src/sync/store.test.ts': 'export const { stubEnv } = vi;\n',
      'src/domain/meal.test.ts': "vi.stubEnv('TZ', 'UTC');\n",
      'src/polyfills/temporal.test.ts': "vi.stubEnv('TZ', 'UTC');\n",
      'scripts/tool.test.ts': "vi['stubEnv']('TZ', 'UTC');\n",
      'e2e/steps.test.ts': "vi.stubEnv('TZ', 'UTC');\n",
    };

    expect(restrictions(files)).toEqual({
      status: 1,
      problems: Object.keys(files)
        .map((path) => `${path}:1 [eslint(no-restricted-properties)]`)
        .toSorted(),
    });
  });

  it('refuses vi.stubEnv reached by another name, which only vi/by-name sees', () => {
    const files = {
      'app/r/[room]/_room-view/Toast.browser.test.tsx':
        "import { vi as v } from 'vitest';\nv.stubEnv('TZ', 'UTC');\n",
      'src/domain/meal.test.ts': "import { vitest } from 'vitest';\nvitest.stubEnv('TZ', 'UTC');\n",
      'scripts/tool.test.ts': "import * as vt from 'vitest';\nvt.vi.stubEnv('TZ', 'UTC');\n",
      'e2e/steps.test.ts': "import { vi } from 'vitest';\nconst w = vi;\nw.stubEnv('TZ', 'UTC');\n",
    };

    const { status, problems } = lint(files);

    expect(status).toBe(1);
    expect(problems.filter((problem) => problem.includes('(no-restricted-'))).toEqual([]);
    expect(problems.filter((problem) => problem.includes('(by-name)'))).toEqual([
      'app/r/[room]/_room-view/Toast.browser.test.tsx:1 [vi(by-name)]',
      'e2e/steps.test.ts:2 [vi(by-name)]',
      'scripts/tool.test.ts:1 [vi(by-name)]',
      'src/domain/meal.test.ts:1 [vi(by-name)]',
    ]);
  });

  it('refuses each way of reaching vi by another name, in a test anywhere', () => {
    // #299: the bans on vi.stubGlobal, vi.useFakeTimers and vi.stubEnv follow only the name vi.
    const files = {
      'app/r/[room]/_room-view/Toast.browser.test.tsx':
        "import { vi as v } from 'vitest';\nv.useFakeTimers();\n",
      'src/sync/store.test.ts': "import { vitest } from 'vitest';\nvitest.useFakeTimers();\n",
      'scripts/tool.test.ts': "import * as vt from 'vitest';\nvt.vi.useFakeTimers();\n",
      'e2e/steps.test.ts': "import { vi } from 'vitest';\nconst w = vi;\nw.useFakeTimers();\n",
    };

    const { status, problems } = lint(files);

    expect(status).toBe(1);
    expect(problems.filter((problem) => problem.includes('(by-name)'))).toEqual([
      'app/r/[room]/_room-view/Toast.browser.test.tsx:1 [vi(by-name)]',
      'e2e/steps.test.ts:2 [vi(by-name)]',
      'scripts/tool.test.ts:1 [vi(by-name)]',
      'src/sync/store.test.ts:1 [vi(by-name)]',
    ]);
  });

  it('names core and shell when refusing the environment, the clock or a vi ban', () => {
    const { status, output } = runOxlint(
      {
        'src/sync/env.ts': 'export const e = process.env.HOME;\n',
        'src/sync/now.ts': 'export const n = Temporal.Now.instant();\n',
        'src/sync/stub.test.ts': "vi.stubGlobal('fetch', undefined);\n",
        'src/sync/timers.test.ts': 'vi.useFakeTimers();\n',
        'src/sync/env.test.ts': "vi.stubEnv('TZ', 'UTC');\n",
      },
      'json',
    );

    expect(status).toBe(1);
    expect(output).toContain(
      `"help": "Only a composition root reads the environment. The root passes process.env to src/env.ts's parsers, and hands the checked values down (core and shell, docs/engineering/code-design-principles.md, and docs/engineering/types-and-schemas.md)."`,
    );
    expect(output).toContain(
      `"help": "Only a composition root names a global. Take the time, a clock or a random value as an argument from the root that builds this code (core and shell, docs/engineering/code-design-principles.md)."`,
    );
    expect(output).toContain(
      `"help": "Pass the code a fake instead of replacing a global, which every module that names it would see (core and shell, docs/engineering/code-design-principles.md, and docs/engineering/testing/testing-conventions.md)."`,
    );
    expect(output).toContain(
      `"help": "Pass the code a fake scheduler or clock, and advance it by hand. Fake timers replace the timer globals, which every module that names them would see (core and shell, docs/engineering/code-design-principles.md, and docs/engineering/testing/testing-conventions.md)."`,
    );
    expect(output).toContain(
      `"help": "Pass the code the variables, or the value it needs, instead of changing process.env, which every module that reads it would see (core and shell, docs/engineering/code-design-principles.md, and docs/engineering/testing/testing-conventions.md)."`,
    );
  });
});

describe('.oxlintrc.json’s mistakable browser globals (#437)', () => {
  // One of each kind of file: roots, code below a root, src/domain/, tests, test helpers, stories,
  // setup files, polyfills, and the folders outside app/ and src/.
  const everyKind = [
    'app/page.tsx',
    'app/api/rooms/route.ts',
    'app/r/[room]/_room-view/RoomView.root.tsx',
    'app/r/[room]/_room-view/RoomView.tsx',
    'app/page.test.ts',
    'app/browser-tests.setup.ts',
    'src/components/ui/Sheet.tsx',
    'src/components/ui/Sheet.testing.tsx',
    'src/components/ui/Sheet.stories.tsx',
    'src/components/ui/Sheet.browser.test.tsx',
    'src/domain/split.ts',
    'src/domain/split.test.ts',
    'src/polyfills/temporal.ts',
    'e2e/steps/room.ts',
    'e2e/thisMachine.test.ts',
    'scripts/tool.ts',
    '.storybook/preview.ts',
    'vitest.config.ts',
    'postcss.config.js',
    'scripts/tool.mjs',
  ];

  it('refuses a bare stop(); in src/, and says to write window.stop if that’s meant', () => {
    const { status, output } = runOxlint({
      'src/components/ui/Sheet.testing.tsx': 'export function rises(): void {\n  stop();\n}\n',
    });

    expect(status).toBe(1);
    expect(output).toContain(
      "src/components/ui/Sheet.testing.tsx:2:3: Unexpected use of 'stop'. Nothing in scope is named stop, so this is the global stop (window.stop in a browser). Write window.stop if that's meant; otherwise declare or import the local you meant (docs/engineering/code-design-principles.md).",
    );
  });

  it('says nothing declares window.find, rather than to write it, where a global may be named', () => {
    const { status, output } = runOxlint({ 'scripts/tool.mjs': 'find();\n' });

    expect(status).toBe(1);
    expect(output).toContain(
      "scripts/tool.mjs:1:1: Unexpected use of 'find'. Nothing in scope is named find, and no browser types declare window.find; declare or import the local you meant (docs/engineering/code-design-principles.md).",
    );
  });

  it('says below a root, where window is refused too, to take the global from the root', () => {
    const { status, output } = runOxlint({
      'src/components/ui/Sheet.tsx': 'export function rises(): void {\n  stop();\n}\n',
      'src/domain/split.ts': 'export function split(): void {\n  stop();\n}\n',
    });
    const message =
      "Unexpected use of 'stop'. Nothing in scope is named stop, so this is the global stop (window.stop in a browser), which only a composition root may name. Declare or import the local you meant, or take it from the root (core and shell, docs/engineering/code-design-principles.md).";

    expect(status).toBe(1);
    expect(output).toContain(`src/components/ui/Sheet.tsx:2:3: ${message}`);
    expect(output).toContain(`src/domain/split.ts:2:3: ${message}`);
  });

  it('refuses each mistakable global, bare, in every kind of file', () => {
    const reads = `export const reads = [\n${mistakableGlobals.map((name) => `  ${name},\n`).join('')}];\n`;

    expect(restrictions(Object.fromEntries(everyKind.map((path) => [path, reads])))).toEqual({
      status: 1,
      problems: everyKind
        .flatMap((path) =>
          mistakableGlobals.map(
            (_, index) => `${path}:${index + 2} [eslint(no-restricted-globals)]`,
          ),
        )
        .toSorted(),
    });
  });

  it('lets a local, a parameter or an import of the same name, and window.stop where a global may be', () => {
    const files = {
      'src/components/ui/Sheet.testing.tsx':
        'function stop(): void {}\nexport function rises(): void {\n  stop();\n}\n',
      'src/domain/greet.ts': 'export function greet(name: string): string {\n  return name;\n}\n',
      'e2e/steps/close.ts': 'export function close(): void {}\n',
      'e2e/steps/room.ts': "import { close } from './close';\n\nclose();\n",
      'app/page.test.ts': 'window.stop();\n',
      'scripts/tool.ts': 'export const named = window.name;\n',
    };

    expect(lint(files)).toEqual({ status: 0, problems: [] });
  });

  it('keeps every name in each list of restricted globals, so no override drops one', () => {
    type Rules = Readonly<Record<string, readonly (string | Restriction)[] | undefined>>;
    const { rules, overrides } = parse(readFileSync(config, 'utf8')) as {
      readonly rules: Rules;
      readonly overrides: readonly { readonly rules: Rules }[];
    };
    // Any key that names the rule, `eslint/no-restricted-globals` included, so a prefixed key in a
    // later override can't drop the list unseen.
    const lists = [rules, ...overrides.map((override) => override.rules)].flatMap((set) =>
      Object.entries(set)
        .filter(([key]) => key.endsWith('no-restricted-globals'))
        .map(([, list]) => list ?? []),
    );

    expect(lists).toHaveLength(4);
    for (const list of lists) {
      // The first element is the severity. A later string is a global's bare name.
      const names = list.slice(1).map((entry) => (typeof entry === 'string' ? entry : entry.name));
      expect(names).toEqual(expect.arrayContaining(mistakableGlobals));
    }
  });
});

describe('intl/no-default-locale and intl/no-default-time-zone, from scripts/lint/intl.ts', () => {
  /**
   * A format given no locale on line 1, a date format given no time zone on line 2, the browser's
   * language on line 3, and the runtime's time zone on line 4.
   */
  const readsDefaults = [
    'export const price = new Intl.NumberFormat().format(1);',
    "export const time = new Intl.DateTimeFormat('en-US', { timeStyle: 'short' }).format(0);",
    'export const language = navigator.language;',
    'export const zone = Temporal.Now.timeZoneId();',
    '',
  ].join('\n');

  /** The intl plugin's problems among `files`' problems. */
  function intlProblems(files: Readonly<Record<string, string>>) {
    return lint(files).problems.filter((problem) => problem.includes('[intl('));
  }

  /** The four problems `readsDefaults` gives in each of `paths`. */
  function allIn(paths: readonly string[]) {
    return paths
      .flatMap((path) => [
        `${path}:1 [intl(no-default-locale)]`,
        `${path}:2 [intl(no-default-time-zone)]`,
        `${path}:3 [intl(no-default-locale)]`,
        `${path}:4 [intl(no-default-time-zone)]`,
      ])
      .toSorted();
  }

  it('reports a default locale or time zone in app/, src/, scripts/ and e2e/, tests and stories included', () => {
    const paths = [
      'app/r/[room]/_room-view/Price.tsx',
      'app/r/[room]/_room-view/Price.browser.test.tsx',
      'app/r/[room]/_room-view/Price.stories.tsx',
      'app/r/[room]/_room-view/price.testing.ts',
      'src/domain/receipt/meal.ts',
      'src/domain/receipt/meal.test.ts',
      'src/sync/store.ts',
      'scripts/tool.ts',
      'e2e/steps.ts',
    ];
    expect(intlProblems(Object.fromEntries(paths.map((path) => [path, readsDefaults])))).toEqual(
      allIn(paths),
    );
  });

  it('lets a composition root read the default locale and time zone, to pass them down', () => {
    expect(
      intlProblems({
        'app/r/[room]/_room-view/RoomView.root.tsx': readsDefaults,
        'app/r/[room]/page.tsx': readsDefaults,
        'app/layout.tsx': readsDefaults,
        'app/api/rooms/route.ts': readsDefaults,
      }),
    ).toEqual([]);
  });

  it("still reports a root's test, and a file named like a root outside app/", () => {
    const paths = [
      'app/r/[room]/_room-view/RoomView.root.test.tsx',
      'app/r/[room]/page.test.tsx',
      'src/sync/Store.root.tsx',
      'src/page.tsx',
    ];
    expect(intlProblems(Object.fromEntries(paths.map((path) => [path, readsDefaults])))).toEqual(
      allIn(paths),
    );
  });

  it('says to take the locale and the time zone from the root', () => {
    const { status, output } = runOxlint({ 'src/sync/store.ts': readsDefaults }, 'json');

    expect(status).toBe(1);
    expect(output).toContain(
      "`Intl.NumberFormat` reads the runtime's default locale when it's given none. Take the locale as an argument from the root that builds this code, and pass it here (core and shell, docs/engineering/code-design-principles.md). A test or a story passes a fixed one.",
    );
    expect(output).toContain(
      "`Intl.DateTimeFormat` reads the runtime's default time zone when its options name none. Take the time zone as an argument from the root that builds this code, and pass it as `timeZone` (core and shell, docs/engineering/code-design-principles.md). A plain date or time reads the same in any zone, so pass it 'UTC'.",
    );
  });
});

describe('render/no-parse, from scripts/lint/render.ts', () => {
  /** A component that parses while it renders. */
  const parsesInRender =
    'export function When({ text }: { readonly text: string }): string {\n  return JSON.parse(text);\n}\n';

  /** The render plugin's problems among `files`' problems. */
  function renderProblems(files: Readonly<Record<string, string>>) {
    return lint(files).problems.filter((problem) => problem.includes('[render('));
  }

  it('reports parsing while a component renders in app/', () => {
    expect(
      renderProblems({ 'app/When.tsx': parsesInRender, 'app/r/[room]/When.tsx': parsesInRender }),
    ).toEqual(['app/When.tsx:2 [render(no-parse)]', 'app/r/[room]/When.tsx:2 [render(no-parse)]']);
  });

  it('leaves the rest of the code, and tests, alone, as the owner decided', () => {
    expect(
      renderProblems({
        'src/components/When.tsx': parsesInRender,
        'src/hooks/When.tsx': parsesInRender,
        'src/domain/When.tsx': parsesInRender,
        'src/sync/When.tsx': parsesInRender,
        'app/When.test.tsx': parsesInRender,
        'app/When.browser.test.tsx': parsesInRender,
      }),
    ).toEqual([]);
  });

  it('honours a disable comment on the next line only', () => {
    const source = [
      'export function Room({ segment }: { readonly segment: string }): string {',
      '  // oxlint-disable-next-line render/no-parse -- the route segment enters here',
      '  const id: string = JSON.parse(segment);',
      '  return id + String(JSON.parse(segment));',
      '}',
      '',
    ].join('\n');
    expect(renderProblems({ 'app/Room.tsx': source })).toEqual([
      'app/Room.tsx:4 [render(no-parse)]',
    ]);
  });
});

describe('naming/no-library-words, from scripts/lint/naming.ts', () => {
  /**
   * The owner's words, each in a name or a union's case, one file each, under `folder`. `z` is
   * undeclared, since the rule knows z.enum and z.literal by their names.
   */
  function libraryWordsIn(folder: string) {
    return {
      [`${folder}/a.ts`]: 'export const peers: readonly string[] = [];\n',
      [`${folder}/b.ts`]: 'export type Awareness = string;\n',
      [`${folder}/c.ts`]: 'export const presence = 1;\n',
      [`${folder}/d.ts`]: 'export const clientId = 1;\n',
      [`${folder}/e.ts`]: "export type Status = 'online' | 'disconnected';\n",
      [`${folder}/f.ts`]: 'export const liveblocksRoom = 1;\n',
      [`${folder}/g.ts`]: 'export const yjsDoc = 1;\n',
      [`${folder}/h.ts`]: "export const status = z.enum(['online', 'disconnected']);\n",
      [`${folder}/i.ts`]: "export const gone = z.literal('disconnected');\n",
      [`${folder}/j.ts`]: "export const statuses = ['online', 'disconnected'] as const;\n",
      [`${folder}/k.ts`]: 'export const convexRoom = 1;\n',
    };
  }

  /** The naming plugin's problems among `files`' problems. */
  function namingProblems(files: Readonly<Record<string, string>>) {
    return lint(files).problems.filter((problem) => problem.includes('[naming('));
  }

  it('reports each of the owner’s words in src/domain/, its tests included', () => {
    expect(
      namingProblems({
        ...libraryWordsIn('src/domain/room'),
        'src/domain/room/a.test.ts': 'export const peers: readonly string[] = [];\n',
      }),
    ).toEqual(
      ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'a.test']
        .map((name) => `src/domain/room/${name}.ts:1 [naming(no-library-words)]`)
        .toSorted(),
    );
  });

  it('leaves the adapters and the app free to use a library’s words', () => {
    expect(
      namingProblems({
        ...libraryWordsIn('src/sync'),
        ...libraryWordsIn('src/services'),
        ...libraryWordsIn('app/r'),
      }),
    ).toEqual([]);
  });
});

describe('ambient/no-global-declarations, from scripts/lint/ambient.ts', () => {
  /** A root publishing a type from src/sync/ to every file, as the fourth review of #377 found. */
  const publishes =
    "import type { K } from '@/sync/store';\ndeclare global {\n  type SyncK = K;\n}\n";

  /** A1: a script-style declaration file importing inside a module declaration. */
  const scriptStyle =
    "declare module 'x' {\n  import type { K } from '@/sync/store';\n  global {\n    type SyncK = K;\n  }\n}\n";

  /** A module publishing its exports as a global namespace, as the fifth review of #377 found. */
  const umd = "export type { K } from '@/sync/store';\nexport as namespace SyncNS;\n";

  /** A script-style declaration file, whose every declaration is global. */
  const scriptDeclarations = 'type Leak = string;\n';

  /** The ambient plugin's problems among `files`' problems. */
  function ambientProblems(files: Readonly<Record<string, string>>) {
    return lint(files).problems.filter((problem) => problem.includes('[ambient('));
  }

  it('reports each block, UMD global and script-style .d.ts in every folder, roots, tests, stories and setup files included', () => {
    expect(
      ambientProblems({
        'app/r/View.root.tsx': publishes,
        'app/r/page.tsx': publishes,
        'app/r/View.stories.tsx': publishes,
        'app/browser.setup.ts': publishes,
        'src/sync/store.test.ts': publishes,
        'app/leak.d.ts': scriptStyle,
        'e2e/leak.ts': publishes,
        'scripts/leak.ts': publishes,
        'leak.config.ts': publishes,
        'types/leak.d.ts': umd,
        'src/leak.d.ts': scriptDeclarations,
        'app/types.d.ts': `export {};\n${scriptDeclarations}`,
      }),
    ).toEqual([
      'app/browser.setup.ts:2 [ambient(no-global-declarations)]',
      // Once as a script-style .d.ts, once for its `declare module`.
      'app/leak.d.ts:1 [ambient(no-global-declarations)]',
      'app/leak.d.ts:1 [ambient(no-global-declarations)]',
      'app/leak.d.ts:3 [ambient(no-global-declarations)]',
      'app/r/View.root.tsx:2 [ambient(no-global-declarations)]',
      'app/r/View.stories.tsx:2 [ambient(no-global-declarations)]',
      'app/r/page.tsx:2 [ambient(no-global-declarations)]',
      'e2e/leak.ts:2 [ambient(no-global-declarations)]',
      'leak.config.ts:2 [ambient(no-global-declarations)]',
      'scripts/leak.ts:2 [ambient(no-global-declarations)]',
      'src/leak.d.ts:1 [ambient(no-global-declarations)]',
      'src/sync/store.test.ts:2 [ambient(no-global-declarations)]',
      'types/leak.d.ts:2 [ambient(no-global-declarations)]',
    ]);
  });

  it('honours a disable comment, with a reason, on the next line only, not a block nested in it', () => {
    const source = [
      'export {};',
      "// oxlint-disable-next-line ambient/no-global-declarations -- Vitest's commands are typed this way",
      "declare module 'vitest/browser' {",
      '  interface BrowserCommands { readonly reduce: () => Promise<void> }',
      '  global { type Nested = string; }',
      '}',
      'declare global {',
      '  type Leak = string;',
      '}',
      '',
    ].join('\n');
    expect(ambientProblems({ 'app/browser-commands.d.ts': source })).toEqual([
      // A block nested in the disabled one starts on a line of its own, so it's still reported.
      'app/browser-commands.d.ts:5 [ambient(no-global-declarations)]',
      'app/browser-commands.d.ts:7 [ambient(no-global-declarations)]',
    ]);
  });
});

describe('motion/no-wait, from scripts/lint/motion.ts', () => {
  /** A test that sleeps, on its second line. */
  const sleeps =
    'export async function slept() {\n  await new Promise((resolve) => setTimeout(resolve, 600));\n}\n';

  /** `motion/no-wait`'s problems among `files`' problems. */
  function motionProblems(files: Readonly<Record<string, string>>) {
    return lint(files).problems.filter((problem) => problem.includes('[motion(no-wait)]'));
  }

  it('reports a wait of its own in a motion test, of either extension, at any depth', () => {
    expect(
      motionProblems({
        'app/Card.motion.browser.test.ts': sleeps,
        'app/r/[room]/Card.motion.browser.test.tsx': sleeps,
      }),
    ).toEqual([
      'app/Card.motion.browser.test.ts:2 [motion(no-wait)]',
      'app/Card.motion.browser.test.ts:2 [motion(no-wait)]',
      'app/r/[room]/Card.motion.browser.test.tsx:2 [motion(no-wait)]',
      'app/r/[room]/Card.motion.browser.test.tsx:2 [motion(no-wait)]',
    ]);
  });

  it('leaves other tests and the helpers motion tests import alone', () => {
    expect(
      motionProblems({
        'app/Card.browser.test.tsx': sleeps,
        'app/Card.reduced-motion.browser.test.tsx': sleeps,
        'app/Card.testing.ts': sleeps,
        'app/Card.motion.testing.ts': sleeps,
        'app/r/[room]/Card.motion.testing.tsx': sleeps,
        'app/Card.test.ts': sleeps,
      }),
    ).toEqual([]);
  });
});

describe('motion/no-real-time, from scripts/lint/motion.ts', () => {
  /** A test that sleeps, on its second line. */
  const sleeps =
    'export async function slept() {\n  await new Promise((resolve) => setTimeout(resolve, 600));\n}\n';

  /** `motion/no-real-time`'s problems among `files`' problems. */
  function realTimeProblems(files: Readonly<Record<string, string>>) {
    return lint(files).problems.filter((problem) => problem.includes('[motion(no-real-time)]'));
  }

  it('reports a wait on real time in a browser test, of either extension, at any depth', () => {
    expect(
      realTimeProblems({
        'app/Card.browser.test.ts': sleeps,
        'app/r/[room]/Card.browser.test.tsx': sleeps,
        'app/Card.reduced-motion.browser.test.tsx': sleeps,
      }),
    ).toEqual([
      'app/Card.browser.test.ts:2 [motion(no-real-time)]',
      'app/Card.reduced-motion.browser.test.tsx:2 [motion(no-real-time)]',
      'app/r/[room]/Card.browser.test.tsx:2 [motion(no-real-time)]',
    ]);
  });

  it('reports a wait on real time in a test helper, of either extension, at any depth', () => {
    expect(
      realTimeProblems({
        'app/Card.testing.ts': sleeps,
        'app/r/[room]/Card.testing.tsx': sleeps,
        'src/components/ui/Card.page.testing.tsx': sleeps,
        'src/components/ui/Card.testing.browser.test.tsx': sleeps,
        // A browser test of a motion helper, which runs on simulated time.
        'src/components/ui/Card.motion.testing.browser.test.tsx': sleeps,
      }),
    ).toEqual([
      'app/Card.testing.ts:2 [motion(no-real-time)]',
      'app/r/[room]/Card.testing.tsx:2 [motion(no-real-time)]',
      'src/components/ui/Card.motion.testing.browser.test.tsx:2 [motion(no-real-time)]',
      'src/components/ui/Card.page.testing.tsx:2 [motion(no-real-time)]',
      'src/components/ui/Card.testing.browser.test.tsx:2 [motion(no-real-time)]',
    ]);
  });

  it('refuses a wait on the browser’s own scrolling in a test helper, but not in a browser test', () => {
    /** A wait for a scroll's end, on its second line. */
    const scrollEnds =
      "export function ended() {\n  return new Promise((resolve) => document.addEventListener('scrollend', resolve));\n}\n";
    expect(
      realTimeProblems({
        'app/Card.testing.ts': scrollEnds,
        'app/r/[room]/Card.testing.tsx': scrollEnds,
        'app/Card.browser.test.tsx': scrollEnds,
        'app/Card.motion.testing.ts': scrollEnds,
      }),
    ).toEqual([
      'app/Card.testing.ts:2 [motion(no-real-time)]',
      'app/r/[room]/Card.testing.tsx:2 [motion(no-real-time)]',
    ]);
  });

  it('leaves motion tests and motion helpers, which play on real time, and other tests alone', () => {
    expect(
      realTimeProblems({
        'app/Card.motion.browser.test.ts': sleeps,
        'app/r/[room]/Card.motion.browser.test.tsx': sleeps,
        'src/components/ui/Card.testing.motion.browser.test.tsx': sleeps,
        'app/Card.motion.testing.ts': sleeps,
        'app/r/[room]/Card.motion.testing.tsx': sleeps,
        'app/Card.test.ts': sleeps,
      }),
    ).toEqual([]);
  });
});

describe('motion/no-raw-touch, motion/no-tight-window and motion/named-timing, from scripts/lint/motion.ts', () => {
  /** A test with one problem of each rule, on its third, fourth and sixth lines. */
  const busy =
    "import { cdp, userEvent } from 'vitest/browser';\nexport async function slid() {\n  await cdp().send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });\n  const played = animationsWithin(600);\n  await userEvent.tab();\n  await expect.poll(() => sliding()).toBe(true);\n  return played.then(await played);\n}\n";

  /** The three rules' problems among `files`' problems. */
  function busyProblems(files: Readonly<Record<string, string>>) {
    return lint(files).problems.filter((problem) =>
      /\[motion\((?:no-raw-touch|no-tight-window|named-timing)\)\]/.test(problem),
    );
  }

  it('reports each in a motion test, of either extension, at any depth', () => {
    const paths = ['app/Card.motion.browser.test.ts', 'app/r/[room]/Card.motion.browser.test.tsx'];
    expect(busyProblems(Object.fromEntries(paths.map((path) => [path, busy])))).toEqual(
      paths.flatMap((path) => [
        `${path}:3 [motion(no-raw-touch)]`,
        `${path}:4 [motion(no-tight-window)]`,
        `${path}:6 [motion(named-timing)]`,
      ]),
    );
  });

  it('leaves the helpers a touch belongs in, and other tests, alone', () => {
    expect(
      busyProblems({
        'app/Card.testing.ts': busy,
        'app/r/[room]/Card.testing.tsx': busy,
        'app/Card.motion.testing.ts': busy,
        'app/Card.browser.test.tsx': busy,
      }),
    ).toEqual([]);
  });
});

describe("Convex's recommended rules, from @convex-dev/eslint-plugin", () => {
  const careless =
    "import { query } from './_generated/server';\n" +
    'export const list = query(async (ctx) => ctx.db.query("rooms").collect());\n';

  /** The plugin's problems among `files`' problems. */
  function convexProblems(files: Readonly<Record<string, string>>) {
    return lint(files).problems.filter((problem) => problem.includes('[@convex-dev('));
  }

  it('run on a function in convex/, at any depth', () => {
    expect(
      convexProblems({ 'convex/rooms.ts': careless, 'convex/lib/rooms.ts': careless }),
    ).toEqual(
      ['convex/lib/rooms.ts', 'convex/rooms.ts'].flatMap((path) => [
        `${path}:2 [@convex-dev(no-old-registered-function-syntax)]`,
        `${path}:2 [@convex-dev(require-args-validator)]`,
      ]),
    );
  });

  // The config is JSON, which can't import the plugin's list as Convex's guide for oxlint does.
  it('are the plugin’s recommended list, for the files it names', () => {
    type Override = {
      readonly files: readonly string[];
      readonly rules: Readonly<Record<string, string>>;
    };
    const recommended = createRequire(import.meta.url)('@convex-dev/eslint-plugin') as {
      readonly configs: { readonly recommended: { readonly overrides: readonly Override[] } };
    };
    const [theirs] = recommended.configs.recommended.overrides;
    const ours = (
      parse(readFileSync(config, 'utf8')) as { readonly overrides: readonly Override[] }
    ).overrides.filter(({ rules }) =>
      Object.keys(rules).some((rule) => rule.startsWith('@convex-dev/')),
    );

    expect(ours).toEqual([
      {
        files: theirs?.files,
        rules: Object.fromEntries(
          Object.entries(theirs?.rules ?? {}).filter(([, level]) => level !== 'off'),
        ),
      },
    ]);
  });

  it('leave the generated code alone, which no rule here is run on', () => {
    expect(
      lint({
        'convex/_generated/server.ts': `${careless}export var anything: any;\n`,
        // A file to lint, since oxlint fails a run that finds none.
        'convex/schema.ts': 'export const tables = 1;\n',
      }),
    ).toEqual({ status: 0, problems: [] });
  });

  it('leave code outside convex/ alone', () => {
    expect(convexProblems({ 'src/sync/rooms.ts': careless, 'app/rooms.ts': careless })).toEqual([]);
  });
});
