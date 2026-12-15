import { describe, expect, it } from 'vitest';
import { aliasTargets, parseAliases } from './aliases.ts';

/** The aliases a tsconfig.json in /repo gives, with `paths` and any other compiler options. */
function aliases(paths: unknown, options: Readonly<Record<string, unknown>> = {}) {
  return parseAliases(JSON.stringify({ compilerOptions: { ...options, paths } }), '/repo') ?? [];
}

describe('parseAliases', () => {
  it('reads each `paths` entry, its targets from the tsconfig’s folder', () => {
    expect(
      parseAliases('{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }', '/repo'),
    ).toEqual([{ prefix: '@/', suffix: '', wildcard: true, targets: ['/repo/src/*'] }]);
  });

  it('reads comments and trailing commas, as TypeScript does', () => {
    const text =
      '{\n  // the alias\n  "compilerOptions": { "paths": { "~": ["lib/index.ts",], }, },\n}';
    expect(parseAliases(text, '/repo')).toEqual([
      { prefix: '~', suffix: '', wildcard: false, targets: ['/repo/lib/index.ts'] },
    ]);
  });

  it('splits a key at its `*` into a prefix and a suffix', () => {
    expect(aliases({ 'lib/*.js': ['./src/*.ts'] })).toEqual([
      { prefix: 'lib/', suffix: '.js', wildcard: true, targets: ['/repo/src/*.ts'] },
    ]);
  });

  it('reads targets from `baseUrl`, from the tsconfig’s folder, when it’s set', () => {
    expect(aliases({ '@/*': ['src/*'] }, { baseUrl: './web' })[0]?.targets).toEqual([
      '/repo/web/src/*',
    ]);
    expect(aliases({ '@/*': ['src/*'] }, { baseUrl: 3 })[0]?.targets).toEqual(['/repo/src/*']);
  });

  it('keeps only the targets that are strings', () => {
    expect(aliases({ '@/*': ['./src/*', 3, null], '#/*': './lib/*' })).toEqual([
      { prefix: '@/', suffix: '', wildcard: true, targets: ['/repo/src/*'] },
      { prefix: '#/', suffix: '', wildcard: true, targets: [] },
    ]);
  });

  it('gives no aliases without `paths` as an object', () => {
    expect(parseAliases('{}', '/repo')).toEqual([]);
    expect(parseAliases('[]', '/repo')).toEqual([]);
    expect(parseAliases('{ "compilerOptions": null }', '/repo')).toEqual([]);
    expect(aliases(null)).toEqual([]);
    expect(aliases('src/*')).toEqual([]);
  });

  it('gives nothing for text that isn’t JSON with comments', () => {
    expect(parseAliases('{ "compilerOptions": ', '/repo')).toBeUndefined();
  });
});

describe('aliasTargets', () => {
  it('puts what the `*` matched into each target, in order', () => {
    const given = aliases({ '@/*': ['./src/*', './generated/*'] });
    expect(aliasTargets(given, '@/domain/money')).toEqual([
      '/repo/src/domain/money',
      '/repo/generated/domain/money',
    ]);
  });

  it('matches the suffix as well as the prefix', () => {
    const given = aliases({ 'lib/*.js': ['./src/*.ts'] });
    expect(aliasTargets(given, 'lib/money.js')).toEqual(['/repo/src/money.ts']);
    expect(aliasTargets(given, 'lib/money.ts')).toEqual([]);
    expect(aliasTargets(given, 'src/lib/money.js')).toEqual([]);
  });

  it('matches a specifier that is the prefix and suffix with nothing between', () => {
    expect(aliasTargets(aliases({ '~*': ['./src/index*'] }), '~')).toEqual(['/repo/src/index']);
  });

  it('doesn’t match where the prefix and the suffix overlap', () => {
    expect(aliasTargets(aliases({ 'ab*bc': ['./x/*'] }), 'abc')).toEqual([]);
  });

  it('prefers the wildcard with the longest prefix, wherever it’s listed', () => {
    const paths = { '@/*': ['./src/*'], '@/ui/*': ['./ui/*'], '@*': ['./all/*'] };
    expect(aliasTargets(aliases(paths), '@/ui/button')).toEqual(['/repo/ui/button']);
    expect(aliasTargets(aliases(paths), '@/domain')).toEqual(['/repo/src/domain']);
  });

  it('prefers the first listed of two wildcards with prefixes as long, as TypeScript does', () => {
    const given = aliases({ '@/*.js': ['./js/*'], '@/*': ['./src/*'] });
    expect(aliasTargets(given, '@/money.js')).toEqual(['/repo/js/money']);
  });

  it('prefers a key that is the specifier over any wildcard', () => {
    const given = aliases({ '@/*': ['./src/*'], '@/config': ['./config.ts'] });
    expect(aliasTargets(given, '@/config')).toEqual(['/repo/config.ts']);
  });

  it('matches a key without a `*` only exactly', () => {
    const given = aliases({ '@/config': ['./config.ts'] });
    expect(aliasTargets(given, '@/config/extra')).toEqual([]);
    expect(aliasTargets(given, '@/conf')).toEqual([]);
  });

  it('names nothing for a specifier no alias matches, such as a package', () => {
    expect(aliasTargets(aliases({ '@/*': ['./src/*'] }), 'zod')).toEqual([]);
    expect(aliasTargets([], '@/domain')).toEqual([]);
  });
});
