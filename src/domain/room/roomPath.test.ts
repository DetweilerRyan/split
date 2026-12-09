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

describe('room URL segments', () => {
  it('encodes a UUID room id as a URL-safe segment, and decodes it back', () => {
    const roomId = createRoomId(() => uuid);
    const encoded = encodeRoomId(roomId);

    expect(roomId).toMatch(/^urn:split:room:[0-9a-f-]{36}$/i);
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(encoded).not.toContain('=');
    expect(decodeRoomSegment(encoded)).toBe(roomId);
  });

  it('continues to accept room IDs from existing links', () => {
    expect(encodeRoomId(decodeRoomSegment('split-k3x9')!)).toBe('split-k3x9');
    expect(decodeRoomSegment('split-k3x9')).toBe('split-k3x9');
    expect(decodeRoomSegment('urn:split:room:3f2b1c4d-1111-4222-8333-444455556666')).toBe(
      'urn:split:room:3f2b1c4d-1111-4222-8333-444455556666',
    );
  });

  it('rejects room IDs that the app never generated, such as one typed into an old link', () => {
    expect(decodeRoomSegment('split-legacy')).toBeNull();
    expect(decodeRoomSegment('not-a-room')).toBeNull();
    expect(decodeRoomSegment('')).toBeNull();
  });

  it('rejects a legacy id hidden in base64, which only UUID ids are encoded as', () => {
    expect(decodeRoomSegment(btoa('split-k3x9'))).toBeNull();
  });

  it('decodes a percent-encoded segment, and reads nothing from a malformed one', () => {
    expect(decodeRoomSegment('urn%3Asplit%3Aroom%3A3f2b1c4d-1111-4222-8333-444455556666')).toBe(
      'urn:split:room:3f2b1c4d-1111-4222-8333-444455556666',
    );
    expect(decodeRoomSegment('%E0%A4%A')).toBeNull();
  });

  it("reads nothing from a segment that isn't a room id and isn't base64", () => {
    expect(decodeRoomSegment('abcde')).toBeNull();
    expect(decodeRoomSegment('not a room')).toBeNull();
  });
});

describe('decodeRoomParam', () => {
  it("decodes the route's room parameter as a segment", () => {
    const roomId = createRoomId(() => uuid);
    expect(decodeRoomParam(encodeRoomId(roomId))).toBe(roomId);
    expect(decodeRoomParam('split-k3x9')).toBe('split-k3x9');
  });

  it.each([
    ['a list, as a catch-all segment gives', ['split-k3x9']],
    ['missing', undefined],
    ['not text', 42],
  ])('names no room when the parameter is %s', (_case, param) => {
    expect(decodeRoomParam(param)).toBeNull();
  });
});

describe('room paths', () => {
  it('parses and builds /r/<room> paths', () => {
    const roomId = createRoomId(() => uuid);
    expect(parseRoomPath(roomPath(roomId))).toBe(roomId);
    expect(parseRoomPath(`${roomPath(roomId)}/`)).toBe(roomId);
    expect(parseRoomPath('/r/split-k3x9')).toBe('split-k3x9');
    expect(parseRoomPath('/r/split-legacy')).toBeNull();
    expect(parseRoomPath('/r')).toBeNull();
    expect(parseRoomPath('/r/a/b')).toBeNull();
    expect(parseRoomPath('/r/%E0%A4%A')).toBeNull();
  });
});
