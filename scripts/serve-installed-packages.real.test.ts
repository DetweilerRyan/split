import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { describe, expect, it, onTestFinished } from 'vitest';
import { createViteServer } from 'vitest/node';

import { installedPackageFolders, serveInstalledPackages } from './serve-installed-packages';

/**
 * A checkout with a package installed in its `node_modules`, a file outside it, and a worktree
 * inside it whose own `node_modules` holds only a cache, as a worktree's does before `npm ci`. The
 * folders go when the test ends.
 */
async function checkoutWithWorktree() {
  const checkout = await realpath(await mkdtemp(path.join(tmpdir(), 'serve-installed-packages-')));
  onTestFinished(async () => {
    await rm(checkout, { recursive: true, force: true });
  });
  const installed = path.join(checkout, 'node_modules');
  const worktree = path.join(checkout, '.claude', 'worktrees', 'branch');
  await mkdir(path.join(installed, 'a-font', 'files'), { recursive: true });
  await writeFile(path.join(installed, 'a-font', 'files', 'face.woff2'), 'a face');
  await writeFile(path.join(checkout, 'outside.txt'), 'not a package');
  await mkdir(path.join(worktree, 'node_modules', '.vite'), { recursive: true });
  await writeFile(path.join(worktree, 'package.json'), '{ "name": "branch" }\n');
  return { checkout, installed, worktree };
}

/** A real Vite dev server rooted at `root`, with the plugin or without, closed when the test ends. */
async function startServer(root: string, withPlugin: boolean): Promise<string> {
  const server = await createViteServer({
    root,
    configFile: false,
    logLevel: 'silent',
    plugins: withPlugin ? [serveInstalledPackages()] : [],
    server: { port: 0, host: '127.0.0.1' },
  });
  onTestFinished(async () => {
    await server.close();
  });
  await server.listen();
  const address = server.httpServer?.address();
  if (address === null || address === undefined || typeof address === 'string') {
    throw new Error('The server has no port');
  }
  return `http://127.0.0.1:${String(address.port)}`;
}

/** The status the server at `base` answers for the file at `file`, asked for by its path. */
async function statusFor(base: string, file: string): Promise<number> {
  const response = await fetch(`${base}/@fs${file}`);
  await response.text();
  return response.status;
}

describe('installedPackageFolders', () => {
  it("gives each node_modules folder above the root that exists, nearest first, the root's own included", async () => {
    const { checkout, installed, worktree } = await checkoutWithWorktree();
    const folders = installedPackageFolders(worktree).filter((folder) =>
      folder.startsWith(checkout),
    );
    expect(folders).toEqual([path.join(worktree, 'node_modules'), installed]);
  });
});

describe('serveInstalledPackages', () => {
  it("serves a package from a node_modules folder outside the server's root", async () => {
    const { installed, worktree } = await checkoutWithWorktree();
    const base = await startServer(worktree, true);
    expect(await statusFor(base, path.join(installed, 'a-font', 'files', 'face.woff2'))).toBe(200);
  });

  it('still refuses a file outside the root that is in no node_modules folder', async () => {
    const { checkout, worktree } = await checkoutWithWorktree();
    const base = await startServer(worktree, true);
    expect(await statusFor(base, path.join(checkout, 'outside.txt'))).toBe(403);
  });

  it('is needed: without it, the server refuses the package', async () => {
    const { installed, worktree } = await checkoutWithWorktree();
    const base = await startServer(worktree, false);
    expect(await statusFor(base, path.join(installed, 'a-font', 'files', 'face.woff2'))).toBe(403);
  });
});
