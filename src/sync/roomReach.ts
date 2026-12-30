import { type ParticipantId } from '@/domain/receipt/participantId';
import {
  type Participant,
  type Person,
  type WhoIsHere,
  peopleHeldBy,
} from '@/domain/receipt/roomSnapshot';

// Turns what a phone knows of its connection, and of who the server lists as online, into the
// domain's `WhoIsHere`, in a person's words.

/** How this phone reaches the room's server. */
export type Reach = {
  /** Whether it reaches the server now, as far as it can tell. */
  readonly connected: boolean;
  /** Whether it has ever reached the server, since the page loaded. */
  readonly everConnected: boolean;
  /** Whether it has been out of reach long enough to count as offline. */
  readonly lost: boolean;
};

/**
 * The other people online: each id in `onlineIds` that is someone on the receipt and isn't `you`,
 * under the name the receipt gives them. An id of anything else, such as a phone that hasn't said
 * who it is, is left out, so a newcomer stays out of presence until they've joined.
 */
export function othersOnline(
  onlineIds: readonly string[],
  participants: readonly Participant[],
  you: ParticipantId | null,
): readonly Person[] {
  return onlineIds.flatMap((id) => {
    const person = participants.find((participant) => participant.id === id);
    if (person === undefined || person.id === you) return [];
    return [{ id: person.id, name: person.name, participantId: person.id }];
  });
}

/** Whether two accounts of who's here would show the same: the same status, people and names. */
export function sameWhoIsHere(a: WhoIsHere, b: WhoIsHere): boolean {
  if (a.status !== b.status) return false;
  const [mine, theirs] = [peopleHeldBy(a), peopleHeldBy(b)];
  return (
    mine.length === theirs.length &&
    mine.every((person, nth) => person.id === theirs[nth]?.id && person.name === theirs[nth].name)
  );
}

/**
 * Who's here, given who was before, how the phone reaches the server now, and the `others` the
 * server lists as online. Only a connected room follows that list: one that has lost touch keeps
 * who was here a moment ago, and an offline one who was here when it went offline. A room that
 * has never reached the server is still opening, however long that takes.
 */
export function whoIsHereWith(
  before: WhoIsHere,
  reach: Reach,
  others: readonly Person[],
): WhoIsHere {
  if (reach.connected) return { status: 'online', here: others };
  if (!reach.everConnected) return { status: 'opening' };
  if (reach.lost) {
    return before.status === 'offline'
      ? before
      : { status: 'offline', wereHere: peopleHeldBy(before) };
  }
  return { status: 'reconnecting', here: peopleHeldBy(before) };
}
