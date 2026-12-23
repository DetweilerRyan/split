import {
  type ParticipantId,
  PARTICIPANT_ID_PREFIX,
  parseParticipantId,
} from '@/domain/receipt/roomSnapshot';
import { type LinkHref, linkHrefSchema } from '@/utils/schemas/linkHref';
import { shortIdPattern } from '@/utils/shortId';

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
  const uuid = uuidSegment(roomUuid(roomId));
  return `${uuid}${checkCharacter(uuid)}`;
}

/** The UUID's 16 bytes, base64url-encoded without padding. */
function uuidSegment(uuid: string): string {
  const hex = uuid.replaceAll('-', '');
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
  return roomIdFromUuid(uuidOf(uuid));
}

/** The UUID, in lower case, whose 16 bytes the 22 base64url characters `encoded` hold. */
function uuidOf(encoded: string): string {
  const bytes = atob(`${encoded.replaceAll('-', '+').replaceAll('_', '/')}==`);
  const hex = Array.from(bytes, (char) => char.charCodeAt(0).toString(16).padStart(2, '0')).join(
    '',
  );
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function roomPath(roomId: RoomId): string {
  return `/r/${encodeRoomId(roomId)}`;
}

/**
 * The room's link on the site at `origin`, such as `https://split.example`: what a person shares
 * to bring someone in. It throws when `origin` isn't a site's, which only a root that passed a
 * wrong one can cause.
 */
export function roomLink(origin: string, roomId: RoomId): LinkHref {
  return linkHrefSchema.parse(new URL(roomPath(roomId), origin).href);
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

// The pages under a room (#404): its People page at `/r/<segment>/people`, a person's page at
// `/r/<segment>/people/<person>`, and adding someone at `/r/<segment>/people/new`. A person's
// segment is their id's UUID's 16 bytes, base64url-encoded without padding: 22 characters, with no
// check character, since a mistyped one names nobody on the bill rather than someone else. The
// owner approved them on #410. A shared room's id, 12 letters and digits, is its own segment.

/** A person's segment's form: 22 base64url characters, the last carrying 2 bits and 4 zero bits. */
const personSegmentPattern = /^[\w-]{21}[AQgw]$/;

/** The person's URL segment: their id's UUID's bytes, base64url-encoded, or a short id itself. */
export function encodePersonId(id: ParticipantId): string {
  return shortIdPattern.test(id) ? id : uuidSegment(id.slice(PARTICIPANT_ID_PREFIX.length));
}

/**
 * The person id a URL segment carries, a UUID in lower case, as the app makes them, or `null` when it
 * carries none: any segment `encodePersonId` doesn't make.
 */
export function decodePersonSegment(segment: string): ParticipantId | null {
  if (shortIdPattern.test(segment)) return parseParticipantId(segment);
  if (!personSegmentPattern.test(segment)) return null;
  return parseParticipantId(`${PARTICIPANT_ID_PREFIX}${uuidOf(segment)}`);
}

/** The room's People page. */
export function peoplePath(roomId: RoomId): string {
  return `${roomPath(roomId)}/people`;
}

/** The page of the person `id`, under the room's People page. */
export function personPath(roomId: RoomId, id: ParticipantId): string {
  return `${peoplePath(roomId)}/${encodePersonId(id)}`;
}

/** The page that adds someone, under the room's People page. */
export function addPersonPath(roomId: RoomId): string {
  return `${peoplePath(roomId)}/new`;
}

/**
 * Which of a room's pages a path shows: the room itself, its People page, a person's page, with
 * the id its segment carries or `null` for none, or the page that adds someone.
 */
export type RoomPage =
  | { readonly kind: 'room' }
  | { readonly kind: 'people' }
  | { readonly kind: 'person'; readonly id: ParticipantId | null }
  | { readonly kind: 'add' };

/**
 * The room's page `pathname` shows, read from what follows the room's segment, or `null` for a path
 * that isn't one of a room's pages. It doesn't check the room's segment: the route has.
 */
export function roomPageOf(pathname: string): RoomPage | null {
  const [r, room, people, person, ...more] = pathname.split('/').filter((part) => part !== '');
  if (r !== 'r' || room === undefined || more.length > 0) return null;
  if (people === undefined) return { kind: 'room' };
  if (people !== 'people') return null;
  if (person === undefined) return { kind: 'people' };
  if (person === 'new') return { kind: 'add' };
  return { kind: 'person', id: decodePersonSegment(person) };
}
