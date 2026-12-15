import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { parseSessionUserId } from './sessionUserId';

/** A session user id as createSessionUserId makes it. */
const sessionUserId = fc.uuid({ version: 4 }).map((uuid) => `urn:split:user:session:${uuid}`);

/** Strings that look like session user ids but aren't one. */
const lookAlike = fc.oneof(
  fc.uuid({ version: [1, 3, 5] }).map((uuid) => `urn:split:user:session:${uuid}`),
  fc.uuid({ version: 4 }).map((uuid) => `urn:split:room:${uuid}`),
  fc.uuid({ version: 4 }).map((uuid) => `urn:split:user:${uuid}`),
  fc.uuid({ version: 4 }),
  fc
    .tuple(sessionUserId, fc.constantFrom(' ', '/', '#', '-', '\n'))
    .map(([id, extra]) => id + extra),
  fc.tuple(fc.constantFrom(' ', 'x', '#', '/'), sessionUserId).map(([extra, id]) => extra + id),
  fc
    .tuple(fc.uuid({ version: 4 }), fc.constantFrom(...'01234567cdef'))
    .map(
      ([uuid, variant]) => `urn:split:user:session:${uuid.slice(0, 19)}${variant}${uuid.slice(20)}`,
    ),
);

describe('parseSessionUserId', () => {
  it('accepts every id in the form the app makes, as it is', () => {
    fc.assert(
      fc.property(sessionUserId, (id) => {
        expect(parseSessionUserId(id)).toBe(id);
      }),
    );
  });

  it('rejects every string that only looks like a session user id', () => {
    fc.assert(
      fc.property(lookAlike, (value) => {
        expect(parseSessionUserId(value)).toBeNull();
      }),
    );
  });
});
