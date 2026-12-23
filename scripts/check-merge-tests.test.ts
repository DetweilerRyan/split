import { describe, expect, it } from 'vitest';

import { type Code, problems } from './check-merge-tests.ts';

const file = 'src/domain/trip/sharedTrip.ts';
const builds: Code = {
  file,
  text: "import {\n  type SharedCopy,\n  type Writes,\n  shared,\n} from '@/utils/sharedDocument';\n",
};
const test: Code = {
  file: 'src/domain/trip/sharedTrip.merge.property.test.ts',
  text: "import { describeMerging } from '@/utils/sharedDocument.testing';\n\ndescribeMerging<TripEdit, Trip>('a trip', {\n",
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
    ['only syncs copies', "import { receive, versionOf } from '@/utils/sharedDocument';"],
    ['imports another `shared`', "import { shared } from './tape';"],
    ['only reads a description’s types', "import type { Infer } from '@/utils/sharedDocument';"],
    [
      'names a type with the word in it',
      "import { type SharedCopy, type shared_ } from '@/utils/sharedDocument';",
    ],
  ])('passes a module that %s', (_what, text) => {
    expect(problems([{ file, text }])).toStrictEqual([]);
  });

  it('names a module that describes a shared document as a namespace, with no merge test', () => {
    const text = "import * as doc from '@/utils/sharedDocument';";

    expect(problems([{ file, text }])).toHaveLength(1);
    expect(problems([{ file, text }, test])).toStrictEqual([]);
  });

  it('passes the shared document’s own module, and no other beside it', () => {
    const text = "import { type SharedCopy, shared } from './sharedDocument';";

    expect(problems([{ file: 'src/utils/sharedDocument.ts', text }])).toStrictEqual([]);
    expect(problems([{ file: 'src/utils/sharedOther.ts', text }])).toHaveLength(1);
  });

  it('passes a test that describes a document of its own', () => {
    expect(problems([{ ...builds, file: 'src/sync/roomCopyStore.test.ts' }])).toStrictEqual([]);
  });

  it('names a module that imports a private part, unless it’s the document’s own', () => {
    const text = "import { later } from '@/utils/_shared-document/stamp';";

    expect(problems([{ file, text }])[0]).toContain('imports a private part');
    expect(problems([{ file: 'src/utils/sharedDocument.ts', text }])).toStrictEqual([]);
  });
});
