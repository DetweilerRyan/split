import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, it, onTestFinished } from 'vitest';
import { z } from 'zod';

const manifestSchema = z.object({ scripts: z.object({ typecheck: z.string() }) });

/** A project holding `files`, with the repository's TypeScript and `typecheck` script. */
function project(files: Readonly<Record<string, string>>) {
  const cwd = mkdtempSync(join(tmpdir(), 'typecheck-'));
  onTestFinished(() => rmSync(cwd, { recursive: true, force: true }));
  function write(path: string, content: string) {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), content);
  }
  const manifest = readFileSync(new URL('../package.json', import.meta.url), 'utf8');
  const { scripts } = manifestSchema.parse(JSON.parse(manifest));
  write('package.json', JSON.stringify({ scripts }));
  for (const [path, content] of Object.entries(files)) write(path, content);
  symlinkSync(
    fileURLToPath(new URL('../node_modules', import.meta.url)),
    join(cwd, 'node_modules'),
  );
  function run(command: string, ...args: readonly string[]) {
    // tsc prints another format in colour, so a FORCE_COLOR outside the test doesn't reach it.
    const env = { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' };
    const { status, stdout } = spawnSync(command, args, { cwd, env, encoding: 'utf8' });
    return { status, stdout };
  }
  return { cwd, write, run };
}

// The edit is one whose error TypeScript's cache misses, on 7.0.2 and on a 7.2 nightly
// (microsoft/TypeScript#65954): `./stamp` finds stamp.ts before stamp/index.ts, until it's deleted.
// The first assertion shows that the cache still misses it. If a TypeScript update fixes that, swap in
// an edit the cache still misses, or delete this test. tsconfig.meta.md lists others.
it('reports a type error that a check reusing the cache misses', () => {
  const { cwd, write, run } = project({
    'tsconfig.json': JSON.stringify({
      compilerOptions: {
        incremental: true,
        module: 'esnext',
        moduleResolution: 'bundler',
        types: [],
      },
    }),
    'stamp/index.ts': "export const stamp = 'first class';\n",
    'stamps.ts': "export { stamp } from './stamp';\n",
    'postage.ts': "import { stamp } from './stamps';\n\nexport const pence: number = stamp;\n",
  });
  const cached = ['--no-install', 'tsc', '--noEmit'] as const;
  run('npx', ...cached);
  write('stamp.ts', 'export const stamp = 85;\n');
  run('npx', ...cached);
  rmSync(join(cwd, 'stamp.ts'));
  expect(run('npx', ...cached)).toEqual({ status: 0, stdout: '' });

  expect(run('npm', 'run', 'typecheck', '--silent')).toEqual({
    status: 1,
    stdout: "postage.ts(3,14): error TS2322: Type 'string' is not assignable to type 'number'.\n",
  });
});
