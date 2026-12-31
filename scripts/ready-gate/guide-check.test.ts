import { describe, expect, it } from 'vitest';

import { GUIDE_CHECK, guideCheckLine } from './guide-check.ts';

describe('guideCheckLine', () => {
  it('is the line a description carries for a diff’s id', () => {
    expect(guideCheckLine('c0ffee')).toBe('Guide check: c0ffee');
  });

  it('starts as every such line does', () => {
    expect(GUIDE_CHECK).toBe('Guide check:');
  });
});
