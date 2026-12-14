import { describe, expect, it } from 'vitest';
import { joinableName } from './nameRefusal';

describe('joinableName', () => {
  it('reads a name someone can join with as it is', () => {
    expect(joinableName('Big Mac Mia')).toBe('Big Mac Mia');
  });

  it.each([null, '', '   ', '!!'])('reads %j as no name', (stored) => {
    expect(joinableName(stored)).toBeNull();
  });
});
