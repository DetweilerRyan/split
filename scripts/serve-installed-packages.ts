// A Vite plugin that lets the dev server serve files from the `node_modules` folder the app's
// packages are installed in, when that folder is outside the server's root. A worktree under
// .claude/worktrees/ without a `node_modules` of its own imports from the main checkout's, which
// Vite's `server.fs.allow` leaves out, so the server refused the Fontsource fonts with 403: Chromium
// failed to import the browser tests' setup, WebKit hung, and Storybook's dev server drew no fonts
// (#445). It allows that one folder and no other, since Storybook's dev server listens on every
// interface. When the folder is outside the root it warns once, through Vite's logger, since the
// main checkout's packages may not match this branch's lockfile.
//
// It finds the folder by npm's `.package-lock.json`, which is npm's own internal file, not a
// documented interface. If npm stops writing it, the plugin adds nothing and the server refuses the
// outside folder with 403 again, as it did before: it fails safe, never allowing more.
//
// vitest.config.ts adds it to every project, and .storybook/main.ts to Storybook's dev server.
// Usage: `plugins: [serveInstalledPackages()]`.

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

/**
 * The environment variable naming the folder this process has warned about, so the warning comes
 * once a run. A module-level flag wouldn't do: Vitest loads its config, and this module with it,
 * more than once a run, and such a flag warned once for each project.
 */
const WARNED = 'SPLITSMART_WARNED_PACKAGES_FOLDER';

/** Where the plugin records the folder it has warned about: `process.env`, or a test's own. */
// oxlint-disable-next-line readonly/types -- the plugin writes the folder it warned about here.
export type WarningRecord = Record<string, string | undefined>;

/** Whether `folder` is outside `root`. */
function isOutside(folder: string, root: string): boolean {
  const relative = path.relative(root, folder);
  return relative.startsWith('..') || path.isAbsolute(relative);
}

/**
 * Adds the server root's `installedPackageFolder` to the folders it may serve, and warns, once for
 * each `env`, when that folder is outside the root. `env` is `process.env` but in tests, so the
 * warning comes once a run, and processes this one starts don't warn again.
 */
export function serveInstalledPackages(
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- it records the folder it warned about here.
  env: WarningRecord = process.env,
): Plugin {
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
      if (isOutside(folder, config.root) && env[WARNED] !== folder) {
        env[WARNED] = folder;
        config.logger.warn(
          `Serving packages from ${folder}, outside this checkout; run npm ci here so they match this branch's lockfile.`,
        );
      }
    },
  };
}
