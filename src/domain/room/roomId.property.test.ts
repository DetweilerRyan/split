import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { parseRoomId } from './roomId';

/** A room id as createRoomId makes it. */
const roomId = fc.uuid({ version: 4 }).map((uuid) => `urn:split:room:${uuid}`);

/** Strings that look like room ids but aren't one the app made. */
const lookAlike = fc.oneof(
  fc.uuid({ version: [1, 3, 5] }).map((uuid) => `urn:split:room:${uuid}`),
  fc.uuid({ version: 4 }).map((uuid) => `urn:split:other:${uuid}`),
  fc
    .string({
      unit: fc.constantFrom(...'0123456789abcdefghijklmnopqrstuvwxyz'),
      minLength: 1,
      maxLength: 4,
    })
    .map((suffix) => `split-${suffix}`),
  fc
    .tuple(roomId, fc.nat({ max: 50 }))
    .map(([id, at]) => `${id.slice(0, at)}${id.slice(at).toUpperCase()}`)
    .map((id) => (/[A-Z]/.test(id) ? id : id.replace('urn', 'URN'))),
  fc.tuple(roomId, fc.constantFrom(' ', '/', '#', '-')).map(([id, extra]) => id + extra),
  fc.tuple(fc.constantFrom(' ', 'x', '#', '/', 'room='), roomId).map(([extra, id]) => extra + id),
  fc
    .tuple(fc.uuid({ version: 4 }), fc.constantFrom(...'01234567cdef'))
    .map(([uuid, variant]) => `urn:split:room:${uuid.slice(0, 19)}${variant}${uuid.slice(20)}`),
);

describe('parseRoomId', () => {
  it('accepts every id in the form the app makes, as it is', () => {
    fc.assert(
      fc.property(roomId, (id) => {
        expect(parseRoomId(id)).toBe(id);
      }),
    );
  });

  it('rejects every string that only looks like a room id', () => {
    fc.assert(
      fc.property(lookAlike, (value) => {
        expect(parseRoomId(value)).toBeNull();
      }),
    );
  });
});
