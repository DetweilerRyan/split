import { spawn } from 'node:child_process';
import {
  cpSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { beforeAll, describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('./check-entry-imports.ts', import.meta.url));

/**
 * The fixture apps. `base` is a small Next.js app laid out as the script expects, and each other
 * folder holds the files one scenario adds or replaces. Each file ends in `.txt`, which comes off
 * when it's copied; README.meta.md says why.
 */
const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url));

/**
 * The repository's installed packages, which each throwaway app links to, so it builds with the
 * same Next.js. The base fixture's next.config.ts lets Turbopack follow the link.
 */
const packages = fileURLToPath(new URL('../../node_modules', import.meta.url));

/**
 * Each test analyzes an app with Next.js: about 2 s alone, and up to 10 s beside the others,
 * which run at once. The project's 15 s leaves too little room on a busy runner.
 */
const TIMEOUT = 60_000;

/** Takes `.txt` off every file under `folder`. */
function unwrap(folder: string) {
  for (const entry of readdirSync(folder, { withFileTypes: true, recursive: true })) {
    if (entry.isFile() && entry.name.endsWith('.txt')) {
      const path = join(entry.parentPath, entry.name);
      renameSync(path, path.slice(0, -'.txt'.length));
    }
  }
}

/** A throwaway app: the base fixture with `scenario`'s files over it. Returns its folder. */
function app(scenario?: string): string {
  const cwd = mkdtempSync(join(tmpdir(), 'splitsmart-entry-'));
  cpSync(join(fixtures, 'base'), cwd, { recursive: true });
  if (scenario !== undefined) cpSync(join(fixtures, scenario), cwd, { recursive: true });
  unwrap(cwd);
  // A junction on Windows, which needs no extra permission; Linux and macOS ignore the type.
  symlinkSync(packages, join(cwd, 'node_modules'), 'junction');
  return cwd;
}

/** The root the base fixture's next.config.ts adds, which holds the linked packages. */
const PACKAGE_ROOT = ['--package-root', '@packages'] as const;

/** Next.js's own command, from the packages each throwaway app links to. */
const nextBin = join(packages, 'next/dist/bin/next');

/** The build folders the script has made in the app at `cwd` and not yet removed. */
function ownFolders(cwd: string): readonly string[] {
  return readdirSync(cwd).filter((name) => name.startsWith('.next-entry-imports-'));
}

/** Each file and folder under `folder`, with its size and when it last changed. */
function listing(folder: string): readonly string[] {
  return readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .map((path) => {
      const { size, mtimeMs } = statSync(join(folder, path));
      return `${path} ${size} ${mtimeMs}`;
    })
    .sort();
}

/**
 * Overwrites each of Turbopack's cache files in `cwd`'s `.next` past its first 4 KiB, as a stale
 * cache Next can't read. Returns how many it overwrote.
 */
function corruptCache(cwd: string): number {
  const cache = join(cwd, '.next', 'cache', 'turbopack');
  const files = readdirSync(cache, { recursive: true, encoding: 'utf8' }).filter((path) =>
    path.endsWith('.sst'),
  );
  for (const file of files) {
    const path = join(cache, file);
    const head = readFileSync(path).subarray(0, 4096);
    writeFileSync(path, Buffer.concat([head, Buffer.alloc(200_000, 0xa5)]));
  }
  return files.length;
}

/** Runs `node` with `args` in `cwd`, with Next's telemetry off so the test stays offline. */
function node(cwd: string, args: readonly string[]) {
  return new Promise<Readonly<{ status: number | null; stdout: string; stderr: string }>>(
    (resolve, reject) => {
      const child = spawn(process.execPath, args, {
        cwd,
        env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' },
      });
      let stdout = '';
      let stderr = '';
      child.stdout.setEncoding('utf8').on('data', (chunk: string) => (stdout += chunk));
      child.stderr.setEncoding('utf8').on('data', (chunk: string) => (stderr += chunk));
      child.on('error', reject);
      child.on('close', (status) => resolve({ status, stdout, stderr }));
    },
  );
}

/** Runs the script on a throwaway app built from `scenario`, then removes the app. */
async function check(scenario?: string) {
  const cwd = app(scenario);
  try {
    return await node(cwd, [script, ...PACKAGE_ROOT]);
  } finally {
    rmSync(cwd, { recursive: true });
  }
}

/** The line the script prints when the base app passes. */
const PASSED =
  "The browser loads 167 modules before the Temporal polyfill, and the rules allow each. app/RoomApp.root.tsx's 1 loaders await it.\n";

/** What every refusal's error ends with. */
const ALLOWED_INSTEAD =
  'Before the polyfill, the browser may load only Next.js, React, stylesheets, and the modules scripts/check-entry-imports/rules.ts lists.\n';

