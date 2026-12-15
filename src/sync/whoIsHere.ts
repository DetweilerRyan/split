// Translates what Liveblocks and its Yjs awareness say about the connection and the room's other
// clients into the domain's `WhoIsHere`, in a person's words. Liveblocks' words stay in this module
// and the provider that feeds it (docs/engineering/naming.md).
//
// Liveblocks 3.25.1 behaves as #316 found:
// - a dropped connection shows as `reconnecting`, for as long as it retries; `disconnected` only
//   follows when it gives up for good;
// - after `lostConnectionTimeout`, 5 s by default, it sends `lost-connection` with `lost`, forgets
//   the room's other clients, and later sends `restored`, or `failed` when it gives up;
// - the Yjs awareness doesn't say it has changed when Liveblocks forgets them, so this freezes the
//   list as it stood, rather than trusting the awareness while the connection is lost.
//
// And as #338 found, when a room already holds as many connections as it can, Liveblocks closes the
// next one with code 4005 (`MAX_NUMBER_OF_CONCURRENT_CONNECTIONS_PER_ROOM`, "Room is already
// full"), in `@liveblocks/core` 3.25.1's dist/index.js:
// - 4005 is one of the codes `shouldDisconnect` gives up on (line 1462), whether the socket closes
//   while connecting (line 1850) or once connected (line 1929). Either way it moves to
//   `@idle.failed`, the status `disconnected` (line 1490), and never retries by itself: only an
//   explicit `connect` or `reconnect` leaves it (lines 1628 to 1640);
// - on the way, it sends the room's `error` event, a `ROOM_CONNECTION_ERROR` with code 4005
//   (lines 12138 to 12140), before its `status` event, since a transition's effects run before
//   its new state is entered and announced (line 1376);
// - `lost-connection` follows only if the connection had already been lost for
//   `lostConnectionTimeout`, as `failed` (line 12106); a first connection refused sends none.

import { type Person, type WhoIsHere, peopleHeldBy } from '@/domain/receipt/roomSnapshot';

/** Liveblocks' connection status, as its room reports it. */
export type LiveblocksStatus =
  | 'initial'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected';

/** What Liveblocks says that `lost-connection` reports. */
export type LostConnectionEvent = 'lost' | 'restored' | 'failed';

/** Something Liveblocks told the room that can change who's here. */
export type RoomSignal =
  | { readonly kind: 'status'; readonly status: LiveblocksStatus }
  | { readonly kind: 'lostConnection'; readonly event: LostConnectionEvent }
  | { readonly kind: 'awarenessChanged' }
  /** The room's `error` event for its connection, with the code Liveblocks closed it with. */
  | { readonly kind: 'connectionError'; readonly code: number };

/**
 * The code Liveblocks closes a connection with when the room already holds as many as it can:
 * `MAX_NUMBER_OF_CONCURRENT_CONNECTIONS_PER_ROOM` in `@liveblocks/core` 3.25.1 (dist/index.js,
 * line 1455).
 */
export const ROOM_IS_FULL = 4005;

/**
 * How many phones Liveblocks lets into one room at once on the app's plan: 10 on the Free and Pro
 * plans, 50 on Team and 100 on Enterprise, as Liveblocks' pricing page
 * (https://liveblocks.io/pricing) said when #338 was written. Change it with the plan.
 */
export const MOST_PHONES_IN_A_ROOM = 10;

/**
 * Whether your phone is out of the room until the connection is back: offline, or turned away
 * from a full room. Nothing else Liveblocks says changes who it shows meanwhile.
 */
function outOfTheRoom(whoIsHere: WhoIsHere): boolean {
  return whoIsHere.status === 'offline' || whoIsHere.status === 'full';
}

/**
 * Offline, with the people as they stood when the room went offline; or still full, since a full
 * room's phone was never in it.
 */
function goneOffline(whoIsHere: WhoIsHere): WhoIsHere {
  return outOfTheRoom(whoIsHere)
    ? whoIsHere
    : { status: 'offline', wereHere: peopleHeldBy(whoIsHere) };
}

function afterStatus(
  whoIsHere: WhoIsHere,
  status: LiveblocksStatus,
  others: readonly Person[],
): WhoIsHere {
  switch (status) {
    case 'initial':
    case 'connecting':
      return outOfTheRoom(whoIsHere) ? whoIsHere : { status: 'opening' };
    case 'connected':
      return { status: 'online', here: others };
    case 'reconnecting':
      return outOfTheRoom(whoIsHere)
        ? whoIsHere
        : { status: 'reconnecting', here: peopleHeldBy(whoIsHere) };
    case 'disconnected':
      return goneOffline(whoIsHere);
  }
}

function afterLostConnection(
  whoIsHere: WhoIsHere,
  event: LostConnectionEvent,
  others: readonly Person[],
): WhoIsHere {
  switch (event) {
    case 'lost':
    case 'failed':
      return goneOffline(whoIsHere);
    case 'restored':
      return { status: 'online', here: others };
  }
}

/**
 * Who's here once Liveblocks has sent `signal`, given who was here before, and `others`, the other
 * people as the awareness reads them now. Only an online room follows the awareness: a reconnecting
 * one keeps who was here a moment ago, and an offline one keeps who was here when it went offline,
 * until the connection is back. A room that turns your phone away as full stays full until the
 * connection is back, which Liveblocks doesn't try by itself; any other connection error changes
 * nothing, and the status that follows it says what happened.
 */
export function nextWhoIsHere(
  whoIsHere: WhoIsHere,
  signal: RoomSignal,
  others: readonly Person[],
): WhoIsHere {
  switch (signal.kind) {
    case 'status':
      return afterStatus(whoIsHere, signal.status, others);
    case 'lostConnection':
      return afterLostConnection(whoIsHere, signal.event, others);
    case 'awarenessChanged':
      return whoIsHere.status === 'online' ? { status: 'online', here: others } : whoIsHere;
    case 'connectionError':
      return signal.code === ROOM_IS_FULL ? { status: 'full' } : whoIsHere;
  }
}
