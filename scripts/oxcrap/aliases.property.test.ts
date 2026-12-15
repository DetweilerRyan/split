import { posix } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parseAliases } from './aliases.ts';
import { type Host, resolveImport } from './run.ts';

// An import through a tsconfig.json alias must name the file a relative import of the same module
// names: that's what following aliases is for (#138). The answer comes from the relative import,
// which run.ts resolved before aliases, never from aliases.ts. Each run varies:
// - **The alias:** its prefix, such as `@/` or `#app/`, and the folder it maps to, from the
//   tsconfig's folder or from a `baseUrl`.
// - **The module:** how deep it sits, whether it's a file or a folder's index, and how the import
//   writes its ending: left off, as written, or as the `.js` it compiles to.
// - **Decoys:** a shorter alias, such as `@` for `@/`, mapping to a folder holding the same file,
//   and a key without a `*` that's the specifier less its last character, mapping to a file that
//   exists. The longer prefix wins, and a key without a `*` matches only itself, so neither changes
//   the answer.

const FOLDERS = ['src', 'lib/code', 'web'] as const;

type Case = {
  readonly prefix: string;
  readonly folder: (typeof FOLDERS)[number];
  readonly baseUrl: boolean;
  readonly segments: readonly string[];
  readonly extension: '.ts' | '.tsx';
  readonly index: boolean;
  readonly ending: 'none' | 'written' | 'js';
  readonly importer: readonly string[];
  readonly decoys: boolean;
};

const cases: fc.Arbitrary<Case> = fc.record({
  prefix: fc.constantFrom('@/', '~/', '#app/', '$lib/'),
  folder: fc.constantFrom(...FOLDERS),
  baseUrl: fc.boolean(),
  segments: fc.array(fc.constantFrom('a', 'money', 'ui', 'x1'), { minLength: 1, maxLength: 3 }),
  extension: fc.constantFrom('.ts' as const, '.tsx' as const),
  index: fc.boolean(),
  ending: fc.constantFrom('none' as const, 'written' as const, 'js' as const),
  importer: fc.array(fc.constantFrom('app', 'r', 'view'), { maxLength: 3 }),
  decoys: fc.boolean(),
});

/** The module's path from the alias's folder, and how the import writes it. */
function module(test: Case) {
  const stem = test.segments.join('/');
  const file = test.index ? `${stem}/index${test.extension}` : `${stem}${test.extension}`;
  if (test.index && test.ending === 'none') return { file, written: stem };
  const jsEnding = test.extension === '.ts' ? '.js' : '.jsx';
  const ending = { none: '', written: test.extension, js: jsEnding }[test.ending];
  const writtenStem = test.index ? `${stem}/index` : stem;
  return { file, written: `${writtenStem}${ending}` };
}

/** The tsconfig.json's text: the alias, from `baseUrl` or not, and the decoys. */
function tsconfig(test: Case, written: string) {
  const target = test.baseUrl ? `${test.folder}/*` : `./${test.folder}/*`;
  const paths: Record<string, readonly string[]> = { [`${test.prefix}*`]: [target] };
  if (test.decoys) {
    paths[`${test.prefix.slice(0, -1)}*`] = ['./decoy/*'];
    paths[`${test.prefix}${written.slice(0, -1)}`] = ['./decoy/more.ts'];
  }
  const options = test.baseUrl ? { baseUrl: '.', paths } : { paths };
  return JSON.stringify({ compilerOptions: options });
}

/** A host that holds only `files`, and the folders above them. */
function host(files: readonly string[]): Host {
  const folders = new Set<string>();
  for (const path of files) {
    for (let dir = posix.dirname(path); dir !== '/'; dir = posix.dirname(dir)) folders.add(dir);
  }
  return {
    cwd: '/repo',
    caseInsensitive: false,
    exists: (path) => files.includes(path) || folders.has(path),
    isDirectory: (path) => folders.has(path),
    read: () => '',
    modified: () => 1,
    realpath: (path) => path,
    findFiles: () => ({ matched: [], scored: [] }),
  };
}

describe('an aliased import', () => {
  it('names the file the relative import of the same module names', () => {
    fc.assert(
      fc.property(cases, (test) => {
        const { file, written } = module(test);
        const target = `/repo/${test.folder}/${file}`;
        const files = [target, `/repo/decoy/${file}`, '/repo/decoy/more.ts'];
        const importer = posix.join('/repo', ...test.importer, 'importer.ts');
        const fromHere = posix.relative(posix.dirname(importer), `/repo/${test.folder}/${written}`);
        const relative = fromHere.startsWith('.') ? fromHere : `./${fromHere}`;
        const aliases = parseAliases(tsconfig(test, written), '/repo') ?? [];
        const found = host(files);
        expect(resolveImport(found, importer, `${test.prefix}${written}`, aliases)).toBe(
          resolveImport(found, importer, relative, []),
        );
        expect(resolveImport(found, importer, relative, [])).toBe(target);
      }),
    );
  });
});