/** The error for `from` importing `module` statically. */
function refusal(from: string, module: string) {
  return (
    `${from} imports ${module} statically, so the browser loads it before the Temporal polyfill. ` +
    'Load app code with import() in a loader in app/RoomApp.root.tsx, which installs the polyfill first. ' +
    ALLOWED_INSTEAD
  );
}

/** The error for `from` importing `module` with `import()`. */
function lazyRefusal(from: string, module: string) {
  return (
    `${from} imports ${module} with import(), which may load it before the Temporal polyfill. ` +
    'Load app code through a loader in app/RoomApp.root.tsx, which installs the polyfill first. ' +
    'A polyfill loader may import() only its own package. ' +
    ALLOWED_INSTEAD
  );
}

/** The error for route `route` rendering the client component `module`. */
function rootRefusal(route: string, module: string) {
  return (
    `Route ${route} renders ${module} as a client component, so the browser loads it before the Temporal polyfill. ` +
    'Render app code through a loader in app/RoomApp.root.tsx, which installs the polyfill first. ' +
    ALLOWED_INSTEAD
  );
}

/** The error for an unguarded loader on line `line` of RoomApp. */
function unguarded(line: number) {
  return (
    `app/RoomApp.root.tsx:${line} has a next/dynamic loader that doesn't await loadTemporalPolyfill() before its import(), so its chunk may run without Temporal. ` +
    'Write the loader as an async function written in place. ' +
    'In a statement of its own, it awaits loadTemporalPolyfill(), imported from src/polyfills/temporal.ts, with no arguments. ' +
    'Then it imports, in a later statement, outside any function it declares. Bind no other loadTemporalPolyfill in the module.\n'
  );
}

/** The error for line `line` of the module `file` using `Temporal`. */
function temporalUse(file: string, line: number) {
  return (
    `${file}:${line} uses Temporal, which the browser may run before the Temporal polyfill. ` +
    "Use Temporal only in code a loader in app/RoomApp.root.tsx imports, or in the loader's own statements after it awaits loadTemporalPolyfill().\n"
  );
}

/** The error for an import() on line `line` of RoomApp, outside its loaders. */
function earlyImport(line: number) {
  return (
    `app/RoomApp.root.tsx:${line} has an import() outside its next/dynamic loaders, which may run before the Temporal polyfill. ` +
    'Import app code only in a loader, in a statement after it awaits loadTemporalPolyfill().\n'
  );
}

/** The error for an export the script can't read, with `detail`. */
function formatRefusal(detail: string) {
  return (
    `next analyze export's output isn't in the form scripts/check-entry-imports/graph.ts reads: ${detail}. ` +
    'Next may have changed the format, which this check reads at schema_version 1. ' +
    'Read node_modules/next/dist/docs/01-app/02-guides/package-bundling.md, then update graph.ts to read the new form. ' +
    'Keep the check failing until it does, since a misread graph could pass a module that breaks the app in Safari.\n'
  );
}

