// A Vite plugin that lets the dev server serve files from the `node_modules` folder the app's
// packages are installed in, when that folder is outside the server's root. A worktree under
// .claude/worktrees/ without a `node_modules` of its own imports from the main checkout's, which
// Vite's `server.fs.allow` leaves out, so the server refused the Fontsource fonts with 403: Chromium
// failed to import the browser tests' setup, WebKit hung, and Storybook's dev server drew no fonts
// (#445). vitest.config.ts adds it to every project, and .storybook/main.ts to Storybook's dev
// server. Usage: `plugins: [serveInstalledPackages()]`.

import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

import type { Plugin } from 'vitest/config';

/**
 * The `node_modules` folders Node looks in for a package imported from a file in `root`, nearest
 * first, that exist. Every one, not only the nearest: a worktree's own may hold only the browser
 * projects' dependency cache, which vitest.config.ts keeps there. Node's global folders, which have
 * other names, are left out.
 */
export function installedPackageFolders(root: string): readonly string[] {
  const lookups = createRequire(path.join(root, 'package.json')).resolve.paths('a-package') ?? [];
  return lookups.filter((folder) => path.basename(folder) === 'node_modules' && existsSync(folder));
}

/** Adds each of `installedPackageFolders` of the server's root to the folders it may serve. */
export function serveInstalledPackages(): Plugin {
  return {
    name: 'serve-installed-packages',
    // After Vite has resolved `server.fs.allow`, whose default, the workspace root, a value set
    // in the config would replace. Vitest and its browser provider add their folders the same way.
    configResolved(config) {
      const { allow } = config.server.fs;
      for (const folder of installedPackageFolders(config.root)) {
        if (!allow.includes(folder)) allow.push(folder);
      }
    },
  };
}
