// What the hook's modules share for running programs: starting one, quoting an argument as a
// shell and the advice show it, and a temporary folder of the hook's own.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.

import { spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { requireStarted } from '../spawned.ts';

/** What a program that ran gave back: its exit status, its standard output, and both streams. */
export type Result = {
  readonly status: number | null;
  readonly stdout: string;
  readonly output: string;
};

/** `argument` as a shell takes it, and as the advice shows it: in double quotes unless it's plain. */
export function quoted(argument: string): string {
  return /^[\w./:=@-]+$/.test(argument) ? argument : `"${argument}"`;
}

/** Runs `program` with `args` in `cwd`, with `env` over the hook's own environment. */
export function command(
  program: string,
  args: readonly string[],
  cwd: string,
  env: Readonly<Record<string, string>> = {},
): Result {
  // On Windows, npm is npm.cmd, which Node runs only through a shell.
  const shell = process.platform === 'win32' && program === 'npm';
  const result = spawnSync(
    shell ? [program, ...args].map(quoted).join(' ') : program,
    shell ? [] : args,
    {
      cwd,
      shell,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1', ...env },
    },
  );
  requireStarted(program, result.error);
  return {
    status: result.status,
    stdout: result.stdout,
    output: `${result.stdout}${result.stderr}`.trim(),
  };
}

/**
 * A new, empty folder of the hook's own, in the system's temporary folder, so two hooks running at
 * once, even on two machines sharing the checkout, never share one.
 */
export function ownFolder(): string {
  return mkdtempSync(join(tmpdir(), 'splitsmart-stop-hook-'));
}
