import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { roomIdSchema } from './roomId';
import { decodeRoomSegment, encodeRoomId } from './roomPath';

/** The characters base64url writes, in the order of the values they stand for. */
const base64url = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** A room id as createRoomId makes it. */
const roomId = fc.uuid({ version: 4 }).map((uuid) => roomIdSchema.parse(`urn:split:room:${uuid}`));

/** A room's segment with one character changed to any other a link could hold, as when retyped. */
const oneCharacterChanged = fc
  .tuple(
    roomId,
    fc.nat({ max: 21 }),
    fc.constantFrom(...base64url, '+', '/', '=', '.', '~', '%', ' '),
  )
  .map(([id, at, character]) => {
    const segment = encodeRoomId(id);
    return `${segment.slice(0, at)}${character}${segment.slice(at + 1)}`;
  });

/** `text` base64url-encoded, with or without its padding, as an older link carried a room id. */
function base64urlOf(text: string, padded: boolean) {
  const encoded = btoa(text).replaceAll('+', '-').replaceAll('/', '_');
  return padded ? encoded : encoded.replace(/=+$/, '');
}

/** Segments the app never made: older links' forms, and a segment cut short or added to. */
const notASegment = fc.oneof(
  fc.tuple(roomId, fc.boolean()).map(([id, padded]) => base64urlOf(id, padded)),
  roomId,
  roomId.map((id) => encodeURIComponent(id)),
  fc
    .string({
      unit: fc.constantFrom(...'0123456789abcdefghijklmnopqrstuvwxyz'),
      minLength: 1,
      maxLength: 4,
    })
    .map((suffix) => `split-${suffix}`),
  fc.tuple(roomId, fc.nat({ max: 21 })).map(([id, cut]) => encodeRoomId(id).slice(0, cut)),
  fc
    .tuple(
      roomId,
      fc.string({ unit: fc.constantFrom(...base64url, '='), minLength: 1, maxLength: 3 }),
    )
    .map(([id, more]) => `${encodeRoomId(id)}${more}`),
);

/** 22 characters base64url writes, in any order, of which some name a room by chance. */
const anySegmentShaped = fc.string({
  unit: fc.constantFrom(...base64url),
  minLength: 22,
  maxLength: 22,
});

describe('room URL segments', () => {
  it('decodes every room id from the segment it encodes to, of 22 base64url characters', () => {
    fc.assert(
      fc.property(roomId, (id) => {
        const segment = encodeRoomId(id);
        expect(segment).toMatch(/^[\w-]{22}$/);
        expect(decodeRoomSegment(segment)).toBe(id);
      }),
    );
  });

  it('decodes a room id only from the one segment that id encodes to', () => {
    fc.assert(
      fc.property(fc.oneof(oneCharacterChanged, anySegmentShaped, fc.string()), (segment) => {
        const decoded = decodeRoomSegment(segment);
        expect(decoded === null ? null : encodeRoomId(decoded)).toBeOneOf([null, segment]);
      }),
    );
  });

  it('reads no room from a link in a form the app made before, or a segment cut short or added to', () => {
    fc.assert(
      fc.property(notASegment, (segment) => {
        expect(decodeRoomSegment(segment)).toBeNull();
      }),
    );
  });
});
