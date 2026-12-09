import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, onTestFinished } from 'vitest';

// The package bans in .oxlintrc.json's overrides for src/domain/ and src/services/, from #94, which
// docs/engineering/dependency-direction.md describes, the code design principles' checks from #116
// and #292, which code-design-principles.meta.md lists, and the browser-global checks from #286,
// which react.meta.md lists. An override's globs match paths relative to the config, so this copies
// the real config into a throwaway project, links in the repository's own lint plugin, and runs the
// real oxlint on files laid out like the repository.
const config = fileURLToPath(new URL('./.oxlintrc.json', import.meta.url));
const plugins = fileURLToPath(new URL('./scripts/lint', import.meta.url));
const oxlint = fileURLToPath(new URL('./node_modules/oxlint/bin/oxlint', import.meta.url));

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
  mkdirSync(join(cwd, 'scripts'));
  symlinkSync(plugins, join(cwd, 'scripts/lint'));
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
const sync = [
  'yjs',
  'y-indexeddb',
  'y-webrtc',
  'y-protocols/awareness',
  '@liveblocks/client',
  '@liveblocks/client/internal',
];
const storage = ['idb', 'idb-keyval', 'localforage', 'dexie/dist/dexie.mjs'];
const server = [
  'next/server',
  '@vercel/functions',
  'mcp-handler',
  '@modelcontextprotocol/server',
  'dialog-closedby-polyfill',
];
// Names that only start like a banned package, and relative paths with a banned package's name.
const lookalikes = ['zod', 'reactive', 'next-intl', 'yjs-helpers', './y-axis', '../react/b'];

