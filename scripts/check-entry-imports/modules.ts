// Gathers the modules the check covers in a project, with what the check reads from each.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.
import {
  lazyImports,
  lazyImportsOutsideLoaders,
  staticImports,
  unguardedLoaders,
} from './parse.ts';
import { resolveImport } from './resolve.ts';
import { ALLOWED, type Checked, type Import, LOADERS, ROOT_FILES, isChecked } from './rules.ts';

/** The project the check reads, by paths from its root with `/` separators. */
export type Project = {
  /** Every file under `folder`, or none when the folder is missing. */
  readonly filesUnder: (folder: string) => readonly string[];
  /** Whether `path` is a file. */
  readonly isFile: (path: string) => boolean;
  /** The text of the file at `path`. */
  readonly read: (path: string) => string;
};

/**
 * The modules the check covers in `project`, sorted by path, with what the check reads from each.
 * Throws when one doesn't parse, naming it.
 */
export function checkedModules(project: Project): readonly Checked[] {
  const files = [...project.filesUnder('app'), ...ROOT_FILES, ...ALLOWED]
    .filter((path) => isChecked(path) && project.isFile(path))
    .toSorted();
  return [...new Set(files)].map((file) => {
    const source = project.read(file);
    function resolve(specifier: string): Import {
      return { specifier, resolved: resolveImport(file, specifier, project.isFile) };
    }
    return {
      file,
      imports: staticImports(file, source).map(resolve),
      lazyImports: (file === LOADERS ? lazyImportsOutsideLoaders : lazyImports)(file, source).map(
        resolve,
      ),
      unguardedLoaders: file === LOADERS ? unguardedLoaders(file, source) : [],
    };
  });
}
