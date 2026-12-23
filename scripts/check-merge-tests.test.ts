import { describe, expect, it } from 'vitest';

import { type Code, problems } from './check-merge-tests.ts';

const file = 'src/domain/trip/sharedTrip.ts';
const builds: Code = {
  file,
  text: "import {\n  type SharedCopy,\n  type Writes,\n  shared,\n} from '@/utils/shared-document/sharedDocument';\n",
};
const test: Code = {
  file: 'src/domain/trip/sharedTrip.merge.property.test.ts',
  text: "import { describeMerging } from '@/utils/shared-document/sharedDocument.testing';\n\ndescribeMerging<TripEdit, Trip>('a trip', {\n",
};

describe('problems', () => {
  it('names a module that describes a shared document with no merge test beside it', () => {
    expect(problems([builds])).toStrictEqual([
      `${file} describes a shared document, but src/domain/trip/sharedTrip.merge.property.test.ts doesn't call describeMerging. Add it as docs/engineering/testing/merge-testing.md says.`,
    ]);
  });

  it('names one whose merge test doesn’t run the kit', () => {
    expect(problems([builds, { ...test, text: '// describeMerging, one day\n' }])).toHaveLength(1);
  });

  it('passes one whose merge test runs the kit', () => {
    expect(problems([builds, test])).toStrictEqual([]);
  });

  it.each([
    [
      'only syncs copies',
      "import { receive, versionOf } from '@/utils/shared-document/sharedDocument';",
    ],
    ['imports another `shared`', "import { shared } from './tape';"],
    [
      'only reads a description’s types',
      "import type { Infer } from '@/utils/shared-document/sharedDocument';",
    ],
    [
      'names a type with the word in it',
      "import { type SharedCopy, type shared_ } from '@/utils/shared-document/sharedDocument';",
    ],
  ])('passes a module that %s', (_what, text) => {
    expect(problems([{ file, text }])).toStrictEqual([]);
  });

  it('names a module that describes a shared document as a namespace, with no merge test', () => {
    const text = "import * as doc from '@/utils/shared-document/sharedDocument';";

    expect(problems([{ file, text }])).toHaveLength(1);
    expect(problems([{ file, text }, test])).toStrictEqual([]);
  });

  it('passes the modules in the shared document’s own folder, and none outside it', () => {
    const text = "import { type SharedCopy, shared } from './sharedDocument';";

    expect(problems([{ file: 'src/utils/shared-document/sharedDocument.ts', text }])).toStrictEqual(
      [],
    );
    expect(problems([{ file: 'src/utils/shared-document/list.ts', text }])).toStrictEqual([]);
    expect(problems([{ file: 'src/utils/sharedOther.ts', text }])).toHaveLength(1);
  });

  it('passes a test that describes a document of its own', () => {
    expect(problems([{ ...builds, file: 'src/sync/roomCopyStore.test.ts' }])).toStrictEqual([]);
  });

  it.each([
    ['from another folder', file],
    ['beside the folder, in src/utils', 'src/utils/other.ts'],
    ['in a test', 'src/domain/trip/sharedTrip.test.ts'],
  ])('names a module that imports a private part, %s', (_where, from) => {
    const text = "import { later } from '@/utils/shared-document/stamp';";

    expect(problems([{ file: from, text }])[0]).toContain('imports a private part');
  });

  it('passes a module in the folder that imports another part of it', () => {
    const text =
      "import { later } from './stamp';\nimport { x } from '@/utils/shared-document/cell';";

    expect(problems([{ file: 'src/utils/shared-document/state.ts', text }])).toStrictEqual([]);
  });

  it.each(['sharedDocument', 'sharedDocument.testing'])(
    'passes a module outside the folder that imports %s, which are for it',
    (module) => {
      const text = `import { receive } from '@/utils/shared-document/${module}';`;

      expect(problems([{ file, text }])).toStrictEqual([]);
    },
  );

  it.each([
    ['in double quotes', 'import { later } from "@/utils/shared-document/stamp";'],
    ['with import()', "const stamp = await import('@/utils/shared-document/stamp');"],
    [
      'with import() in double quotes',
      'const stamp = await import("@/utils/shared-document/stamp");',
    ],
    ['with import() in backticks', 'const stamp = await import(`@/utils/shared-document/stamp`);'],
    ['for its effects alone', "import '@/utils/shared-document/stamp';"],
    ['relatively', "import { later } from './shared-document/stamp';"],
  ])('names a module that imports a private part %s', (_how, text) => {
    expect(problems([{ file, text }])[0]).toContain('imports a private part');
  });

  it.each([
    ['in double quotes', 'import { shared } from "@/utils/shared-document/sharedDocument";'],
    ['with import()', "const { shared } = await import('@/utils/shared-document/sharedDocument');"],
    [
      'with import() in double quotes',
      'const { shared } = await import("@/utils/shared-document/sharedDocument");',
    ],
    [
      'with import() in backticks',
      'const { shared } = await import(`@/utils/shared-document/sharedDocument`);',
    ],
  ])('names a module that takes `shared` %s, with no merge test', (_how, text) => {
    expect(problems([{ file, text }])[0]).toContain('describes a shared document');
  });

  it('names one that imports a module whose name only starts as theirs do', () => {
    const text = "import { x } from '@/utils/shared-document/sharedDocumentOther';";

    expect(problems([{ file, text }])[0]).toContain('imports a private part');
  });
});
