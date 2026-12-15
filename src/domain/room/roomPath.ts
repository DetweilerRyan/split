import { type RoomId, roomIdFromUuid, roomUuid } from './roomId';

// A room's URL is `/r/<segment>`, where the segment is the 16 bytes of the room id's UUID,
// base64url-encoded without padding, then a Luhn mod 64 check character: 23 characters. The owner
// chose it on #407 and #408, for a link short enough to copy whole, where any one character
// changed carries no room. btoa and atob are the language's own encoding functions, in browsers
// and Node alike: they have no effect and no hidden input, so the domain may call them.

/** The characters base64url writes, in the order of the values they stand for. */
const BASE64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/**
 * A segment's form: 22 base64url characters for the UUID, the last carrying its final 2 bits and 4
 * zero bits, then the check character.
 */
const segmentPattern = /^([\w-]{21}[AQgw])([\w-])$/;

/**
 * The Luhn mod 64 check character of `text`, a string of base64url characters. It differs for any
 * one character changed, and for any two neighbours swapped but `A` and `_`.
 */
function checkCharacter(text: string): string {
  let sum = 0;
  for (let i = 0; i < text.length; i++) {
    // From the right, every other character counts twice, starting with the last.
    const addend = (i % 2 === 0 ? 2 : 1) * BASE64URL.indexOf(text.charAt(text.length - 1 - i));
    sum += Math.floor(addend / 64) + (addend % 64);
  }
  return BASE64URL.charAt((64 - (sum % 64)) % 64);
}

/** The room's URL segment: its UUID's bytes, base64url-encoded, then their check character. */
export function encodeRoomId(roomId: RoomId): string {
  const uuid = uuidSegment(roomId);
  return `${uuid}${checkCharacter(uuid)}`;
}

/** The UUID's 16 bytes, base64url-encoded without padding. */
function uuidSegment(roomId: RoomId): string {
  const hex = roomUuid(roomId).replaceAll('-', '');
  const bytes = String.fromCharCode(
    ...Array.from({ length: 16 }, (_, i) => Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16)),
  );
  return btoa(bytes).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

/**
 * The room id a URL segment carries, or `null` when it carries none: any segment `encodeRoomId`
 * doesn't make, such as one with a character changed, one cut short, or a link in a form the app
 * made before.
 */
export function decodeRoomSegment(segment: string): RoomId | null {
  const [, uuid, check] = segmentPattern.exec(segment) ?? [];
  if (uuid === undefined || check !== checkCharacter(uuid)) return null;
  const bytes = atob(`${uuid.replaceAll('-', '+').replaceAll('_', '/')}==`);
  const hex = Array.from(bytes, (char) => char.charCodeAt(0).toString(16).padStart(2, '0')).join(
    '',
  );
  return roomIdFromUuid(
    `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`,
  );
}

export function roomPath(roomId: RoomId): string {
  return `/r/${encodeRoomId(roomId)}`;
}

/**
 * The room id a route's `room` parameter names, as `decodeRoomSegment` reads it; `null` for none.
 * Next gives a parameter as a list for a catch-all segment, and leaves it out on a route without
 * one, so anything but one string names no room.
 */
export function decodeRoomParam(param: unknown): RoomId | null {
  return typeof param === 'string' ? decodeRoomSegment(param) : null;
}

export function parseRoomPath(pathname: string): RoomId | null {
  const segment = /^\/r\/([^/]+)\/?$/.exec(pathname)?.[1];
  return segment === undefined ? null : decodeRoomSegment(segment);
}
