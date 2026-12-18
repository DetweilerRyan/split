// Formatting at a stop: `npm run format`'s tools, oxfmt and scripts/format-features.ts, on only the
// files the session changed, in place, and which of them that changed.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.

import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { command } from './command.ts';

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
 * The arguments of each Node run that formats `files`, in place: oxfmt once on every file but the
 * `.feature` files, skipping those it doesn't format, then format-features.ts on each `.feature`
 * file, so a syntax error in one leaves the others formatted. Given no file, oxfmt formats the whole
 * repository, so it runs only when it has one.
 */
export function formatRuns(
  files: readonly string[],
  formatters: Formatters,
): readonly (readonly string[])[] {
  const features = files.filter(isFeature);
  const rest = files.filter((file) => !isFeature(file));
  return [
    ...(rest.length > 0 ? [[formatters.oxfmt, '--no-error-on-unmatched-pattern', ...rest]] : []),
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

/** A file's text, or nothing when there's no such file. */
function textOf(path: string) {
  return existsSync(path) ? readFileSync(path, 'utf8') : undefined;
}

/** Formats `files`, from `root`, in place, on the Node running the hook. */
export function format(root: string, files: readonly string[]): Formatted {
  const before = files.map((file) => textOf(join(root, file)));
  const failures = formatRuns(files, formatters())
    .map((args) => command(process.execPath, args, root))
    .filter((result) => result.status !== 0)
    .map((result) => result.output);
  const reformatted = files.filter((file, at) => textOf(join(root, file)) !== before[at]);
  return { reformatted, failures };
}
