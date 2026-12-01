import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, onTestFinished } from 'vitest';

const script = fileURLToPath(new URL('./check-entry-imports.ts', import.meta.url));

/**
 * The fixture projects. `base` is a small app laid out as the script expects, and each other folder
 * holds the files one scenario adds or replaces. Each file ends in `.txt`, which comes off when
 * it's copied; README.meta.md says why.
 */
const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url));

/** Takes `.txt` off every file under `folder`. */
function unwrap(folder: string) {
  for (const entry of readdirSync(folder, { withFileTypes: true, recursive: true })) {
    if (entry.isFile() && entry.name.endsWith('.txt')) {
      const path = join(entry.parentPath, entry.name);
      renameSync(path, path.slice(0, -'.txt'.length));
    }
  }
}

/** Runs the script on a throwaway project: the base fixture with `scenario`'s files over it. */
function check(scenario?: string) {
  const cwd = mkdtempSync(join(tmpdir(), 'splitsmart-entry-'));
  onTestFinished(() => rmSync(cwd, { recursive: true }));
  cpSync(join(fixtures, 'base'), cwd, { recursive: true });
  if (scenario !== undefined) cpSync(join(fixtures, scenario), cwd, { recursive: true });
  unwrap(cwd);
  const result = spawnSync(process.execPath, [script], { cwd, encoding: 'utf8' });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

/** The error for `file` importing `specifier`. */
function refusal(file: string, specifier: string) {
  return (
    `${file} imports '${specifier}' statically, so it loads before the Temporal polyfill. ` +
    'Load app code with import() in a loader in app/RoomApp.tsx, which installs the polyfill ' +
    'first. Route files, RoomApp and instrumentation-client.ts import only Next.js, React, ' +
    'stylesheets, each other and the modules scripts/check-entry-imports/rules.ts allows.\n'
  );
}

/** The error for `file` importing `specifier` with `import()` outside RoomApp's loaders. */
function lazyRefusal(file: string, specifier: string) {
  return (
    `${file} imports '${specifier}' with import(), which may load it before the Temporal polyfill. ` +
    'Load app code through a loader in app/RoomApp.tsx, which installs the polyfill first. ' +
    'Outside those loaders, a checked module may import() only app/RoomApp or a polyfill loader ' +
    'rules.ts allows, and a polyfill loader only its own package.\n'
  );
}

describe('check-entry-imports', () => {
  it('passes route files that reach app code only through a loader', () => {
    expect(check()).toEqual({
      status: 0,
      stdout: 'None of the 5 modules loaded before the Temporal polyfill imports app code.\n',
      stderr: '',
    });
  });

  it('fails route files that import app code, through the @/ alias or a relative path', () => {
    expect(check('route-imports-app-code')).toEqual({
      status: 1,
      stdout: '',
      stderr:
        refusal('app/area/[id]/page.tsx', '@/domain/thing') +
        refusal('app/area/loading.tsx', '../_feature/Feature'),
    });
  });

  it('fails RoomApp, the client instrumentation or an allowed module importing a package', () => {
    expect(check('entry-imports-package')).toEqual({
      status: 1,
      stdout: '',
      stderr:
        refusal('app/RoomApp.tsx', 'zod-temporal') +
        refusal('instrumentation-client.ts', 'temporal-polyfill/global') +
        refusal('src/polyfills/temporal.ts', 'temporal-polyfill'),
    });
  });

  it('fails a route file that loads app code through a next/dynamic loader of its own', () => {
    expect(check('route-with-own-loader')).toEqual({
      status: 1,
      stdout: '',
      stderr:
        "app/other/page.tsx imports '../_feature/Feature' with import(), which may load it before the Temporal polyfill. Load app code through a loader in app/RoomApp.tsx, which installs the polyfill first. Outside those loaders, a checked module may import() only app/RoomApp or a polyfill loader rules.ts allows, and a polyfill loader only its own package.\n",
    });
  });

  it('passes a route file that imports RoomApp or a polyfill loader with import()', () => {
    expect(check('route-imports-allowed-later')).toEqual({
      status: 0,
      stdout: 'None of the 5 modules loaded before the Temporal polyfill imports app code.\n',
      stderr: '',
    });
  });

  it("fails a loader in RoomApp that doesn't await the polyfill before its import()", () => {
    expect(check('loader-without-await')).toEqual({
      status: 1,
      stdout: '',
      stderr:
        "app/RoomApp.tsx:5 has a next/dynamic loader that doesn't await loadTemporalPolyfill() before its import(), so its chunk may run without Temporal. Write the loader as an async function written in place, which awaits loadTemporalPolyfill() before it imports.\n",
    });
  });

  it('passes a type-only import of app code, which runs nothing', () => {
    expect(check('type-only-import')).toEqual({
      status: 0,
      stdout: 'None of the 5 modules loaded before the Temporal polyfill imports app code.\n',
      stderr: '',
    });
  });

  it("fails a route file that doesn't parse, naming it", () => {
    const result = check('route-does-not-parse');

    expect(result.status).toBe(1);
    expect(result.stdout).toBe('');
    // The rest of the line is oxc-parser's own message.
    expect(result.stderr).toMatch(/^app\/page\.tsx doesn't parse: [^\n]+\n$/);
  });

  it('fails an import() that bypasses the loaders, wherever a checked module makes it', () => {
    expect(check('lazy-imports-past-loaders')).toEqual({
      status: 1,
      stdout: '',
      stderr:
        lazyRefusal('app/RoomApp.tsx', './_feature/Feature') +
        lazyRefusal('app/elsewhere/page.tsx', '@/polyfills/helper') +
        lazyRefusal('instrumentation-client.ts', './src/domain/thing'),
    });
  });
});
