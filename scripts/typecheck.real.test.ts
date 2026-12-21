import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { writeConfigurationDefaults } from 'next/dist/lib/typescript/writeConfigurationDefaults.js';
import { version } from 'typescript/package.json' with { type: 'json' };
import { expect, it, onTestFinished } from 'vitest';
import { z } from 'zod';

const manifestSchema = z.object({ scripts: z.object({ typecheck: z.string() }) });

// An edit whose error TypeScript's cache misses, on 7.0.2 and on a 7.2 nightly
// (microsoft/TypeScript#65954): `./stamp` finds stamp.ts before stamp/index.ts, until it's deleted.
const files = {
  'stamp/index.ts': "export const stamp = 'first class';\n",
  'stamps.ts': "export { stamp } from './stamp';\n",
  'postage.ts': "import { stamp } from './stamps';\n\nexport const pence: number = stamp;\n",
};
const error = "postage.ts(3,14): error TS2322: Type 'string' is not assignable to type 'number'.\n";

/**
 * A project holding `files`, with the repository's TypeScript, `typecheck` script and
 * `tsconfig.json`, as `next build` leaves that config, since it fills in a missing option.
 */
async function project() {
  const cwd = mkdtempSync(join(tmpdir(), 'typecheck-'));
  onTestFinished(() => rmSync(cwd, { recursive: true, force: true }));
  function write(path: string, content: string) {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), content);
  }
  const manifest = readFileSync(new URL('../package.json', import.meta.url), 'utf8');
  const { scripts } = manifestSchema.parse(JSON.parse(manifest));
  write('package.json', JSON.stringify({ scripts }));
  write('tsconfig.json', readFileSync(new URL('../tsconfig.json', import.meta.url), 'utf8'));
  for (const [path, content] of Object.entries(files)) write(path, content);
  symlinkSync(
    fileURLToPath(new URL('../node_modules', import.meta.url)),
    join(cwd, 'node_modules'),
  );
  await writeConfigurationDefaults(
    version,
    join(cwd, 'tsconfig.json'),
    false,
    true,
    '.next',
    false,
    false,
  );
  /** Checks the project, deletes stamp.ts after adding it, and checks it again each time. */
  function afterShadowRemoved(...command: readonly string[]) {
    // tsc prints another format in colour, so a FORCE_COLOR outside the test doesn't reach it.
    const env = { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' };
    const [program = '', ...args] = command;
    function check() {
      return spawnSync(program, args, { cwd, env, encoding: 'utf8' });
    }
    check();
    write('stamp.ts', 'export const stamp = 85;\n');
    check();
    rmSync(join(cwd, 'stamp.ts'));
    const { status, stdout } = check();
    return { status, stdout };
  }
  return { afterShadowRemoved };
}

it('reports a type error that a check reusing the cache misses', async () => {
  // The cache still misses it. If a TypeScript update fixes that, swap in an edit the cache still
  // misses, or delete this test. tsconfig.meta.md lists others.
  const cached = await project();
  expect(
    cached.afterShadowRemoved('npx', '--no-install', 'tsc', '--noEmit', '--incremental'),
  ).toEqual({
    status: 0,
    stdout: '',
  });

  const repository = await project();
  expect(repository.afterShadowRemoved('npm', 'run', 'typecheck', '--silent')).toEqual({
    status: 1,
    stdout: error,
  });
});
