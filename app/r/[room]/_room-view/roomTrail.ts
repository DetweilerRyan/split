// The way a person came through a room's pages (#404), so Back returns along it. The room's pages
// nest: the room, its People page, then a person's page or the page that adds someone. Back on a
// page goes to the one it's under. When that's the page before it in the browser's history, Back
// goes back there, so the browser's own Back doesn't return to the page just left. When it isn't,
// as when a person's page was opened from a link, it replaces the page with the one it's under.

import type { RoomId } from '@/domain/room/roomId';
import { type RoomPage, peoplePath, roomPath } from '@/domain/room/roomPath';

/**
 * The paths of the room's pages this tab has shown, in the browser's history, as far as the room
 * has seen it: the last is the page shown, the one before it the page Back in the browser returns
 * to. It holds one path when the room has seen nothing before the page shown, and none only
 * before it has seen any.
 */
export type RoomTrail = readonly string[];

/** The trail on first showing `path`: the room has seen nothing before it. */
export function trailFrom(path: string): RoomTrail {
  return [path];
}

/**
 * The trail once the page shows `path`. The page before is taken to be the one the browser went
 * back to, and any other a page it went on to, as following a link does. Returns `trail` itself
 * while the page shows its last path, so a render can tell nothing changed.
 */
export function followed(trail: RoomTrail, path: string): RoomTrail {
  if (trail.at(-1) === path) return trail;
  if (trail.at(-2) === path) return trail.slice(0, -1);
  return [...trail, path];
}

/** The trail once the page shown is replaced with `path`, in the history as in the address. */
export function replaced(trail: RoomTrail, path: string): RoomTrail {
  return [...trail.slice(0, -1), path];
}

/** The path of the page `page` is under: the People page for a person or adding someone. */
export function pageAbove(roomId: RoomId, page: RoomPage): string {
  return page.kind === 'person' || page.kind === 'add' ? peoplePath(roomId) : roomPath(roomId);
}

/**
 * How to leave the page shown for `above`, the page it's under: back in the browser's history when
 * that's the page before it, or else replacing it.
 */
export function wayBack(trail: RoomTrail, above: string): 'back' | 'replace' {
  return trail.at(-2) === above ? 'back' : 'replace';
}
