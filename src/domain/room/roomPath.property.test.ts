import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { participantIdSchema } from '@/domain/receipt/roomSnapshot';

import { roomIdSchema } from './roomId';
import {
  decodePersonSegment,
  decodeRoomSegment,
  encodePersonId,
  encodeRoomId,
  parseRoomPath,
  roomLink,
} from './roomPath';

/** The characters base64url writes, in the order of the values they stand for. */
const base64url = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** A room id as createRoomId makes it. */
const roomId = fc.uuid({ version: 4 }).map((uuid) => roomIdSchema.parse(`urn:split:room:${uuid}`));

/** A room's segment, and a place in it from its first character to its last. */
const segmentAndPlace = fc.tuple(
  roomId.map((id) => encodeRoomId(id)),
  fc.nat({ max: 22 }),
);

/** A room's segment with one character changed to any other a link could hold, as when retyped. */
const oneCharacterChanged = fc
  .tuple(segmentAndPlace, fc.constantFrom(...base64url, '+', '/', '=', '.', '~', '%', ' '))
  .map(([[segment, at], character]) => ({
    segment,
    changed: `${segment.slice(0, at)}${character}${segment.slice(at + 1)}`,
  }));

/** A room's segment with one letter's case flipped, where it has a letter there. */
const oneCaseFlipped = segmentAndPlace.map(([segment, at]) => {
  const char = segment.charAt(at);
  const flipped = char === char.toUpperCase() ? char.toLowerCase() : char.toUpperCase();
  return { segment, changed: `${segment.slice(0, at)}${flipped}${segment.slice(at + 1)}` };
});

/** A room's segment with two neighbouring characters swapped, and the two characters. */
const twoNeighboursSwapped = fc
  .tuple(
    roomId.map((id) => encodeRoomId(id)),
    fc.nat({ max: 21 }),
  )
  .map(([segment, at]) => ({
    segment,
    pair: segment.slice(at, at + 2),
    changed: `${segment.slice(0, at)}${segment.charAt(at + 1)}${segment.charAt(at)}${segment.slice(at + 2)}`,
  }));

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
  fc.tuple(roomId, fc.nat({ max: 22 })).map(([id, cut]) => encodeRoomId(id).slice(0, cut)),
  fc
    .tuple(
      roomId,
      fc.string({ unit: fc.constantFrom(...base64url, '='), minLength: 1, maxLength: 3 }),
    )
    .map(([id, more]) => `${encodeRoomId(id)}${more}`),
);

/**
 * The Luhn mod 64 check character of `payload`, worked out from the left: a character counts twice
 * when an even number of characters follow it.
 */
function checkCharacterOf(payload: string): string {
  const sum = [...payload]
    .map((char, i) => base64url.indexOf(char) * ((payload.length - 1 - i) % 2 === 0 ? 2 : 1))
    .reduce((total, addend) => total + Math.floor(addend / 64) + (addend % 64), 0);
  return base64url.charAt((64 - (sum % 64)) % 64);
}

/**
 * Segments whose check character matches, so the decoder must judge the UUID itself: a room's
 * segment with its last UUID character changed, setting bits past the UUID, or any 22 characters.
 */
const checked = fc
  .oneof(
    fc
      .tuple(roomId, fc.constantFrom(...base64url))
      .map(([id, last]) => `${encodeRoomId(id).slice(0, 21)}${last}`),
    fc.string({ unit: fc.constantFrom(...base64url), minLength: 22, maxLength: 22 }),
  )
  .map((payload) => `${payload}${checkCharacterOf(payload)}`);

/** 23 characters base64url writes, in any order, of which some name a room by chance. */
const anySegmentShaped = fc.string({
  unit: fc.constantFrom(...base64url),
  minLength: 23,
  maxLength: 23,
});

describe('room URL segments', () => {
  it('decodes every room id from the segment it encodes to, of 23 base64url characters', () => {
    fc.assert(
      fc.property(roomId, (id) => {
        const segment = encodeRoomId(id);
        expect(segment).toMatch(/^[\w-]{23}$/);
        expect(decodeRoomSegment(segment)).toBe(id);
      }),
    );
  });

  it('decodes a room id only from the one segment that id encodes to', () => {
    fc.assert(
      fc.property(fc.oneof(checked, anySegmentShaped, fc.string()), (segment) => {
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

  it("reads no room from a segment with one character changed, or one letter's case flipped", () => {
    fc.assert(
      fc.property(fc.oneof(oneCharacterChanged, oneCaseFlipped), ({ segment, changed }) => {
        expect(decodeRoomSegment(changed)).toBe(
          changed === segment ? decodeRoomSegment(segment) : null,
        );
      }),
    );
  });

  // Luhn mod 64 misses a swap only of the characters worth 0 and 63, which add the same either way.
  it('reads no room from a segment with two neighbours swapped, unless they are A and _', () => {
    fc.assert(
      fc.property(twoNeighboursSwapped, ({ segment, pair, changed }) => {
        const decoded = decodeRoomSegment(changed);
        const missed = changed === segment || pair === 'A_' || pair === '_A';
        expect(decoded).toBe(missed ? decoded : null);
      }),
    );
  });
});

/** A person id as createParticipantId makes it. */
const personId = fc
  .uuid({ version: 4 })
  .map((uuid) => participantIdSchema.parse(`urn:split:person:${uuid}`));

/** A person id as a shared room makes it: 12 letters and digits. */
const shortPersonId = fc
  .string({ unit: fc.constantFrom(...'ABCXYZabcxyz0189'), minLength: 12, maxLength: 12 })
  .map((id) => participantIdSchema.parse(id));

describe('person URL segments', () => {
  it('decodes every short person id back from its segment, which is the id itself', () => {
    fc.assert(
      fc.property(shortPersonId, (id) => {
        expect(encodePersonId(id)).toBe(id);
        expect(decodePersonSegment(id)).toBe(id);
      }),
    );
  });

  it('decodes every person id of a Yjs room back from its segment, in 22 characters', () => {
    fc.assert(
      fc.property(personId, (id) => {
        const segment = encodePersonId(id);

        expect(segment).toMatch(/^[\w-]{22}$/);
        expect(decodePersonSegment(segment)).toBe(id);
      }),
    );
  });
});

describe('roomLink', () => {
  /** A site's origin, as `location.origin` gives it: a scheme, a host, and sometimes a port. */
  const origin = fc
    .webUrl({ validSchemes: ['http', 'https'], authoritySettings: { withPort: true } })
    .map((url) => new URL(url).origin);

  it('links to the room it was given, on the site it was given, and nowhere else', () => {
    fc.assert(
      fc.property(origin, roomId, (site, id) => {
        const link = new URL(roomLink(site, id));
        expect(link.origin).toBe(site);
        expect(parseRoomPath(link.pathname)).toBe(id);
        expect([link.search, link.hash, link.username, link.password]).toStrictEqual([
          '',
          '',
          '',
          '',
        ]);
      }),
    );
  });
});
