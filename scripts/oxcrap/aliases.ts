// The import aliases a tsconfig.json's `paths` gives, such as `@/*` for `./src/*`, so oxCrap follows
// an import through one as it follows a relative import. It reads `paths` and `baseUrl` as
// TypeScript does, but not `extends`. The rules are in README.md beside this file.
import { resolve } from 'node:path';
import { type ParseError, parse } from 'jsonc-parser';

/**
 * One `paths` entry. A specifier matches it when it starts with `prefix` and ends with `suffix`,
 * or, without a `*` in the key, when it's the key itself. Each target is an absolute path, with a
 * `*` where the specifier's middle goes.
 */
export type Alias = {
  readonly prefix: string;
  readonly suffix: string;
  readonly wildcard: boolean;
  readonly targets: readonly string[];
};

/** A value's property `key`, or nothing when the value isn't an object. */
function field(value: unknown, key: string): unknown {
  if (typeof value !== 'object' || value === null) return undefined;
  return Object.entries(value).find(([name]) => name === key)?.[1];
}

/** One `paths` entry, from its key and its targets, from the folder its targets are read from. */
function aliasOf(key: string, targets: unknown, base: string): Alias {
  const star = key.indexOf('*');
  const strings = Array.isArray(targets)
    ? targets.filter((target) => typeof target === 'string')
    : [];
  return {
    prefix: star === -1 ? key : key.slice(0, star),
    suffix: star === -1 ? '' : key.slice(star + 1),
    wildcard: star !== -1,
    targets: strings.map((target) => resolve(base, target)),
  };
}

/**
 * The aliases in the text of the tsconfig.json in `folder`, or nothing when it isn't JSON with
 * comments. Targets are read from `baseUrl` when it's set, and from `folder` otherwise.
 */
export function parseAliases(text: string, folder: string): readonly Alias[] | undefined {
  const errors: ParseError[] = [];
  const tsconfig: unknown = parse(text, errors, { allowTrailingComma: true });
  if (errors.length > 0) return undefined;
  const options = field(tsconfig, 'compilerOptions');
  const baseUrl = field(options, 'baseUrl');
  const base = typeof baseUrl === 'string' ? resolve(folder, baseUrl) : folder;
  const paths = field(options, 'paths');
  if (typeof paths !== 'object' || paths === null) return [];
  return Object.entries(paths).map(([key, targets]) => aliasOf(key, targets, base));
}

/** Whether `from` matches a wildcard alias: its prefix, then anything, then its suffix. */
function matches(alias: Alias, from: string) {
  return (
    from.length >= alias.prefix.length + alias.suffix.length &&
    from.startsWith(alias.prefix) &&
    from.endsWith(alias.suffix)
  );
}

/**
 * The paths an aliased import names, in the order TypeScript tries them, or none when no alias
 * matches. A key without a `*` that is the specifier wins; otherwise the wildcard with the longest
 * prefix does, as in TypeScript.
 */
export function aliasTargets(aliases: readonly Alias[], from: string): readonly string[] {
  const exact = aliases.find((alias) => !alias.wildcard && alias.prefix === from);
  if (exact !== undefined) return exact.targets;
  const best = aliases
    .filter((alias) => alias.wildcard && matches(alias, from))
    .reduce<Alias | undefined>(
      (longest, alias) =>
        longest === undefined || alias.prefix.length > longest.prefix.length ? alias : longest,
      undefined,
    );
  if (best === undefined) return [];
  const middle = from.slice(best.prefix.length, from.length - best.suffix.length);
  return best.targets.map((target) => target.replace('*', middle));
}