describe.concurrent('check-entry-imports', { timeout: TIMEOUT }, () => {
  it('passes an app that reaches app code only through a loader', async () => {
    expect(await check()).toEqual({ status: 0, stdout: PASSED, stderr: '' });
  });

  it('passes a server route that imports app code and a package, which stay on the server', async () => {
    expect(await check('server-route-imports-app-code')).toEqual({
      status: 0,
      stdout: PASSED,
      stderr: '',
    });
  });

  it("fails a 'use client' route file that imports app code", async () => {
    expect(await check('client-route-imports-app-code')).toEqual({
      status: 1,
      stdout: '',
      stderr:
        refusal('app/area/page.tsx', 'src/domain/thing.ts') +
        refusal('app/area/page.tsx', 'app/_feature/Feature.tsx'),
    });
  });

  it("fails a server route that renders a 'use client' component outside the list", async () => {
    expect(await check('client-component-in-server-route')).toEqual({
      status: 1,
      stdout: '',
      stderr: rootRefusal('/area', 'app/area/Widget.tsx'),
    });
  });

  it('fails RoomApp, the client instrumentation or a polyfill loader importing a package', async () => {
    expect(await check('entry-imports-package')).toEqual({
      status: 1,
      stdout: '',
      stderr:
        refusal('app/RoomApp.root.tsx', 'zod-temporal') +
        refusal('src/polyfills/temporal.ts', 'temporal-polyfill') +
        refusal('instrumentation-client.ts', 'temporal-polyfill') +
        temporalUse('src/polyfills/temporal.ts', 4),
    });
  });

  // A page that doesn't parse can't show this: Next.js analyzes it as a module with no imports.
  it("fails when Next.js can't analyze the app, printing why and that no old cache caused it", async () => {
    const { status, stdout, stderr } = await check('config-does-not-parse');
    expect({ status, stdout }).toEqual({ status: 1, stdout: '' });
    expect(stderr).toMatch(
      new RegExp(
        "^next analyze --output --snapshot entry-imports failed, so the check couldn't read the module graph. " +
          "It analyzes into \\.next-entry-imports-\\w{6}, a folder made for this run, so no earlier build's cache caused this. " +
          'Fix what Next names below, or run the check again if it names only Turbopack:\n',
      ),
    );
    expect(stderr).toContain('Failed to load next.config.ts');
  });

  it('passes, leaving .next as it was, when a stale cache there crashes next analyze (#315)', async () => {
    const cwd = app();
    try {
      const analyzeIntoNext = [nextBin, 'analyze', '--output', '--snapshot', 'earlier'];
      await node(cwd, analyzeIntoNext);
      expect(corruptCache(cwd)).toBeGreaterThan(0);
      const before = listing(join(cwd, '.next'));

      expect(await node(cwd, [script, ...PACKAGE_ROOT])).toEqual({
        status: 0,
        stdout: PASSED,
        stderr: '',
      });
      expect(listing(join(cwd, '.next'))).toEqual(before);
      expect(ownFolders(cwd)).toEqual([]);
      // The cache the check left alone crashes Next's own analysis, which reads it. Only the first
      // read crashes, since Next then drops the cache, so this runs after the check.
      const crashed = await node(cwd, analyzeIntoNext);
      expect(crashed.status).toBe(1);
      expect(crashed.stderr).toContain('panicked');
    } finally {
      rmSync(cwd, { recursive: true });
    }
  });

  it.each([
    ['SIGINT', 130],
    ['SIGTERM', 143],
  ] as const)(
    'removes its folder when %s stops it, and exits with %i',
    async (signal, expected) => {
      const cwd = app();
      try {
        const child = spawn(process.execPath, [script, ...PACKAGE_ROOT], {
          cwd,
          env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' },
        });
        const exited = new Promise<number | null>((resolve) => child.on('close', resolve));
        // The signal reaches the check alone once its folder exists, while Next analyzes.
        await expect
          .poll(() => ownFolders(cwd), { timeout: TIMEOUT, interval: 20 })
          .toHaveLength(1);
        child.kill(signal);

        expect(await exited).toBe(expected);
        expect(ownFolders(cwd)).toEqual([]);
      } finally {
        rmSync(cwd, { recursive: true });
      }
    },
  );

  it("fails when the app's next.config.ts doesn't build into the folder the check names", async () => {
    const { status, stdout, stderr } = await check('config-ignores-throwaway-dist-dir');
    expect({ status, stdout }).toEqual({ status: 1, stdout: '' });
    expect(stderr).toMatch(
      new RegExp(
        '^next analyze wrote nothing to \\.next-entry-imports-\\w{6}, the folder the check named in THROWAWAY_DIST_DIR. ' +
          "Make next.config.ts set distDir to THROWAWAY_DIST_DIR when it's set, so the analysis never shares \\.next\\.\\n$",
      ),
    );
  });

  it('follows the directive as Next.js does: a misplaced one makes no client component', async () => {
    expect(await check('misplaced-directive')).toEqual({
      status: 1,
      stdout: '',
      stderr: rootRefusal('/area', 'app/area/Widget.tsx'),
    });
  });

  describe('keeps the bypasses README.meta.md records closed', () => {
    it('fails a route file that loads app code through a next/dynamic loader of its own', async () => {
      expect(await check('route-with-own-loader')).toEqual({
        status: 1,
        stdout: '',
        stderr: lazyRefusal('app/other/page.tsx', 'app/_feature/Feature.tsx'),
      });
    });

    it("fails a loader in RoomApp that doesn't await the polyfill before its import()", async () => {
      expect(await check('loader-without-await')).toEqual({
        status: 1,
        stdout: '',
        stderr: unguarded(11),
      });
    });

    it("fails an import() outside RoomApp's loaders, in RoomApp or the client instrumentation", async () => {
      expect(await check('lazy-imports-past-loaders')).toEqual({
        status: 1,
        stdout: '',
        stderr:
          lazyRefusal('app/RoomApp.root.tsx', 'app/_feature/Feature.tsx') +
          lazyRefusal('app/RoomApp.root.tsx', 'src/domain/thing.ts') +
          lazyRefusal('instrumentation-client.ts', 'src/domain/thing.ts') +
          earlyImport(12) +
          earlyImport(13),
      });
    });

    it('fails a loader in RoomApp made by next/dynamic imported under another name', async () => {
      expect(await check('dynamic-imported-by-another-name')).toEqual({
        status: 1,
        stdout: '',
        stderr:
          lazyRefusal('app/RoomApp.root.tsx', 'app/_feature/Feature.tsx') +
          unguarded(3) +
          "app/RoomApp.root.tsx has 1 next/dynamic loaders, but Next's module graph has 0 next/dynamic entries imported from it. The check verifies each loader's source, so each must load a chunk of its own, and a route must render app/RoomApp.root.tsx. If Next marks next/dynamic entries another way, update scripts/check-entry-imports/graph.ts.\n",
      });
    });

    it('fails a route file that imports a module in src/polyfills/ outside the list', async () => {
      expect(await check('lazy-import-of-unlisted-polyfill')).toEqual({
        status: 1,
        stdout: '',
        stderr: lazyRefusal('app/elsewhere/page.tsx', 'src/polyfills/helper.ts'),
      });
    });

    it("fails a listed module's own use of Temporal, but not a type, a string or a comment", async () => {
      expect(await check('listed-module-uses-temporal')).toEqual({
        status: 1,
        stdout: '',
        stderr: temporalUse('app/RoomApp.root.tsx', 4) + temporalUse('app/area/page.tsx', 7),
      });
    });

    it('fails a loader that awaits a function of its own named loadTemporalPolyfill', async () => {
      expect(await check('loader-awaits-local-function')).toEqual({
        status: 1,
        stdout: '',
        stderr: unguarded(3),
      });
    });

    it('fails a loader whose import() is in a function it declares, which can run before the await', async () => {
      expect(await check('loader-imports-before-await')).toEqual({
        status: 1,
        stdout: '',
        stderr: unguarded(4),
      });
    });
  });

  describe('fails, saying what changed, on an export in a form it does not read', () => {
    /** The base app, analyzed once, with the export its run saved, line by line. */
    let cwd = '';
    let lines: readonly string[] = [];

    beforeAll(async () => {
      cwd = app();
      // Next's own analysis, into .next, since the script removes the folder it analyzes into.
      await node(cwd, [nextBin, 'analyze', '--output', '--snapshot', 'entry-imports']);
      const { stdout } = await node(cwd, [
        nextBin,
        'analyze',
        'export',
        '--snapshot',
        'entry-imports',
      ]);
      lines = stdout.trimEnd().split('\n');
      return () => rmSync(cwd, { recursive: true });
    }, TIMEOUT);

    /** How many exports the tests below have saved, which names the next one's file. */
    let saved = 0;

    /**
     * Runs the script on `jsonl`, saved in a file of its own in the app's folder, naming the
     * fixture's package root unless `roots` says otherwise.
     */
    function checkSaved(jsonl: string, roots: readonly string[] = PACKAGE_ROOT) {
      saved += 1;
      const path = join(cwd, `export-${saved}.jsonl`);
      writeFileSync(path, jsonl);
      return node(cwd, [script, ...roots, path]);
    }

    it('reads the saved export as it was written', async () => {
      expect(await checkSaved(lines.join('\n'))).toEqual({ status: 0, stdout: PASSED, stderr: '' });
    });

    it('fails another schema_version', async () => {
      const [meta = '', ...rest] = lines;
      const changed = meta.replace('"schema_version":1', '"schema_version":2');

      expect(await checkSaved([changed, ...rest].join('\n'))).toEqual({
        status: 1,
        stdout: '',
        stderr: formatRefusal('its meta line says schema_version 2'),
      });
    });

    it('fails an export cut short, with fewer routes than its meta line counts', async () => {
      const last = lines.findLastIndex((line) => line.startsWith('{"type":"route"'));

      expect(await checkSaved(lines.filter((_, index) => index !== last).join('\n'))).toEqual({
        status: 1,
        stdout: '',
        stderr: formatRefusal('its meta line counts 3 routes, but it has 2 route lines'),
      });
    });

    it('fails a renamed field, naming the line that lacks it', async () => {
      const renamed = lines.map((line) =>
        line.replaceAll('"client_references":', '"clientReferences":'),
      );

      expect(await checkSaved(renamed.join('\n'))).toEqual({
        status: 1,
        stdout: '',
        stderr: formatRefusal(
          'the server entry of the route line for "/" has no list of objects `client_references`',
        ),
      });
    });

    it('fails a root it was not told holds packages, naming it', async () => {
      const { status, stdout, stderr } = await checkSaved(lines.join('\n'), []);

      expect({ status, stdout }).toEqual({ status: 1, stdout: '' });
      expect(stderr).toMatch(
        /under the root "\[@packages\]".*run the check with --package-root @packages/,
      );
    });
  });
});
