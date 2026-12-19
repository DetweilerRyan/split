// Formatting at a stop: `npm run format`'s tools, oxfmt and scripts/format-features.ts, on only the
// files the session changed, in place, and which of them that changed.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.

import { lstatSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chunks, command } from './command.ts';

/** What formatting the changed files did: those it changed, and the output of each run that failed. */
export type Formatted = {
  readonly reformatted: readonly string[];
  readonly failures: readonly string[];
};

/** The scripts that format: oxfmt's own, and the one `npm run format` formats `.feature` files with. */
export type Formatters = { readonly oxfmt: string; readonly features: string };

/** Whether `npm run format` formats a file with format-features.ts, not oxfmt. */
function isFeature(file: string) {
  return file.endsWith('.feature');
}

/**
 * The arguments of each Node run that formats `files`, in place: oxfmt on every file but the
 * `.feature` files, skipping those it doesn't format, in batches a command line holds, then
 * format-features.ts on each `.feature` file, so a syntax error in one leaves the others
 * formatted. Each path starts `./`, since oxfmt reads one starting `!` as a pattern to leave out,
 * and one starting `-` as an option. Given no file, oxfmt formats the whole repository, so it runs
 * only on a batch that has one.
 */
export function formatRuns(
  files: readonly string[],
  formatters: Formatters,
): readonly (readonly string[])[] {
  const paths = files.map((file) => `./${file}`);
  const features = paths.filter(isFeature);
  const rest = paths.filter((file) => !isFeature(file));
  return [
    ...chunks(rest).map((batch) => [formatters.oxfmt, '--no-error-on-unmatched-pattern', ...batch]),
    ...features.map((file) => [formatters.features, file]),
  ];
}

/**
 * The formatters the hook runs: the repository's own, found beside the hook when it runs, as
 * changes.ts finds rev-dep, so a session's start, which needs only git, never looks for them.
 */
function formatters(): Formatters {
  const oxfmt = createRequire(import.meta.url).resolve('oxfmt/package.json');
  return {
    oxfmt: join(dirname(oxfmt), 'bin/oxfmt'),
    features: fileURLToPath(new URL('../format-features.ts', import.meta.url)),
  };
}

/** Whether `path` is a file, not a symlink, which oxfmt would follow, nor a folder. */
function isFile(path: string) {
  return lstatSync(path, { throwIfNoEntry: false })?.isFile() === true;
}

/** A file's text, or nothing when it's no longer a file. */
function textOf(path: string) {
  return isFile(path) ? readFileSync(path, 'utf8') : undefined;
}

/**
 * Formats `files`, from `root`, in place, on the Node running the hook: those that are files, not
 * symlinks or deleted. With none, it never calls `find`, which looks for the formatters, so one
 * that isn't installed stops no stop that has nothing to format.
 */
export function format(
  root: string,
  changed: readonly string[],
  find: () => Formatters = formatters,
): Formatted {
  const files = changed.filter((file) => isFile(join(root, file)));
  if (files.length === 0) return { reformatted: [], failures: [] };
  const before = files.map((file) => textOf(join(root, file)));
  const failures = formatRuns(files, find())
    .map((args) => command(process.execPath, args, root))
    .filter((result) => result.status !== 0)
    .map((result) => result.output);
  const reformatted = files.filter((file, at) => textOf(join(root, file)) !== before[at]);
  return { reformatted, failures };
}
