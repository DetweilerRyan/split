#!/usr/bin/env node
// Fails when a module builds on the shared document, `src/utils/shared-document/sharedDocument.ts`, without a merge
// test beside it, or reaches past it into its private parts. A module builds on it when it imports
// `shared`, whose parts describe a document and give the actions that change one. `npm run lint`
// runs it from the repository root.
//
// Usage: node scripts/check-merge-tests.ts
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.

import { existsSync, readFileSync, readdirSync } from 'node:fs';

/** The folders that hold the app's code, from the repository root. */
const FOLDERS = ['src', 'app', 'convex'] as const;

/** A code file's path from the repository root, and its text. */
export type Code = { readonly file: string; readonly text: string };

const GUIDE = 'docs/engineering/testing/merge-testing.md';
/**
 * Describing a document, with `shared` from the shared document's module: by name, as a namespace,
 * or by an `import()`, which could take anything.
 */
const DESCRIBES =
  /import\s*(?:\{[^}]*\bshared\b[^}]*\}|\*\s*as\s+\w+)\s*from\s*['"][^'"]*\/sharedDocument['"]|\bimport\s*\(\s*['"`][^'"`]*\/sharedDocument['"`]/;
/** The shared document's own folder, which the kit's tests of the document cover. */
const OWN = 'src/utils/shared-document/';
/**
 * An import of anything in the shared document's folder but its module and its test kit: with
 * `from`, with `import()`, or for its effects alone.
 */
const PRIVATE =
  /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s*)['"`][^'"`]*\/shared-document\/(?!sharedDocument(?:\.testing)?['"`])/;
const RUNS_THE_KIT = /^\s*describeMerging\b/m;

function isTest(file: string): boolean {
  return file.includes('.test.') || file.includes('.testing.');
}

/** An error for each module in `files` that breaks a rule, saying what to do about it. */
export function problems(files: readonly Code[]): readonly string[] {
  const texts = new Map(files.map(({ file, text }) => [file, text]));
  return files.flatMap(({ file, text }) => {
    if (PRIVATE.test(text) && !file.startsWith(OWN)) {
      return [
        `${file} imports a private part of the shared document. Import src/utils/shared-document/sharedDocument.ts.`,
      ];
    }
    if (isTest(file) || file.startsWith(OWN) || !DESCRIBES.test(text)) return [];
    const test = file.replace(/\.tsx?$/, '.merge.property.test.ts');
    return RUNS_THE_KIT.test(texts.get(test) ?? '')
      ? []
      : [
          `${file} describes a shared document, but ${test} doesn't call describeMerging. Add it as ${GUIDE} says.`,
        ];
  });
}

/** The TypeScript files in the app's folders. */
function codeFiles(): readonly Code[] {
  return FOLDERS.filter((folder) => existsSync(folder)).flatMap((folder) =>
    readdirSync(folder, { recursive: true, encoding: 'utf8' })
      .map((path) => `${folder}/${path.split('\\').join('/')}`)
      .filter((file) => /\.tsx?$/.test(file))
      .map((file) => ({ file, text: readFileSync(file, 'utf8') })),
  );
}

if (import.meta.main) {
  const errors = problems(codeFiles());
  for (const error of errors) console.error(error);
  if (errors.length > 0) process.exitCode = 1;
  else console.log('Everything built on the shared document has a merge test.');
}
