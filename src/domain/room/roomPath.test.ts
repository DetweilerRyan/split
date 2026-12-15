import { describe, expect, it } from 'vitest';

import { createRoomId } from './roomId';
import {
  decodeRoomParam,
  decodeRoomSegment,
  encodeRoomId,
  parseRoomPath,
  roomPath,
} from './roomPath';

const uuid = '3f2b1c4d-1111-4222-8333-444455556666';
const roomId = createRoomId(() => uuid);
/** The 16 bytes of `uuid`, base64url-encoded, then their check character, `f`. */
const segment = 'PyscTRERQiKDM0REVVVmZgf';

describe('room URL segments', () => {
  it("encodes a room id as its UUID's 16 bytes, base64url-encoded, then a check character, and decodes it back", () => {
    expect(encodeRoomId(roomId)).toBe(segment);
    expect(decodeRoomSegment(segment)).toBe(roomId);
  });

  it.each([
    ['a character changed', 'QyscTRERQiKDM0REVVVmZgf'],
    ['two neighbours swapped', 'yPscTRERQiKDM0REVVVmZgf'],
    ['its check character changed', 'PyscTRERQiKDM0REVVVmZga'],
  ])(
    'reads no room from a segment with %s, whose check character no longer matches',
    (_case, mistyped) => {
      expect(decodeRoomSegment(mistyped)).toBeNull();
    },
  );

  // Each segment's check character matches its first 22 characters, so only the UUID's rules refuse it.
  it.each([
    ['its version digit changed', 'PyscTRERAiKDM0REVVVmZgv'],
    ['its variant changed', 'PyscTRERQiLDM0REVVVmZge'],
    ['bits set past the UUID in its last character', 'PyscTRERQiKDM0REVVVmZhd'],
    ['a character that base64url never uses', 'PyscTRERQiKDM0REVVV+Zgf'],
  ])('reads no room from a segment with %s', (_case, mistyped) => {
    expect(decodeRoomSegment(mistyped)).toBeNull();
  });

  it('reads another room from a segment with a character changed and its check character made again', () => {
    expect(decodeRoomSegment('QyscTRERQiKDM0REVVVmZge')).toBe(
      'urn:split:room:432b1c4d-1111-4222-8333-444455556666',
    );
  });

  it.each([
    ['cut short', segment.slice(0, 22)],
    ['with a character more', `${segment}A`],
    ['padded', `${segment}==`],
    ['empty', ''],
  ])('reads no room from a segment %s', (_case, wrongLength) => {
    expect(decodeRoomSegment(wrongLength)).toBeNull();
  });

  it.each([
    [
      'the whole room id, base64url-encoded',
      'dXJuOnNwbGl0OnJvb206M2YyYjFjNGQtMTExMS00MjIyLTgzMzMtNDQ0NDU1NTU2NjY2',
    ],
    ['the room id as it is', 'urn:split:room:3f2b1c4d-1111-4222-8333-444455556666'],
    ['the room id percent-encoded', 'urn%3Asplit%3Aroom%3A3f2b1c4d-1111-4222-8333-444455556666'],
    ['a room id made before UUIDs', 'split-k3x9'],
  ])('reads no room from a link the app made before, holding %s', (_case, old) => {
    expect(decodeRoomSegment(old)).toBeNull();
  });
});

describe('decodeRoomParam', () => {
  it("decodes the route's room parameter as a segment", () => {
    expect(decodeRoomParam(segment)).toBe(roomId);
  });

  it.each([
    ['a list, as a catch-all segment gives', [segment]],
    ['missing', undefined],
    ['not text', 42],
  ])('names no room when the parameter is %s', (_case, param) => {
    expect(decodeRoomParam(param)).toBeNull();
  });
});

describe('room paths', () => {
  it('parses and builds /r/<room> paths', () => {
    expect(roomPath(roomId)).toBe(`/r/${segment}`);
    expect(parseRoomPath(roomPath(roomId))).toBe(roomId);
    expect(parseRoomPath(`${roomPath(roomId)}/`)).toBe(roomId);
    expect(parseRoomPath('/r')).toBeNull();
    expect(parseRoomPath(`/r/${segment}/b`)).toBeNull();
    expect(parseRoomPath('/r/%E0%A4%A')).toBeNull();
  });
});
