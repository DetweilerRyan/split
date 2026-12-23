import { describe, expect, it } from 'vitest';

import { participantIdSchema } from '@/domain/receipt/roomSnapshot';

import { createRoomId } from './roomId';
import {
  addPersonPath,
  decodePersonSegment,
  decodeRoomParam,
  decodeRoomSegment,
  encodePersonId,
  encodeRoomId,
  parseRoomPath,
  peoplePath,
  personPath,
  roomLink,
  roomPageOf,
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

describe('roomLink', () => {
  it.each([
    ['https://split.example', `https://split.example/r/${segment}`],
    ['http://localhost:3000', `http://localhost:3000/r/${segment}`],
    // A preview's own address keeps a shared link on that preview.
    ['https://split-git-branch.vercel.app', `https://split-git-branch.vercel.app/r/${segment}`],
  ])('links to the room on the site at %s', (origin, link) => {
    expect(roomLink(origin, roomId)).toBe(link);
  });

  it.each(['', 'null', 'split.example', '/r'])('throws for %j, which is no site', (origin) => {
    expect(() => roomLink(origin, roomId)).toThrow();
  });
});

const personId = participantIdSchema.parse('urn:split:person:3f2b1c4d-1111-4222-8333-444455556666');
/** The 16 bytes of the person's UUID, base64url-encoded: the room segment's first 22 characters. */
const personSegment = 'PyscTRERQiKDM0REVVVmZg';

describe('person URL segments', () => {
  it("encodes a person id as its UUID's 16 bytes, base64url-encoded, and decodes it back", () => {
    expect(encodePersonId(personId)).toBe(personSegment);
    expect(decodePersonSegment(personSegment)).toBe(personId);
  });

  it('reads an id written in upper case as the app makes it, in lower case', () => {
    const upper = participantIdSchema.parse(
      'urn:split:person:3F2B1C4D-1111-4222-8333-444455556666',
    );

    expect(decodePersonSegment(encodePersonId(upper))).toBe(personId);
  });

  it('uses an id of 12 letters and digits as its own segment, keeping its case', () => {
    const short = participantIdSchema.parse('aB3dE5gH7jK9');

    expect(encodePersonId(short)).toBe('aB3dE5gH7jK9');
    expect(decodePersonSegment('aB3dE5gH7jK9')).toBe(short);
  });

  it.each([
    ['one short of 12 letters', 'aB3dE5gH7jK'],
    ['one past 12 letters', 'aB3dE5gH7jK9x'],
    ['of 12 characters, not all letters and digits', 'aB3dE5gH7jK-'],
    ['cut short', personSegment.slice(0, 21)],
    ['with a character more', `${personSegment}A`],
    ['with bits set past the UUID in its last character', 'PyscTRERQiKDM0REVVVmZh'],
    ['with its version digit changed', 'PyscTRERAiKDM0REVVVmZg'],
    ['the whole person id', personId],
    ['empty', ''],
  ])('reads nobody from a segment %s', (_case, wrong) => {
    expect(decodePersonSegment(wrong)).toBeNull();
  });
});

describe("a room's pages", () => {
  it("builds the paths of its People page, a person's page and the page that adds someone", () => {
    expect(peoplePath(roomId)).toBe(`/r/${segment}/people`);
    expect(personPath(roomId, personId)).toBe(`/r/${segment}/people/${personSegment}`);
    expect(addPersonPath(roomId)).toBe(`/r/${segment}/people/new`);
  });

  it.each([
    ['the room', `/r/${segment}`, { kind: 'room' }],
    ['the room, with a slash after it', `/r/${segment}/`, { kind: 'room' }],
    ['its People page', `/r/${segment}/people`, { kind: 'people' }],
    ['the page that adds someone', `/r/${segment}/people/new`, { kind: 'add' }],
    ["a person's page", `/r/${segment}/people/${personSegment}`, { kind: 'person', id: personId }],
    ["a person's page naming nobody", `/r/${segment}/people/someone`, { kind: 'person', id: null }],
  ])('reads %s from its path', (_case, path, page) => {
    expect(roomPageOf(path)).toStrictEqual(page);
  });

  it.each([
    ['the home page', '/'],
    ['the rooms index', '/r'],
    ['another page under the room', `/r/${segment}/items`],
    ['a page under a person', `/r/${segment}/people/${personSegment}/edit`],
    ['another route', '/ingest'],
  ])('reads no room page from %s', (_case, path) => {
    expect(roomPageOf(path)).toBeNull();
  });
});
