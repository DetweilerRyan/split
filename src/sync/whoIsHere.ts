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
import type { Person, WhoIsHere } from '@/domain/receipt/roomSnapshot';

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
  | { readonly kind: 'awarenessChanged' };

/** The people `whoIsHere` holds: here now, here a moment ago, or here when the room went offline. */
function heldPeople(whoIsHere: WhoIsHere): readonly Person[] {
  switch (whoIsHere.status) {
    case 'opening':
      return [];
    case 'online':
    case 'reconnecting':
      return whoIsHere.here;
    case 'offline':
      return whoIsHere.wereHere;
  }
}

/** Offline, with the people as they stood when the room went offline. */
function goneOffline(whoIsHere: WhoIsHere): WhoIsHere {
  return whoIsHere.status === 'offline'
    ? whoIsHere
    : { status: 'offline', wereHere: heldPeople(whoIsHere) };
}

function afterStatus(
  whoIsHere: WhoIsHere,
  status: LiveblocksStatus,
  others: readonly Person[],
): WhoIsHere {
  switch (status) {
    case 'initial':
    case 'connecting':
      return whoIsHere.status === 'offline' ? whoIsHere : { status: 'opening' };
    case 'connected':
      return { status: 'online', here: others };
    case 'reconnecting':
      return whoIsHere.status === 'offline'
        ? whoIsHere
        : { status: 'reconnecting', here: heldPeople(whoIsHere) };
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
 * until the connection is back.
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
  }
}
