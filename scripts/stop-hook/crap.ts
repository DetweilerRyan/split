// oxCrap at a stop: which changed files each of its two configs scores, read from the configs
// themselves; which of those a test the hook ran loaded; and what oxCrap says of them.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.

import { existsSync, readFileSync } from 'node:fs';
import { join, matchesGlob } from 'node:path';

import ignore from 'ignore';
import { type ParseError, parse } from 'jsonc-parser';

import { crapFindings, notLoaded, unscored as unscoredText } from './advice.ts';
import { command, type Result } from './command.ts';

/** One of oxCrap's configs, as the hook runs it. */
export type Config = {
  /** Its path from the repository's root. */
  readonly path: string;
  /** The folder its paths are from, from the root: '' for the root itself. */
  readonly folder: string;
  /** The arguments that give oxCrap the config. */
  readonly args: readonly string[];
  /** The command that scores the files it scores with every test's coverage. */
  readonly full: string;
};

/** The app's config, and oxCrap's own. */
export const CONFIGS = {
  app: { path: '.oxcraprc.json', folder: '', args: [], full: 'npm test && npm run oxcrap:app' },
  tooling: {
    path: 'scripts/oxcrap/.oxcraprc.json',
    folder: 'scripts/oxcrap',
    args: ['-c', 'scripts/oxcrap/.oxcraprc.json'],
    full: 'npm run test:tooling && npm run oxcrap:tooling',
  },
} as const satisfies Readonly<Record<string, Config>>;

/**
 * oxCrap's defaults for a config that doesn't set `files` or `ignorePatterns`, as oxCrap's README
 * lists them. Both configs set both.
 */
const DEFAULT_FILES = ['**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}'];
const DEFAULT_IGNORE = ['node_modules/', '.*/', '*.test.*', '*.spec.*'];

/** The list of strings `config` holds at `name`, `fallback` when it hasn't one. */
function strings(config: unknown, name: string, fallback: readonly string[], path: string) {
  const value: unknown = Object.getOwnPropertyDescriptor(config ?? {}, name)?.value;
  if (value === undefined) return fallback;
  if (Array.isArray(value) && value.every((item) => typeof item === 'string')) return value;
  throw new Error(`${path}'s "${name}" isn't a list of strings.`);
}

/** `file`, from the root, as a path from `folder`, or nothing when it's outside it. */
function within(folder: string, file: string) {
  if (folder === '') return file;
  return file.startsWith(`${folder}/`) ? file.slice(folder.length + 1) : undefined;
}

/**
 * Whether oxCrap, with `config`, whose text is `text`, scores a file named from the root: its
 * `files` match it and its `ignorePatterns` don't. oxCrap scores every file it's named, whatever
 * its config says, so the hook names only these. Without the config, it scores none.
 */
export function scores(config: Config, text: string | undefined): (file: string) => boolean {
  if (text === undefined) return () => false;
  const errors: ParseError[] = [];
  const parsed: unknown = parse(text, errors, { allowTrailingComma: true });
  if (errors.length > 0) throw new Error(`${config.path} isn't valid JSON.`);
  const files = strings(parsed, 'files', DEFAULT_FILES, config.path);
  const ignored = ignore().add(strings(parsed, 'ignorePatterns', DEFAULT_IGNORE, config.path));
  return (file) => {
    const path = within(config.folder, file);
    return (
      path !== undefined &&
      files.some((pattern) => matchesGlob(path, pattern)) &&
      !ignored.ignores(path)
    );
  };
}

/** Which config scores a file, from each config's text as `read` gives it, or neither. */
export function scoredBy(
  read: (path: string) => string | undefined,
): (file: string) => 'app' | 'tooling' | undefined {
  const app = scores(CONFIGS.app, read(CONFIGS.app.path));
  const tooling = scores(CONFIGS.tooling, read(CONFIGS.tooling.path));
  return (file) => {
    if (app(file)) return 'app';
    return tooling(file) ? 'tooling' : undefined;
  };
}

/** `scoredBy` the configs in the repository at `root`. */
export function scoredIn(root: string): (file: string) => 'app' | 'tooling' | undefined {
  return scoredBy((path) =>
    existsSync(join(root, path)) ? readFileSync(join(root, path), 'utf8') : undefined,
  );
}

/** A path as a coverage report on `platform` keys it, the same however the path was written. */
function reportKey(path: string, platform: string) {
  const key = path.replaceAll('\\', '/');
  return platform === 'win32' ? key.toLowerCase() : key;
}

/**
 * Whether a test of the run that wrote `report`, an istanbul coverage report, ran any line of a
 * file. `keyOf` gives a file's real path, as the report keys it. With no report, none did. Paths
 * that differ only by case are one file on Windows, which `platform` says as `process.platform` does.
 */
export function loadedIn(
  report: unknown,
  keyOf: (file: string) => string,
  platform: string = process.platform,
): (file: string) => boolean {
  const entries: readonly (readonly [string, unknown])[] = Object.entries(report ?? {});
  const ran = new Set(
    entries
      .filter(([, entry]) => {
        const counts: unknown =
          typeof entry === 'object' && entry !== null && 's' in entry ? entry.s : undefined;
        return (
          typeof counts === 'object' &&
          counts !== null &&
          Object.values(counts).some((count) => typeof count === 'number' && count > 0)
        );
      })
      .map(([key]) => reportKey(key, platform)),
  );
  return (file) => ran.has(reportKey(keyOf(file), platform));
}

/** Runs oxCrap, `scripts/oxcrap/oxcrap.ts` in `args`, in `root`. */
export type OxCrap = (root: string, args: readonly string[]) => Result;

/** Runs oxCrap in `root` with `args`, on the Node running the hook. */
export function oxcrap(root: string, args: readonly string[]): Result {
  return command(process.execPath, args, root);
}

/**
 * What oxCrap says of `files`, the changed files `config` scores, with the coverage report at
 * `report`, or nothing when it finds nothing. A file no test of this stop loaded, as `loaded`
 * says, shows 0% coverage, which says nothing of the tests that do run it, such as a browser test
 * elsewhere that renders it: oxCrap doesn't score it, and the advice names it.
 */
export function crap(
  run: (args: readonly string[]) => Result,
  config: Config,
  report: string,
  files: readonly string[],
  loaded: (file: string) => boolean,
): readonly string[] {
  const scored = files.filter(loaded);
  const left = files.filter((file) => !loaded(file));
  const sections = left.length > 0 ? [notLoaded(left, config.full)] : [];
  if (scored.length === 0) return sections;
  const result = run(['scripts/oxcrap/oxcrap.ts', ...config.args, '--coverage', report, ...scored]);
  if (result.status === 0) return sections;
  return [crapFindings(config.full, result.output), ...sections];
}

/** Why oxCrap didn't score the changed files in `files`, or nothing when it did or had none. */
export function unscored(files: readonly string[], passed: boolean): readonly string[] {
  return files.length === 0 || passed ? [] : [unscoredText(files)];
}
