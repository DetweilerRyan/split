#!/usr/bin/env node
// Fails when a module the browser loads before the Temporal polyfill reaches app code early.
// README.md beside this file says what it checks, and how to fix a failure.
//
// This file only connects run.ts to the real file system and the process; the modules beside it
// do the work.
//
// Usage: node scripts/check-entry-imports/check-entry-imports.ts
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Project } from './modules.ts';
import { run } from './run.ts';

/** The project at `root`, read from disk. */
function projectAt(root: string): Project {
  function isFile(path: string) {
    return existsSync(join(root, path)) && statSync(join(root, path)).isFile();
  }
  return {
    filesUnder(folder) {
      const dir = join(root, folder);
      if (!existsSync(dir)) return [];
      return readdirSync(dir, { recursive: true, encoding: 'utf8' })
        .map((path) => `${folder}/${path.split('\\').join('/')}`)
        .filter(isFile);
    },
    isFile,
    read: (path) => readFileSync(join(root, path), 'utf8'),
  };
}

if (import.meta.main) {
  const { status, stdout, stderr } = run(projectAt(process.cwd()));
  for (const line of stdout) console.log(line);
  for (const line of stderr) console.error(line);
  process.exitCode = status;
}