describe('.oxlintrc.json’s package bans', () => {
  it('refuses UI, sync, browser-storage and server packages in src/domain/', () => {
    const banned = [...ui, ...sync, ...storage, ...server];

    expect(lint(importsOf('src/domain', banned))).toEqual({
      status: 1,
      problems: refusals('src/domain', banned),
    });
  });

  it('refuses a banned package in src/domain/ however it’s imported', () => {
    const { status, problems } = lint({
      'src/domain/forms.ts': [
        "import type { Doc } from 'yjs';",
        "export { useMemo } from 'react';",
        "export * from '@liveblocks/client';",
        "export * as Y from 'yjs';",
        'export function load() {',
        "  return import('react-dom');",
        '}',
        'export type D = Doc;',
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

  it('leaves the other folders free to import any package', () => {
    const all = [...ui, ...sync, ...storage, ...server];

    expect(lint(importsOf('src/sync', all))).toEqual({ status: 0, problems: [] });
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

// Effects the shell passes into src/domain/ as arguments, from #116.
const browser = ['navigator', 'window', 'document', 'location', 'history'];
const storageGlobals = ['localStorage', 'sessionStorage', 'indexedDB'];
const effects = ['fetch', 'setTimeout', 'setInterval'];
const hiddenInputs = ['Temporal.Now.instant()', 'Math.random()'];

describe('.oxlintrc.json’s code design principle checks', () => {
  it('refuses the browser’s globals, its storage, timers and Proxy in src/domain/', () => {
    const banned = [...browser, ...storageGlobals, ...effects, 'Proxy'];

    expect(lint(readsOf('src/domain', banned))).toEqual({
      status: 1,
      problems: readRefusals('src/domain', banned, 'eslint(no-restricted-globals)'),
    });
  });

  it('refuses the clock and randomness in src/domain/', () => {
    expect(lint(readsOf('src/domain', hiddenInputs))).toEqual({
      status: 1,
      problems: readRefusals('src/domain', hiddenInputs, 'eslint(no-restricted-properties)'),
    });
  });

  it('lets src/domain/ use a parameter named like a global, and other Temporal and Math members', () => {
    const allowed = [
      "['here'].map((location) => location)",
      "Temporal.PlainDate.from('2026-01-01')",
      'Math.max(1, 2)',
    ];

    expect(lint(readsOf('src/domain', allowed))).toEqual({ status: 0, problems: [] });
  });

  it('leaves the other folders free to use IndexedDB, timers, the clock and randomness', () => {
    const all = ['indexedDB', ...effects, ...hiddenInputs];

    expect(lint({ ...readsOf('src/sync', all), ...readsOf('app', all) })).toEqual({
      status: 0,
      problems: [],
    });
  });

  it('refuses Date anywhere, as a value, through globalThis, window or self, or as a type', () => {
    const banned = {
      'app/now.ts': 'export const now = Date.now();\n',
      'src/domain/epoch.ts': 'export const epoch = new Date(0);\n',
      'src/sync/global.ts': 'export const D = globalThis.Date;\n',
      'scripts/window.ts': 'export const D = window.Date;\n',
      'src/services/type.ts': 'export type When = { readonly at: Date };\n',
      'e2e/domain-global.ts': 'export const D = globalThis.Date;\n',
      'src/hooks/self.ts': 'export const D = self.Date;\n',
    };

    expect(lint(banned)).toEqual({
      status: 1,
      problems: [
        'app/now.ts:1 [eslint(no-restricted-globals)]',
        'e2e/domain-global.ts:1 [eslint(no-restricted-properties)]',
        'scripts/window.ts:1 [eslint(no-restricted-properties)]',
        'src/domain/epoch.ts:1 [eslint(no-restricted-globals)]',
        'src/hooks/self.ts:1 [eslint(no-restricted-properties)]',
        'src/services/type.ts:1 [typescript(no-restricted-types)]',
        'src/sync/global.ts:1 [eslint(no-restricted-properties)]',
      ],
    });
  });

  it('refuses Date through globalThis or self in src/domain/, whose override replaces the bans', () => {
    expect(
      lint({
        'src/domain/global.ts': 'export const D = globalThis.Date;\n',
        'src/domain/self.ts': 'export const D = self.Date;\n',
      }),
    ).toEqual({
      status: 1,
      problems: [
        'src/domain/global.ts:1 [eslint(no-restricted-properties)]',
        'src/domain/self.ts:1 [eslint(no-restricted-properties)]',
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

  it('refuses the domain’s banned globals read through globalThis or self in src/domain/', () => {
    const names = [...browser, ...storageGlobals, ...effects];
    const reads = names.flatMap((name) => [`globalThis.${name}`, `self.${name}`]);

    expect(lint(readsOf('src/domain', reads))).toEqual({
      status: 1,
      problems: readRefusals('src/domain', reads, 'eslint(no-restricted-properties)'),
    });
  });

  it('names core and shell when refusing a global read through globalThis in src/domain/', () => {
    const { status, output } = runOxlint(
      {
        'src/domain/x.ts': 'export const f = globalThis.fetch;\n',
      },
      'json',
    );

    expect(status).toBe(1);
    expect(output).toContain(
      `"help": "src/domain/ has no effects: take what this gives as an argument, and let the shell pass it in. Reading it through globalThis or self is still reading the global (core and shell, docs/engineering/code-design-principles.md)."`,
    );
  });

  it('refuses crypto in src/domain/, as a global or through globalThis or self, tests too', () => {
    const files = {
      'src/domain/bare.ts': 'export const id = crypto.randomUUID();\n',
      'src/domain/global.ts': 'export const id = globalThis.crypto.randomUUID();\n',
      'src/domain/self.ts': 'export const id = self.crypto.randomUUID();\n',
      'src/domain/id.test.ts': 'export const id = crypto.randomUUID();\n',
    };

    expect(lint(files)).toEqual({
      status: 1,
      problems: [
        'src/domain/bare.ts:1 [eslint(no-restricted-globals)]',
        'src/domain/global.ts:1 [eslint(no-restricted-properties)]',
        'src/domain/id.test.ts:1 [eslint(no-restricted-globals)]',
        'src/domain/self.ts:1 [eslint(no-restricted-properties)]',
      ],
    });
  });

  it('names core and shell when refusing crypto in src/domain/', () => {
    const { status, output } = runOxlint(
      { 'src/domain/x.ts': 'export const id = globalThis.crypto.randomUUID();\n' },
      'json',
    );

    expect(status).toBe(1);
    expect(output).toContain(
      `"help": "src/domain/ has no hidden inputs: take the time or the random value as an argument, and let the shell pass it in (core and shell, docs/engineering/code-design-principles.md)."`,
    );
  });

  it('lets the shell call crypto, as a global or through globalThis or self', () => {
    const reads = [
      'crypto.randomUUID()',
      'globalThis.crypto.randomUUID()',
      'self.crypto.randomUUID()',
    ];

    expect(lint({ ...readsOf('app', reads), ...readsOf('src/sync', reads) })).toEqual({
      status: 0,
      problems: [],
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

// Globals app code reaches only through an adapter module, from #286.
const adapted = [
  'window',
  'document',
  'navigator',
  'location',
  'history',
  'localStorage',
  'sessionStorage',
];

describe('.oxlintrc.json’s browser-global checks', () => {
  it('refuses the browser’s globals in app/ and src/', () => {
    const files = {
      ...readsOf('app', adapted),
      ...readsOf('app/r/[room]/_room-view', adapted),
      ...readsOf('src/sync', adapted),
      ...readsOf('src/hooks', adapted),
    };

    expect(lint(files)).toEqual({
      status: 1,
      problems: [
        ...readRefusals('app', adapted, 'eslint(no-restricted-globals)'),
        ...readRefusals('app/r/[room]/_room-view', adapted, 'eslint(no-restricted-globals)'),
        ...readRefusals('src/sync', adapted, 'eslint(no-restricted-globals)'),
        ...readRefusals('src/hooks', adapted, 'eslint(no-restricted-globals)'),
      ].toSorted(),
    });
  });

  it('refuses a member of a global, a call through one, and a typeof check', () => {
    const source = [
      'export const width = window.innerWidth;',
      'export const title = document.title;',
      "export const added = window.addEventListener('pagehide', () => undefined);",
      'export const server = typeof window === "undefined";',
      'export const path = location.pathname;',
      'export const back = history.length;',
      '',
    ].join('\n');

    expect(lint({ 'app/forms.ts': source })).toEqual({
      status: 1,
      problems: [1, 2, 3, 4, 5, 6].map(
        (line) => `app/forms.ts:${line} [eslint(no-restricted-globals)]`,
      ),
    });
  });

  it('lets a test, and each adapter, use them, but still refuses Proxy and Date there', () => {
    const uses = adapted.map((name) => `export const ${name}Read = ${name};`).join('\n') + '\n';
    const files = {
      'app/r/[room]/_room-view/Field.browser.test.tsx': uses,
      'app/page.test.ts': uses,
      'src/sync/store.test.ts': uses,
      'src/sync/deviceStorage.ts': uses,
      'app/r/[room]/_room-view/clipboard.ts': uses,
      'app/r/[room]/_room-view/confirmDialog.ts': uses,
      'app/r/[room]/_room-view/pageHide.ts': uses,
      'app/r/[room]/_room-view/useSiteOrigin.ts': uses,
      'app/r/[room]/_room-view/proxy.test.ts': 'export const p = new Proxy({}, {});\n',
      'src/sync/deviceStorage.test.ts': 'export const now = Date.now();\n',
    };

    expect(lint(files)).toEqual({
      status: 1,
      problems: [
        'app/r/[room]/_room-view/proxy.test.ts:1 [eslint(no-restricted-globals)]',
        'src/sync/deviceStorage.test.ts:1 [eslint(no-restricted-globals)]',
      ],
    });
  });

  it('refuses them in a file named like an adapter in another folder', () => {
    const lookalikePaths = [
      'app/pageHide.ts',
      'app/r/other/_room-view/clipboard.ts',
      'app/r/other/_room-view/confirmDialog.ts',
      'app/r/other/_room-view/pageHide.ts',
      'app/r/other/_room-view/useSiteOrigin.ts',
      'app/r/r/_room-view/clipboard.ts',
      'src/deviceStorage.ts',
    ];

    expect(
      lint(
        Object.fromEntries(lookalikePaths.map((path) => [path, 'export const d = document;\n'])),
      ),
    ).toEqual({
      status: 1,
      problems: lookalikePaths
        .map((path) => `${path}:1 [eslint(no-restricted-globals)]`)
        .toSorted(),
    });
  });

  it('keeps the domain’s own bans, and message, on a test in src/domain/', () => {
    const { status, output } = runOxlint({ 'src/domain/x.test.ts': 'export const w = window;\n' });

    expect(status).toBe(1);
    expect(output).toContain(
      "src/domain/x.test.ts:1:18: Unexpected use of 'window'. src/domain/ has no effects: take what this gives as an argument, and let the shell pass it in (core and shell, docs/engineering/code-design-principles.md).",
    );
  });

  it('leaves the folders outside the app free to use them', () => {
    expect(lint({ ...readsOf('scripts', adapted), ...readsOf('e2e', adapted) })).toEqual({
      status: 0,
      problems: [],
    });
  });

  it('refuses them read through globalThis or self in app/ and src/, destructured too', () => {
    const reads = adapted.flatMap((name) => [`globalThis.${name}`, `self.${name}`]);
    const files = {
      ...readsOf('app', reads),
      ...readsOf('src/sync', reads),
      'src/hooks/destructured.ts': 'export const { localStorage } = globalThis;\n',
    };

    expect(lint(files)).toEqual({
      status: 1,
      problems: [
        ...readRefusals('app', reads, 'eslint(no-restricted-properties)'),
        ...readRefusals('src/sync', reads, 'eslint(no-restricted-properties)'),
        'src/hooks/destructured.ts:1 [eslint(no-restricted-properties)]',
      ].toSorted(),
    });
  });

  it('names core and shell when refusing one read through globalThis', () => {
    const { status, output } = runOxlint(
      {
        'app/x.ts': 'export const s = globalThis.localStorage;\n',
      },
      'json',
    );

    expect(status).toBe(1);
    expect(output).toContain(
      `"help": "Reach the browser through an adapter module, the only file that names this global, or the URL through next/navigation. Reading it through globalThis or self is still reading the global (core and shell, docs/engineering/code-design-principles.md, and docs/engineering/react.md)."`,
    );
  });

  it('lets a test and an adapter read them through globalThis or self, but still refuses Date', () => {
    const reads =
      adapted.map((name) => `export const ${name}Read = globalThis.${name};`).join('\n') +
      '\nexport const selfRead = self.localStorage;\n';
    const files = {
      'app/page.test.ts': reads,
      'src/sync/deviceStorage.ts': reads,
      'app/r/[room]/_room-view/clipboard.ts': reads,
      'src/sync/deviceStorage.test.ts': 'export const D = globalThis.Date;\n',
    };

    expect(lint(files)).toEqual({
      status: 1,
      problems: ['src/sync/deviceStorage.test.ts:1 [eslint(no-restricted-properties)]'],
    });
  });

  it('leaves the folders outside the app free to read them through globalThis or self', () => {
    const reads = adapted.flatMap((name) => [`globalThis.${name}`, `self.${name}`]);

    expect(lint({ ...readsOf('scripts', reads), ...readsOf('e2e', reads) })).toEqual({
      status: 0,
      problems: [],
    });
  });

  it('lets app code use a parameter named like a global', () => {
    expect(lint(readsOf('app', ["['here'].map((location) => location)"]))).toEqual({
      status: 0,
      problems: [],
    });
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
