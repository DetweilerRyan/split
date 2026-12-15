// A Vite plugin that gives each Vitest run a dependency cache of its own, in a folder under `runs`
// named for this machine and the run's process, and deletes the folders of this machine's runs
// that have ended. Vite's `optimizeDeps.force` deletes the cache folder as a run starts, so two runs
// sharing one folder broke each other: the run already going answered 504 for a dependency the
// other had deleted, and a test file failed to import (#227). Folders of other machines, such as
// the dev container sharing this checkout, are left alone, since their processes can't be seen.
// vitest.config.ts adds it to the browser, motion and storybook projects, after any plugin that
// sets `cacheDir`. Vitest adds a folder per project inside it. Usage: `depsCachePerRun(runs)`.

import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { hostname } from 'node:os';
import path from 'node:path';

import type { Plugin } from 'vitest/config';

/** Whether the process `pid` is running. `EPERM` means it is, under another user. */
function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error instanceof Error && 'code' in error && error.code === 'EPERM';
  }
}

/** Deletes each folder in `runs` named `<prefix><pid>` whose process has ended. */
function deleteEnded(runs: string, prefix: string): void {
  for (const name of readdirSync(runs).filter((entry) => entry.startsWith(prefix))) {
    const pid = name.slice(prefix.length);
    if (/^\d+$/.test(pid) && !isRunning(Number(pid))) {
      try {
        rmSync(path.join(runs, name), { recursive: true, force: true });
      } catch {
        // A folder that can't go yet, such as one another user made, waits for a later run; tidying
        // up never stops this run.
      }
    }
  }
}

/** Sets Vite's `cacheDir` to this run's own folder under `runs`, deleting ended runs' folders. */
export function depsCachePerRun(runs: string): Plugin {
  return {
    name: 'deps-cache-per-run',
    config() {
      const prefix = `${hostname()}-`;
      mkdirSync(runs, { recursive: true });
      deleteEnded(runs, prefix);
      return { cacheDir: path.join(runs, `${prefix}${String(process.pid)}`) };
    },
  };
}
