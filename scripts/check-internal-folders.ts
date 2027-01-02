#!/usr/bin/env node
// Fails when a file in an `internal/` folder in src/ is imported from outside the folder that holds
// that `internal/` folder. A module's private files go there, as docs/engineering/code-layout.md
// says. It finds each `internal/` folder itself, so a new one needs no entry anywhere.
// `npm run lint` runs it from the repository root. Why it's a script of its own is in
// docs/engineering/dependency-direction.meta.md, under "Only its own folder imports an `internal/`
// file"; read that only when changing or questioning the script.
//
// Usage: node scripts/check-internal-folders.ts
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.

import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { type Use, usesOf } from './importers.ts';

/**
 * The folder whose files may import `file`, given by its path from the repository root: the one that
 * holds the nearest `internal/` folder around it, or null when it's in none.
 */
export function holderOf(file: string): string | null {
  const end = file.lastIndexOf('/internal/');
  return end === -1 ? null : file.slice(0, end);
}

/** An error for each import of an `internal/` file from outside the folder that holds it. */
export function problems(uses: readonly Use[]): readonly string[] {
  return uses.flatMap(({ file, importers }) => {
    const holder = holderOf(file);
    if (holder === null) return [];
    return importers
      .filter((importer) => !importer.startsWith(`${holder}/`))
      .map(
        (importer) =>
          `${importer} imports ${file}, which is private to ${holder}/. Import that folder's entry ` +
          'module instead, as docs/engineering/code-layout.md#where-a-module-goes says.',
      );
  });
}

/** A file of code. rev-dep lists no importers of anything else, such as a stylesheet. */
const CODE = /\.[cm]?[jt]sx?$/;

/** The files of code in src/'s `internal/` folders, by path from `root`. */
function internalFiles(root: string): readonly string[] {
  const src = join(root, 'src');
  if (!existsSync(src)) return [];
  return readdirSync(src, { recursive: true, encoding: 'utf8' })
    .map((path) => `src/${path.split('\\').join('/')}`)
    .filter(
      (file) => holderOf(file) !== null && CODE.test(file) && statSync(join(root, file)).isFile(),
    )
    .sort();
}

function run(): number {
  const found = usesOf(internalFiles(process.cwd()));
  if ('error' in found) {
    console.error(found.error);
    return 1;
  }
  const errors = problems(found.uses);
  for (const error of errors) console.error(error);
  if (errors.length > 0) return 1;
  console.log('Every internal/ folder in src/ is imported only from the folder that holds it.');
  return 0;
}

if (import.meta.main) process.exitCode = run();
