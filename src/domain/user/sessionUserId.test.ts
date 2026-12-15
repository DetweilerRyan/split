import { describe, expect, it } from 'vitest';

import { createSessionUserId, parseSessionUserId } from './sessionUserId';

const sessionUserId = 'urn:split:user:session:3f2b1c4d-1111-4222-8333-444455556666';

/** A fake UUID source, giving `uuids` one per call, in turn. */
function uuidsInTurn(...uuids: readonly string[]) {
  let next = 0;
  return () => uuids[next++] ?? '';
}

describe('parseSessionUserId', () => {
  it('accepts a session user id', () => {
    expect(parseSessionUserId(sessionUserId)).toBe(sessionUserId);
  });

  it.each([
    ['a room id', 'urn:split:room:3f2b1c4d-1111-4222-8333-444455556666'],
    ['a session user id that is not UUID v4', sessionUserId.replace('-4222-', '-1222-')],
    ['a prefix with nothing after it', 'urn:split:user:session:'],
    ['an arbitrary string', 'anonymous'],
    ['an empty string', ''],
    ['a session user id with more after it', `${sessionUserId}x`],
    ['a session user id with more before it', `x${sessionUserId}`],
  ])('rejects %s', (_label, value) => {
    expect(parseSessionUserId(value)).toBeNull();
  });

  it('rejects values that are not strings', () => {
    expect(parseSessionUserId(null)).toBeNull();
    expect(parseSessionUserId(42)).toBeNull();
  });
});

describe('createSessionUserId', () => {
  it('makes a new session user id from each UUID its source makes, each of which parses', () => {
    const randomUUID = uuidsInTurn(
      '3f2b1c4d-1111-4222-8333-444455556666',
      '9a8b7c6d-5555-4666-9777-888899990000',
    );

    const first = createSessionUserId(randomUUID);
    const second = createSessionUserId(randomUUID);

    expect([first, second]).toStrictEqual([
      'urn:split:user:session:3f2b1c4d-1111-4222-8333-444455556666',
      'urn:split:user:session:9a8b7c6d-5555-4666-9777-888899990000',
    ]);
    expect(parseSessionUserId(first)).toBe(first);
    expect(parseSessionUserId(second)).toBe(second);
  });

  it('refuses what is not a version 4 UUID', () => {
    expect(() => createSessionUserId(() => '3f2b1c4d-1111-1222-8333-444455556666')).toThrow(
      'Session user ids are urn:split:user:session:<uuid>.',
    );
  });
});
