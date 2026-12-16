#!/usr/bin/env node
// Fails when a file under app/ or src/ other than app/packagedFonts.ts names a Fontsource package
// (`@fontsource`), anywhere in it: a CSS `@import` or `url()`, an import, or a string such as a
// `<link>`'s `href`. Browser tests and stories load the app's fonts from those packages; the app
// loads app/fonts.ts's instead (#422). rev-dep refuses the packages in JavaScript and TypeScript
// imports, but reads no CSS and no string paths, so this covers those, as
// docs/engineering/dependency-direction.md says. `npm run lint` runs it from the repository root.
//
// Usage: node scripts/check-packaged-fonts.ts
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';

/** The folders whose files the app builds from, from the repository root. */
export const SOURCE_FOLDERS: readonly string[] = ['app', 'src'];

/** The one file that may name the packages. */
export const PACKAGED_FONTS = 'app/packagedFonts.ts';

/** The files the check reads, by extension: stylesheets and scripts. */
const CHECKED_EXTENSIONS: ReadonlySet<string> = new Set([
  '.css',
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.mts',
]);

/** Whether the check reads a file, by its path from the repository root. */
export function isChecked(file: string): boolean {
  return file !== PACKAGED_FONTS && CHECKED_EXTENSIONS.has(extname(file));
}

/** A file's path from the root, and its text. */
export type Source = { readonly file: string; readonly text: string };

/** An error for each file that names a Fontsource package, saying what to do instead. */
export function problems(sources: readonly Source[]): readonly string[] {
  return sources
    .filter(({ file, text }) => isChecked(file) && text.includes('@fontsource'))
    .map(
      ({ file }) =>
        `${file} names a Fontsource package. Only ${PACKAGED_FONTS} may load them, for browser ` +
        "tests and stories; the app loads app/fonts.ts's fonts (docs/engineering/dependency-direction.md).",
    );
}

/** The files the check reads under `root`, with their text. */
function sources(root: string): readonly Source[] {
  return SOURCE_FOLDERS.flatMap((folder) => {
    const dir = join(root, folder);
    if (!existsSync(dir)) return [];
    return readdirSync(dir, { recursive: true, encoding: 'utf8' })
      .map((path) => `${folder}/${path.split('\\').join('/')}`)
      .filter((file) => isChecked(file) && statSync(join(root, file)).isFile())
      .sort()
      .map((file) => ({ file, text: readFileSync(join(root, file), 'utf8') }));
  });
}

function run(): number {
  const errors = problems(sources(process.cwd()));
  for (const error of errors) console.error(error);
  if (errors.length > 0) return 1;
  console.log(`No file in ${SOURCE_FOLDERS.join(' or ')} but ${PACKAGED_FONTS} names @fontsource.`);
  return 0;
}

if (import.meta.main) process.exitCode = run();
