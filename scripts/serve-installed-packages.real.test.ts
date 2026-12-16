import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { describe, expect, it, onTestFinished } from 'vitest';
import { createViteServer } from 'vitest/node';

import {
  type WarningRecord,
  installedPackageFolder,
  serveInstalledPackages,
} from './serve-installed-packages';

/**
 * A checkout whose `node_modules` holds an installed package and npm's `.package-lock.json`, with
 * a file outside it, a worktree inside it whose own `node_modules` holds only a cache, as a
 * worktree's does before `npm ci`, and a `node_modules` above it, as another project's might be.
 * The folders go when the test ends.
 */
async function checkoutWithWorktree() {
  const base = await realpath(await mkdtemp(path.join(tmpdir(), 'serve-installed-packages-')));
  onTestFinished(async () => {
    await rm(base, { recursive: true, force: true });
  });
  const above = path.join(base, 'node_modules');
  const checkout = path.join(base, 'checkout');
  const installed = path.join(checkout, 'node_modules');
  const worktree = path.join(checkout, '.claude', 'worktrees', 'branch');
  await mkdir(path.join(above, 'other'), { recursive: true });
  await writeFile(path.join(above, '.package-lock.json'), '{}\n');
  await writeFile(path.join(above, 'other', 'index.js'), 'another project');
  await mkdir(path.join(installed, 'a-font', 'files'), { recursive: true });
  await writeFile(path.join(installed, '.package-lock.json'), '{}\n');
  await writeFile(path.join(installed, 'a-font', 'files', 'face.woff2'), 'a face');
  await writeFile(path.join(checkout, 'outside.txt'), 'not a package');
  await mkdir(path.join(worktree, 'node_modules', '.vite'), { recursive: true });
  await writeFile(path.join(worktree, 'package.json'), '{ "name": "branch" }\n');
  return { above, checkout, installed, worktree };
}

/** A real Vite dev server rooted at `root`, with the plugin or without, closed when the test ends. */
async function startServer(root: string, withPlugin: boolean): Promise<string> {
  const server = await createViteServer({
    root,
    configFile: false,
    logLevel: 'silent',
    plugins: withPlugin ? [serveInstalledPackages({})] : [],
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

/**
 * The warnings Vite's logger gives while a dev server rooted at `root`, with the plugin, starts.
 * The plugin records what it warned about in `env`. The server closes before this returns.
 */
async function warningsFor(
  root: string,
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the plugin records the folder it warned about here.
  env: WarningRecord,
): Promise<readonly string[]> {
  const warnings: string[] = [];
  const server = await createViteServer({
    root,
    configFile: false,
    plugins: [serveInstalledPackages(env)],
    customLogger: {
      info: () => undefined,
      warn: (message) => {
        warnings.push(message);
      },
      warnOnce: () => undefined,
      error: () => undefined,
      clearScreen: () => undefined,
      hasErrorLogged: () => false,
      hasWarned: false,
    },
  });
  await server.close();
  return warnings;
}

/** The status the server at `base` answers for the file at `file`, asked for by its path. */
async function statusFor(base: string, file: string): Promise<number> {
  const response = await fetch(`${base}/@fs${file}`);
  await response.text();
  return response.status;
}

describe('installedPackageFolder', () => {
  it("gives the nearest node_modules with npm's lock, past a worktree's cache-only one", async () => {
    const { installed, worktree } = await checkoutWithWorktree();
    expect(installedPackageFolder(worktree)).toBe(installed);
  });

  it('gives nothing when no node_modules has a lock', async () => {
    const root = await realpath(await mkdtemp(path.join(tmpdir(), 'serve-installed-packages-')));
    onTestFinished(async () => {
      await rm(root, { recursive: true, force: true });
    });
    await mkdir(path.join(root, 'node_modules', '.vite'), { recursive: true });
    expect(installedPackageFolder(root)).toBeUndefined();
  });
});

describe('serveInstalledPackages', () => {
  it("serves a package from the installed node_modules outside the server's root", async () => {
    const { installed, worktree } = await checkoutWithWorktree();
    const base = await startServer(worktree, true);
    expect(await statusFor(base, path.join(installed, 'a-font', 'files', 'face.woff2'))).toBe(200);
  });

  it('still refuses a node_modules further up, though it has a lock of its own', async () => {
    const { above, worktree } = await checkoutWithWorktree();
    const base = await startServer(worktree, true);
    expect(await statusFor(base, path.join(above, 'other', 'index.js'))).toBe(403);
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

  it("warns once that the packages are outside the checkout, so its lockfile isn't used", async () => {
    const { installed, worktree } = await checkoutWithWorktree();
    const env = {};
    expect(await warningsFor(worktree, env)).toEqual([
      `Serving packages from ${installed}, outside this checkout; run npm ci here so they match this branch's lockfile.`,
    ]);
    expect(await warningsFor(worktree, env)).toEqual([]);
  });

  it("doesn't warn when the packages are the root's own", async () => {
    const { checkout } = await checkoutWithWorktree();
    expect(await warningsFor(checkout, {})).toEqual([]);
  });
});
