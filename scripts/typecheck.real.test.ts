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

/** tsc prints another format in colour, so a FORCE_COLOR outside the test doesn't reach it. */
const env = { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' };

/**
 * A project holding `held`, with the repository's TypeScript, `typecheck` script and
 * `tsconfig.json`, as `next build` leaves that config, since it fills in a missing option.
 */
async function project(held: Readonly<Record<string, string>>) {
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
  for (const [path, content] of Object.entries(held)) write(path, content);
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
  /** Checks the project with `command`, and gives how it ended and what it printed. */
  function check(...command: readonly string[]) {
    const [program = '', ...args] = command;
    const { status, stdout } = spawnSync(program, args, { cwd, env, encoding: 'utf8' });
    return { status, stdout };
  }
  /** Checks the project, deletes stamp.ts after adding it, and checks it again each time. */
  function afterShadowRemoved(...command: readonly string[]) {
    check(...command);
    write('stamp.ts', 'export const stamp = 85;\n');
    check(...command);
    rmSync(join(cwd, 'stamp.ts'));
    return check(...command);
  }
  return { check, afterShadowRemoved };
}

it('reports a type error that a check reusing the cache misses', async () => {
  // The cache still misses it. If a TypeScript update fixes that, swap in an edit the cache still
  // misses, or delete this test. tsconfig.meta.md lists others.
  const cached = await project(files);
  expect(
    cached.afterShadowRemoved('npx', '--no-install', 'tsc', '--noEmit', '--incremental'),
  ).toEqual({
    status: 0,
    stdout: '',
  });

  const repository = await project(files);
  expect(repository.afterShadowRemoved('npm', 'run', 'typecheck', '--silent')).toEqual({
    status: 1,
    stdout: error,
  });
});

it('reports a function that only the data service’s own settings refuse', async () => {
  // Settings as Convex asks for them, read before a deploy: a `lib` with no `Temporal`, which the
  // repository's own settings have.
  const settings = {
    extends: '../tsconfig.json',
    compilerOptions: { lib: ['ES2023', 'dom'] },
    include: ['./**/*'],
  };
  const { check } = await project({
    'convex/tsconfig.json': JSON.stringify(settings),
    'convex/fares.ts': 'export const today = Temporal.Now.plainDateISO();\n',
  });

  expect(check('npx', '--no-install', 'tsc', '--noEmit')).toEqual({ status: 0, stdout: '' });
  // The last line says which check failed, since the error can name a file outside convex/.
  expect(check('npm', 'run', 'typecheck', '--silent')).toEqual({
    status: 1,
    stdout:
      "convex/fares.ts(1,22): error TS2304: Cannot find name 'Temporal'.\n" +
      'Only the check with convex/tsconfig.json failed: docs/engineering/convex.md says where to look.\n',
  });
});
