// The way a person came through a room's pages (#404), so Back returns along it. The room's pages
// nest: the room, its People page, then a person's page or the page that adds someone. Back on a
// page goes to the one it's under. When that's the page before it in the browser's history, Back
// goes back there, so the browser's own Back doesn't return to the page just left. When it isn't,
// as when a person's page was opened from a link, it replaces the page with the one it's under.
//
// Each entry the room makes in the browser's history keeps its trail in its state, which the
// browser keeps with the entry through Back, Forward and a reload, and Next keeps beside its own.

import type { WhoIsHere } from '@/domain/receipt/roomSnapshot';
import type { RoomId } from '@/domain/room/roomId';
import { type RoomPage, peoplePath, roomPath } from '@/domain/room/roomPath';

/**
 * The paths of the room's pages in the browser's history, up to and including the entry shown: the
 * last is the page shown, the one before it the page Back in the browser returns to.
 */
export type RoomTrail = readonly string[];

/** The key of the trail in a history entry's state. */
const TRAIL_KEY = 'splitRoomTrail';

/** A history entry's state, holding `trail`. */
export function stateWith(trail: RoomTrail): Readonly<Record<string, RoomTrail>> {
  return { [TRAIL_KEY]: trail };
}

/**
 * The trail a history entry's `state` keeps, or `null` for none, as in an entry the room didn't
 * make, such as the page first opened.
 */
export function trailIn(state: unknown): RoomTrail | null {
  if (typeof state !== 'object' || state === null || !(TRAIL_KEY in state)) return null;
  const trail: unknown = state[TRAIL_KEY];
  return Array.isArray(trail) && trail.every((path) => typeof path === 'string') ? trail : null;
}

/** The path of the page `page` is under: the People page for a person or adding someone. */
export function pageAbove(roomId: RoomId, page: RoomPage): string {
  return page.kind === 'person' || page.kind === 'add' ? peoplePath(roomId) : roomPath(roomId);
}

/**
 * The trail of the entry shown at `path`: the one it keeps, `kept`, when that ends at `path`, or
 * else the entry alone, as when it keeps none, or a trail carried over from another entry.
 */
export function trailShown(kept: RoomTrail | null, path: string): RoomTrail {
  return kept?.at(-1) === path ? kept : [path];
}

/**
 * How to leave the page shown, at the end of `trail`, for `above`, the page it's under: back in the
 * browser's history when that's the page before it, or else replacing it with `above`, under the
 * trail that leads there. Out of touch with the room, as `connection` says, it always replaces:
 * after a reload, the entry before belongs to the page as it was before, which the browser loads in
 * full, and that needs the network.
 */
export function wayOut(
  trail: RoomTrail,
  above: string,
  connection: WhoIsHere['status'],
):
  | { readonly kind: 'back' }
  | { readonly kind: 'replace'; readonly path: string; readonly trail: RoomTrail } {
  const online = connection !== 'offline' && connection !== 'reconnecting';
  return online && trail.at(-2) === above
    ? { kind: 'back' }
    : { kind: 'replace', path: above, trail: [...trail.slice(0, -1), above] };
}
