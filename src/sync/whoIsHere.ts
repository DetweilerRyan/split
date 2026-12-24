// Translates what the room's connection and the server's list of phones say into the domain's
// `WhoIsHere`, in a person's words. The server's words stay in this module and the provider that
// feeds it (docs/engineering/naming.md).

import { type Person, type WhoIsHere, peopleHeldBy } from '@/domain/receipt/roomSnapshot';

/** Something the room's connection or its list said that can change who's here. */
export type RoomSignal =
  /** The connection is up and the list has held this phone, or the list changed while that's so. */
  | { readonly kind: 'inRoom' }
  /** The connection dropped. */
  | { readonly kind: 'disconnected' }
  /** The connection has been down for `LOST_AFTER_MS`. */
  | { readonly kind: 'lost' }
  /** The server put this phone on no list, since the room's is full. */
  | { readonly kind: 'refused' };

/**
 * How long a connection may be down before the room counts as offline, in milliseconds. Until
 * then it's reconnecting, and shows who was here a moment ago.
 */
export const LOST_AFTER_MS = 5_000;

/**
 * Whether your phone is out of the room until it's let back in: offline, or turned away from a
 * full room. A dropped connection changes nothing more for it.
 */
function outOfTheRoom(whoIsHere: WhoIsHere): boolean {
  return whoIsHere.status === 'offline' || whoIsHere.status === 'full';
}

/**
 * Who's here once the room has sent `signal`, given who was here before, and `others`, the other
 * people on the server's list as it reads now. Only an online room follows the list: a
 * reconnecting one keeps who was here a moment ago, and an offline one keeps who was here when it
 * went offline, until the phone is back in the room. A room that turns your phone away as full
 * stays full until the server lists the phone, which it asks again by itself.
 */
export function nextWhoIsHere(
  whoIsHere: WhoIsHere,
  signal: RoomSignal,
  others: readonly Person[],
): WhoIsHere {
  switch (signal.kind) {
    case 'inRoom':
      return { status: 'online', here: others };
    case 'disconnected':
      // A room still opening has nobody to keep, and stays opening until it's lost.
      return outOfTheRoom(whoIsHere) || whoIsHere.status === 'opening'
        ? whoIsHere
        : { status: 'reconnecting', here: peopleHeldBy(whoIsHere) };
    case 'lost':
      return outOfTheRoom(whoIsHere)
        ? whoIsHere
        : { status: 'offline', wereHere: peopleHeldBy(whoIsHere) };
    case 'refused':
      return { status: 'full' };
  }
}
