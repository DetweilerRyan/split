import { describe, expect, it } from 'vitest';

import { requireStarted } from './spawned.ts';

describe('requireStarted', () => {
  it('passes a program that started', () => {
    expect(() => {
      requireStarted('Vitest', undefined);
    }).not.toThrow();
  });

  it("names a program that couldn't start, keeping why as its cause", () => {
    const missing = new Error('spawnSync vitest ENOENT');

    expect(() => {
      requireStarted('Vitest', missing);
    }).toThrow(new Error("Couldn't run Vitest: spawnSync vitest ENOENT", { cause: missing }));
    expect(() => {
      requireStarted('Vitest', missing);
    }).toThrow(expect.objectContaining({ cause: missing }));
  });
});
