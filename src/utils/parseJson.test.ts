import { describe, expect, it } from 'vitest';

import { parseJson } from './parseJson';

describe('parseJson', () => {
  it('reads the value JSON text holds', () => {
    expect(parseJson('{"seats":[1,null]}')).toEqual({ seats: [1, null] });
  });

  it.each(['', '{"seats":', 'seats'])('reads %j, which is not JSON, as undefined', (text) => {
    expect(parseJson(text)).toBeUndefined();
  });
});
