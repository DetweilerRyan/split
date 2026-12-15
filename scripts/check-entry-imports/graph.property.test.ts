import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { sourceOf } from './graph.ts';

/** A folder or file name: never `node_modules`, though it may look like it. */
const name = fc.oneof(
  fc.constantFrom('app', 'src', 'dist', 'lib', 'my_node_modules', 'node_modules_old', 'modules'),
  fc.stringMatching(/^[a-z][a-z0-9._-]{0,8}$/),
);

/** A path of one or more names, joined by `/`. */
const path = fc.array(name, { minLength: 1, maxLength: 4 }).map((names) => names.join('/'));

/** A package's name, plain or scoped, as its folder under `node_modules/` spells it. */
const packageName = fc.oneof(
  name,
  fc.tuple(name, name).map(([scope, plain]) => `@${scope}/${plain}`),
);

/** A root other than the app's, as Turbopack names an additional root, such as `@packages`. */
const otherRoot = fc.stringMatching(/^@[a-z][a-z-]{0,8}$/);

describe('sourceOf', () => {
  it('reads the package of the last node_modules/ folder in a path, under any root', () => {
    fc.assert(
      fc.property(
        fc.oneof(fc.constant('project'), otherRoot),
        fc.array(fc.tuple(fc.option(path, { nil: undefined }), packageName), { maxLength: 2 }),
        fc.option(path, { nil: undefined }),
        packageName,
        path,
        (root, outer, before, pkg, rest) => {
          const nested = outer.map(([folder, outerPackage]) =>
            [folder, 'node_modules', outerPackage].filter((part) => part !== undefined).join('/'),
          );
          const prefix = [...nested, before].filter((part) => part !== undefined).join('/');
          const full = `[${root}]/${prefix === '' ? '' : `${prefix}/`}node_modules/${pkg}/${rest}`;

          expect(sourceOf(full, new Set([root]))).toEqual({ kind: 'package', name: pkg });
        },
      ),
    );
  });

  it('reads a path under the app root with no node_modules/ folder as app code', () => {
    fc.assert(
      fc.property(path, (appPath) => {
        expect(sourceOf(`[project]/${appPath}`, new Set())).toEqual({ kind: 'app', path: appPath });
      }),
    );
  });

  it("reads a path under another root with no node_modules/ folder as its first folder's package", () => {
    fc.assert(
      fc.property(otherRoot, packageName, path, (root, pkg, rest) => {
        expect(sourceOf(`[${root}]/${pkg}/${rest}`, new Set([root]))).toEqual({
          kind: 'package',
          name: pkg,
        });
      }),
    );
  });
});
