import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { chmod, mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { hostname, tmpdir } from 'node:os';
import path from 'node:path';

import { describe, expect, it, onTestFinished } from 'vitest';
import type { Plugin } from 'vitest/config';
import { createViteServer } from 'vitest/node';

import { depsCachePerRun } from './deps-cache-per-run';

/** A plugin that sets `cacheDir`, as Storybook's Vitest addon does. */
const addonCache: Plugin = { name: 'addon-cache', config: () => ({ cacheDir: '/addon/cache' }) };

/** An empty folder for the runs' caches, which goes when the test ends. */
async function runsFolder(): Promise<string> {
  const parent = await mkdtemp(path.join(tmpdir(), 'deps-cache-per-run-'));
  onTestFinished(async () => {
    await rm(parent, { recursive: true, force: true });
  });
  return path.join(parent, 'runs');
}

/** The `cacheDir` a Vite server ends up with when `depsCachePerRun(runs)` follows `addonCache`. */
async function resolvedCacheDir(runs: string): Promise<string> {
  const server = await createViteServer({
    root: path.dirname(runs),
    configFile: false,
    logLevel: 'silent',
    plugins: [addonCache, depsCachePerRun(runs)],
  });
  await server.close();
  return server.config.cacheDir;
}

/** The pid of a process another user runs: the first of root's, as `ps` lists them. */
function anotherUsersPid(): number {
  const listed = spawnSync('ps', ['-u', 'root', '-o', 'pid='], { encoding: 'utf8' }).stdout;
  return Number(listed.trim().split(/\s+/)[0]);
}

/** The pid of a process that has ended. */
function endedPid(): number {
  const { pid } = spawnSync(process.execPath, ['-e', '']);
  return pid;
}

describe('depsCachePerRun', () => {
  it("sets the cache to this run's own folder, named for this machine and process", async () => {
    const runs = await runsFolder();
    expect(await resolvedCacheDir(runs)).toBe(
      path.join(runs, `${hostname()}-${String(process.pid)}`),
    );
  });

  it("deletes the folder of this machine's run that has ended", async () => {
    const runs = await runsFolder();
    const ended = path.join(runs, `${hostname()}-${String(endedPid())}`);
    await mkdir(path.join(ended, 'vitest'), { recursive: true });
    await resolvedCacheDir(runs);
    expect(existsSync(ended)).toBe(false);
  });

  it("keeps the folder of this machine's run that is still going", async () => {
    const runs = await runsFolder();
    const going = `${hostname()}-${String(process.ppid)}`;
    await mkdir(path.join(runs, going), { recursive: true });
    await resolvedCacheDir(runs);
    expect(await readdir(runs)).toStrictEqual([going]);
  });

  it("keeps another machine's folders and other names, whatever their process", async () => {
    const runs = await runsFolder();
    // A name as long as this one's, so only its letters tell the machines apart.
    const another = 'x'.repeat(hostname().length);
    const kept = [`${another}-${String(endedPid())}`, `${hostname()}-notes`].toSorted();
    await Promise.all(kept.map((name) => mkdir(path.join(runs, name), { recursive: true })));
    await resolvedCacheDir(runs);
    expect((await readdir(runs)).toSorted()).toStrictEqual(kept);
  });

  it("keeps the folder of a run another user's process is going", async () => {
    const runs = await runsFolder();
    const going = `${hostname()}-${String(anotherUsersPid())}`;
    await mkdir(path.join(runs, going), { recursive: true });
    await resolvedCacheDir(runs);
    expect(await readdir(runs)).toStrictEqual([going]);
  });

  // Root can delete anything, so the folder can't be made to stay.
  it.skipIf(process.getuid?.() === 0)(
    "still sets the cache when an ended run's folder can't be deleted",
    async () => {
      const runs = await runsFolder();
      const stuck = `${hostname()}-${String(endedPid())}`;
      await mkdir(path.join(runs, stuck, 'deps'), { recursive: true });
      await chmod(path.join(runs, stuck), 0o555);
      onTestFinished(async () => {
        await chmod(path.join(runs, stuck), 0o755);
      });
      expect(await resolvedCacheDir(runs)).toBe(
        path.join(runs, `${hostname()}-${String(process.pid)}`),
      );
    },
  );
});
