// A Vite plugin that lets the dev server serve files from the `node_modules` folder the app's
// packages are installed in, when that folder is outside the server's root. A worktree under
// .claude/worktrees/ without a `node_modules` of its own imports from the main checkout's, which
// Vite's `server.fs.allow` leaves out, so the server refused the Fontsource fonts with 403: Chromium
// failed to import the browser tests' setup, WebKit hung, and Storybook's dev server drew no fonts
// (#445). It allows that one folder and no other, since Storybook's dev server listens on every
// interface. vitest.config.ts adds it to every project, and .storybook/main.ts to Storybook's dev
// server. Usage: `plugins: [serveInstalledPackages()]`.

import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

import type { Plugin } from 'vitest/config';

/**
 * The `node_modules` folder the packages imported from a file in `root` are installed in: the
 * nearest one Node looks in that holds npm's `.package-lock.json`. Not merely the nearest that
 * exists: a worktree's own may hold only the browser projects' dependency cache, which
 * vitest.config.ts keeps there. `undefined` when npm installed none.
 */
export function installedPackageFolder(root: string): string | undefined {
  const lookups = createRequire(path.join(root, 'package.json')).resolve.paths('a-package') ?? [];
  return lookups.find(
    (folder) =>
      path.basename(folder) === 'node_modules' &&
      existsSync(path.join(folder, '.package-lock.json')),
  );
}

/** Adds the server root's `installedPackageFolder` to the folders it may serve. */
export function serveInstalledPackages(): Plugin {
  return {
    name: 'serve-installed-packages',
    // After Vite has resolved `server.fs.allow`, whose default, the workspace root, a value set
    // in the config would replace. Vitest and its browser provider add their folders the same way.
    configResolved(config) {
      const { allow } = config.server.fs;
      const folder = installedPackageFolder(config.root);
      if (folder === undefined) return;
      // Vite's own entries use forward slashes, which a Windows path has to match.
      const entry = folder.split(path.sep).join('/');
      if (!allow.includes(entry)) allow.push(entry);
    },
  };
}
