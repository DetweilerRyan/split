import { describe, expect, it } from 'vitest';

import { KEEP_MS, pathsIn, upstreamOnly } from './changes.ts';

describe('upstreamOnly', () => {
  it('leaves out each file main changed that `checked` had at the older merge base and the working copy has at the newer', () => {
    expect(upstreamOnly(['src/merged.ts', 'src/deleted.ts'], [], [])).toStrictEqual(
      new Set(['src/merged.ts', 'src/deleted.ts']),
    );
  });

  it('keeps a file `checked` had changed from the older merge base, or the working copy has changed from the newer', () => {
    expect(
      upstreamOnly(
        ['src/merged.ts', 'src/checked.ts', 'src/edited.ts', 'src/both.ts'],
        ['src/checked.ts', 'src/both.ts', 'src/other.ts'],
        ['src/edited.ts', 'src/both.ts'],
      ),
    ).toStrictEqual(new Set(['src/merged.ts']));
  });

  it('leaves out nothing when main changed nothing', () => {
    expect(upstreamOnly([], ['src/checked.ts'], ['src/edited.ts'])).toStrictEqual(new Set());
  });
});

describe('pathsIn', () => {
  it('gives each line’s path with `/` separators, without the blanks around it', () => {
    expect(pathsIn('src\\list\\a.ts\r\n  src/b.ts\n\n')).toStrictEqual([
      'src/list/a.ts',
      'src/b.ts',
    ]);
  });
});

describe('KEEP_MS', () => {
  it('is a week', () => {
    expect(KEEP_MS).toBe(604_800_000);
  });
});
