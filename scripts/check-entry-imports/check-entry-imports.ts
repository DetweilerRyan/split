#!/usr/bin/env node
// Fails when a module the browser loads before the Temporal polyfill reaches app code early.
// README.md beside this file says what it checks, and how to fix a failure.
//
// This file only connects run.ts to Next's analyzer, the file system and the process; the modules
// beside it do the work.
//
// Usage: node scripts/check-entry-imports/check-entry-imports.ts [--package-root <name>]... [saved export]
// Without an export, it runs `next analyze` on the app in the current folder, then reads the
// graph `next analyze export` writes. It analyzes into a folder of its own, made for the run and
// removed after it, which it names to Next in THROWAWAY_DIST_DIR. With an export, it reads that
// saved export instead. Each `--package-root` names a root, without brackets, whose modules are
// packages, such as a Turbopack additional root.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, join } from 'node:path';
import { parseArgs } from 'node:util';

import { type Outcome, run } from './run.ts';

/** The snapshot `next analyze` saves, so the export reads this run's graph and no older one. */
const SNAPSHOT = 'entry-imports';

/** The analyzer's export can be several megabytes, past spawnSync's default buffer. */
const MAX_BUFFER = 512 * 1024 * 1024;

/** The variable that names the folder the app's next.config.ts builds into instead of `.next`. */
const DIST_DIR_VARIABLE = 'THROWAWAY_DIST_DIR';

/** What the name of the check's own build folder, at the app's root, starts with. */
const DIST_DIR_PREFIX = '.next-entry-imports-';

/** Runs the app's own `next` in `cwd` with `args` and `env`: its exit status, and what it printed. */
function next(
  cwd: string,
  args: readonly string[],
  env: Readonly<NodeJS.ProcessEnv> = process.env,
) {
  const bin = createRequire(join(cwd, 'package.json')).resolve('next/dist/bin/next');
  const result = spawnSync(process.execPath, [bin, ...args], {
    cwd,
    env,
    encoding: 'utf8',
    maxBuffer: MAX_BUFFER,
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

/** The failure of `next` run with `args`, with any `advice`, then what it printed. */
function failed(args: readonly string[], printed: string, advice?: string): Outcome {
  const failure = `next ${args.join(' ')} failed, so the check couldn't read the module graph`;
  return {
    status: 1,
    stdout: [],
    stderr: [advice === undefined ? `${failure}:` : `${failure}. ${advice}:`, printed.trimEnd()],
  };
}

/**
 * The graph of the app in `cwd`, as `next analyze export` writes it, or why it couldn't be read.
 * It analyzes into `distDir`, a fresh folder at the app's root, so no cache in `.next` can crash it.
 */
function analyzeInto(cwd: string, distDir: string): { readonly graph: string } | Outcome {
  const build = ['analyze', '--output', '--snapshot', SNAPSHOT];
  const built = next(cwd, build, { ...process.env, [DIST_DIR_VARIABLE]: distDir });
  if (built.status !== 0)
    return failed(
      build,
      `${built.stdout}${built.stderr}`,
      `It analyzes into ${distDir}, a folder made for this run, so no earlier build's cache caused this. ` +
        'Fix what Next names below, or run the check again if it names only Turbopack',
    );
  if (!existsSync(join(cwd, distDir, 'diagnostics', 'analyze')))
    return {
      status: 1,
      stdout: [],
      stderr: [
        `next analyze wrote nothing to ${distDir}, the folder the check named in ${DIST_DIR_VARIABLE}. ` +
          `Make next.config.ts set distDir to ${DIST_DIR_VARIABLE} when it's set, so the analysis never shares .next.`,
      ],
    };
  const read = ['analyze', 'export', '--dist-dir', distDir, '--snapshot', SNAPSHOT];
  const exported = next(cwd, read);
  if (exported.status !== 0) return failed(read, exported.stderr);
  return { graph: exported.stdout };
}

/** The exit status for each signal that stops the check: 128 and the signal's number. */
const SIGNAL_STATUS = { SIGINT: 130, SIGTERM: 143 } as const;

/**
 * Listens for SIGINT and SIGTERM, since Node dies at once on them unless something listens, which
 * would skip removing the check's folder. Returns the exit status of the first that arrives, or
 * `null`. Node runs a listener only once the check's own code has, so read it after a turn of the
 * event loop.
 */
function listenForStop(): () => number | null {
  let stopped: number | null = null;
  for (const [signal, status] of Object.entries(SIGNAL_STATUS)) {
    process.once(signal, () => {
      stopped ??= status;
    });
  }
  return () => stopped;
}

/** `analyzeInto` a folder of its own at `cwd`'s root, which it removes once it has the graph. */
function analyze(cwd: string): { readonly graph: string } | Outcome {
  const distDir = mkdtempSync(join(cwd, DIST_DIR_PREFIX));
  try {
    return analyzeInto(cwd, basename(distDir));
  } finally {
    rmSync(distDir, { recursive: true, force: true, maxRetries: 3 });
  }
}

if (import.meta.main) {
  const cwd = process.cwd();
  const { values, positionals } = parseArgs({
    options: { 'package-root': { type: 'string', multiple: true, default: [] } },
    allowPositionals: true,
  });
  const [saved] = positionals;
  const stopped = listenForStop();
  const analyzed = saved === undefined ? analyze(cwd) : { graph: readFileSync(saved, 'utf8') };
  const { status, stdout, stderr } =
    'graph' in analyzed
      ? run({
          graph: analyzed.graph,
          read: (path) => {
            const file = join(cwd, path);
            return existsSync(file) ? readFileSync(file, 'utf8') : null;
          },
          packageRoots: values['package-root'],
        })
      : analyzed;
  for (const line of stdout) console.log(line);
  for (const line of stderr) console.error(line);
  // A turn of the event loop, so a signal that arrived while Next ran reaches its listener.
  await new Promise((resolve) => setImmediate(resolve));
  process.exitCode = stopped() ?? status;
}
