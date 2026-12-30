import { describe, expect, it } from 'vitest';

import { MOST_QUOTED, quoted } from './quoted';

describe('a value an error names', () => {
  it('is put in quotes whole, up to the most a message quotes', () => {
    expect(quoted('not a room')).toBe('"not a room"');
    expect(quoted('a'.repeat(MOST_QUOTED))).toBe(`"${'a'.repeat(80)}"`);
    expect(quoted('')).toBe('""');
  });

  it('is cut once it is longer, and says how long it was', () => {
    expect(quoted('a'.repeat(MOST_QUOTED + 1))).toBe(`"${'a'.repeat(80)}…" (81 characters)`);
    expect(quoted('b'.repeat(1_000_000))).toBe(`"${'b'.repeat(80)}…" (1000000 characters)`);
  });
});
