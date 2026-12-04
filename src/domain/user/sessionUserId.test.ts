import { describe, expect, it } from 'vitest';
import { createSessionUserId, parseSessionUserId } from './sessionUserId';

const sessionUserId = 'urn:split:user:session:3f2b1c4d-1111-4222-8333-444455556666';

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
  ])('rejects %s', (_label, value) => {
    expect(parseSessionUserId(value)).toBeNull();
  });

  it('rejects values that are not strings', () => {
    expect(parseSessionUserId(null)).toBeNull();
    expect(parseSessionUserId(42)).toBeNull();
  });
});

describe('createSessionUserId', () => {
  it('makes a session user id that parses, a new one each time', () => {
    const first = createSessionUserId();

    expect(parseSessionUserId(first)).toBe(first);
    expect(createSessionUserId()).not.toBe(first);
  });
});
