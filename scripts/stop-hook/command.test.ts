import { describe, expect, it } from 'vitest';

import { chunks, OWN_FOLDER_MS, spawned } from './command.ts';

describe('chunks', () => {
  it('keeps paths in order, in batches whose paths and a space each fit the length', () => {
    expect(chunks(['aaa', 'bb', 'c', 'dddd'], 7)).toStrictEqual([
      ['aaa', 'bb'],
      ['c', 'dddd'],
    ]);
    expect(chunks(['aaa', 'bbb'], 8)).toStrictEqual([['aaa', 'bbb']]);
  });

  it('gives a path longer than the length a batch of its own, and none for no path', () => {
    expect(chunks(['a', 'longer', 'b'], 4)).toStrictEqual([['a'], ['longer'], ['b']]);
    expect(chunks([], 4)).toStrictEqual([]);
  });
});

describe('spawned', () => {
  const args = ['run', 'lint', 'a b'];

  it('starts npm through a shell on Windows, quoting each argument that needs it', () => {
    expect(spawned('npm', args, 'win32')).toStrictEqual({
      file: 'npm run lint "a b"',
      args: [],
      shell: true,
    });
  });

  it.each([
    ['npm', 'linux'],
    ['git', 'win32'],
  ])('starts %s without a shell on %s', (program, platform) => {
    expect(spawned(program, args, platform)).toStrictEqual({ file: program, args, shell: false });
  });
});

describe('OWN_FOLDER_MS', () => {
  it('is a day', () => {
    expect(OWN_FOLDER_MS).toBe(86_400_000);
  });
});
