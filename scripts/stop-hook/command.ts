// What the hook's modules share for running programs: starting one, quoting an argument as a
// shell and the advice show it, and a temporary folder of the hook's own.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.

import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { withoutRepository } from '../repository-variables.ts';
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

/** What Node's `spawnSync` is given to start a program: what it runs, its arguments, and whether through a shell. */
type Spawned = {
  readonly file: string;
  readonly args: readonly string[];
  readonly shell: boolean;
};

/**
 * How to start `program` with `args` on `platform`, as `process.platform` names it. On Windows, npm
 * is npm.cmd, which Node runs only through a shell.
 */
export function spawned(program: string, args: readonly string[], platform: string): Spawned {
  if (platform !== 'win32' || program !== 'npm') return { file: program, args, shell: false };
  return { file: [program, ...args].map(quoted).join(' '), args: [], shell: true };
}

/**
 * Runs `program` with `args` in `cwd`, with `env` over the hook's own environment. A repository that
 * environment names is left out, so git, run here or by a check, uses the one `cwd` is in.
 */
export function command(
  program: string,
  args: readonly string[],
  cwd: string,
  env: Readonly<Record<string, string>> = {},
): Result {
  const { file, args: given, shell } = spawned(program, args, process.platform);
  const result = spawnSync(file, given, {
    cwd,
    shell,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    env: { ...withoutRepository(process.env), FORCE_COLOR: '0', NO_COLOR: '1', ...env },
  });
  requireStarted(program, result.error);
  return {
    status: result.status,
    stdout: result.stdout,
    output: `${result.stdout}${result.stderr}`.trim(),
  };
}

/**
 * How many characters of paths one command line may take: well under the 32,767 Windows allows a
 * program started without a shell, leaving room for the program and its other arguments.
 */
export const PATHS_LENGTH = 24_000;

/**
 * `paths` in order, in batches whose paths take at most `length` characters with a space each, so
 * no command line grows past what Windows allows. A longer path goes in a batch of its own.
 */
export function chunks(
  paths: readonly string[],
  length: number = PATHS_LENGTH,
): readonly (readonly string[])[] {
  const batches: string[][] = [];
  let size = 0;
  for (const path of paths) {
    const last = batches.at(-1);
    if (last !== undefined && size + path.length + 1 <= length) {
      last.push(path);
      size += path.length + 1;
    } else {
      batches.push([path]);
      size = path.length + 1;
    }
  }
  return batches;
}

/** What the name of each of the hook's own temporary folders starts with. */
const OWN_FOLDER = 'splitsmart-stop-hook-';

/** How long one of the hook's own temporary folders is kept: far longer than any stop takes. */
export const OWN_FOLDER_MS = 24 * 60 * 60 * 1000;

/**
 * A new, empty folder of the hook's own, in the system's temporary folder, so two hooks running at
 * once, even on two machines sharing the checkout, never share one.
 */
export function ownFolder(): string {
  return mkdtempSync(join(tmpdir(), OWN_FOLDER));
}

/** Whether `path` was last changed more than `age` ms before `now`. Gone, it wasn't. */
export function olderThan(age: number, path: string, now: number): boolean {
  return now - (statSync(path, { throwIfNoEntry: false })?.mtimeMs ?? now) > age;
}

/**
 * Deletes the hook's own folders in `folder`, the system's temporary folder by default, last
 * changed more than `OWN_FOLDER_MS` before `now`. A hook deletes its own when it's done, so these
 * are what a hook that was killed left behind. Only names with the hook's prefix are touched, and
 * one another hook deleted first is skipped.
 */
export function pruneOwnFolders(now: number, folder: string = tmpdir()): void {
  const own = readdirSync(folder).filter((entry) => entry.startsWith(OWN_FOLDER));
  for (const path of own.map((name) => join(folder, name))) {
    if (olderThan(OWN_FOLDER_MS, path, now)) rmSync(path, { force: true, recursive: true });
  }
}
