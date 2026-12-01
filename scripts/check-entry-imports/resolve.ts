// Finds the file an import names, as the bundler would.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.
import { posix } from 'node:path';

/** The extensions an import without one may resolve to, in the order the bundler tries them. */
const EXTENSIONS: readonly string[] = ['', '.ts', '.tsx', '.js', '.jsx', '/index.ts', '/index.tsx'];

/**
 * The file `specifier`, imported from `from`, resolves to, by path from the root: a relative
 * path, or `@/` for `src/`. `null` for a package, or a path no file in `exists` matches.
 */
export function resolveImport(
  from: string,
  specifier: string,
  exists: (path: string) => boolean,
): string | null {
  let base: string;
  if (specifier.startsWith('@/')) base = posix.join('src', specifier.slice(2));
  else if (specifier.startsWith('.')) base = posix.join(posix.dirname(from), specifier);
  else return null;
  return EXTENSIONS.map((extension) => `${base}${extension}`).find(exists) ?? null;
}
