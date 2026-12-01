import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, onTestFinished } from 'vitest';

const script = fileURLToPath(new URL('./check-entry-imports.ts', import.meta.url));

/**
 * The fixture projects. `base` is a small app laid out as the script expects, and each other folder
 * holds the files one scenario adds or replaces. Each file ends in `.txt`, as oxCrap's fixtures do,
 * so no tool in this repository lints, formats or type-checks it; the suffix comes off when copied.
 */
const fixtures = fileURLToPath(new URL('./check-entry-imports-fixtures/', import.meta.url));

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
    'stylesheets and the modules scripts/check-entry-imports.ts allows.\n'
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
        "app/other/page.tsx imports '../_feature/Feature' with import(), which may load it before the Temporal polyfill. Load app code through a loader in app/RoomApp.tsx, which installs the polyfill first. A route file may import() only app/RoomApp or a module in src/polyfills/.\n",
    });
  });

  it('passes a route file that imports RoomApp or a polyfill loader with import()', () => {
    const result = check('route-imports-allowed-later');

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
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
    const result = check('type-only-import');

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });

  it("fails a route file that doesn't parse, naming it", () => {
    const result = check('route-does-not-parse');

    expect(result.stderr).toMatch(/^app\/page\.tsx doesn't parse: /);
    expect(result.stdout).toBe('');
    expect(result.status).toBe(1);
  });
});
