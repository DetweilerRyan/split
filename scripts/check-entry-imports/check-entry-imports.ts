#!/usr/bin/env node
// Fails when a module the browser loads before the Temporal polyfill reaches app code early.
// README.md beside this file says what it checks, and how to fix a failure.
//
// This file only connects run.ts to Next's analyzer, the file system and the process; the modules
// beside it do the work.
//
// Usage: node scripts/check-entry-imports/check-entry-imports.ts [--package-root <name>]... [saved export]
// Without an export, it runs `next analyze` on the app in the current folder, then reads the
// graph `next analyze export` writes. With one, it reads that saved export instead. Each
// `--package-root` names a root, without brackets, whose modules are packages, such as a Turbopack
// additional root.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { type Outcome, run } from './run.ts';

/** The snapshot `next analyze` saves, so the export reads this run's graph and no older one. */
const SNAPSHOT = 'entry-imports';

/** The analyzer's export can be several megabytes, past spawnSync's default buffer. */
const MAX_BUFFER = 512 * 1024 * 1024;

/** Runs the app's own `next` in `cwd` with `args`: its exit status, and what it printed. */
function next(cwd: string, args: readonly string[]) {
  const bin = createRequire(join(cwd, 'package.json')).resolve('next/dist/bin/next');
  const result = spawnSync(process.execPath, [bin, ...args], {
    cwd,
    encoding: 'utf8',
    maxBuffer: MAX_BUFFER,
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

/** The failure of `next` run with `args`, with what it printed. */
function failed(args: readonly string[], printed: string): Outcome {
  return {
    status: 1,
    stdout: [],
    stderr: [
      `next ${args.join(' ')} failed, so the check couldn't read the module graph:`,
      printed.trimEnd(),
    ],
  };
}

/** The graph of the app in `cwd`, as `next analyze export` writes it, or why it couldn't be read. */
function analyze(cwd: string): { readonly graph: string } | Outcome {
  const build = ['analyze', '--output', '--snapshot', SNAPSHOT];
  const built = next(cwd, build);
  if (built.status !== 0) return failed(build, `${built.stdout}${built.stderr}`);
  const read = ['analyze', 'export', '--snapshot', SNAPSHOT];
  const exported = next(cwd, read);
  if (exported.status !== 0) return failed(read, exported.stderr);
  return { graph: exported.stdout };
}

if (import.meta.main) {
  const cwd = process.cwd();
  const { values, positionals } = parseArgs({
    options: { 'package-root': { type: 'string', multiple: true, default: [] } },
    allowPositionals: true,
  });
  const [saved] = positionals;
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
  process.exitCode = status;
}
