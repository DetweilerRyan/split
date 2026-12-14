import { type ParticipantId, type RoomSnapshot, peopleHeldBy } from '@/domain/receipt/roomSnapshot';
import type { JoiningRoom } from './JoiningScreen';

/** The room as the joining screen shows it, from what the room's phone knows: `snapshot`. */
export type JoiningSnapshot = Pick<
  RoomSnapshot,
  'title' | 'mealType' | 'purchasedAt' | 'participants' | 'items'
> & {
  readonly whoIsHere: Exclude<RoomSnapshot['whoIsHere'], { readonly status: 'full' }>;
};

/**
 * What the joining screen shows of the room:
 *
 * - **`opening`** until anything of the receipt is on this phone. A room always holds items or
 *   people once its receipt has arrived, so a room with neither hasn't arrived yet, whatever the
 *   connection says. While the connection is still opening, it can't tell who is here, so it waits.
 * - **`online`** while this phone is in touch, or reconnecting, with the people on the receipt
 *   someone is using on another phone: here now, or a moment ago while reconnecting.
 * - **`offline`** while it's out of touch, from this phone's saved copy.
 */
export function joiningRoom(snapshot: JoiningSnapshot): JoiningRoom {
  const { whoIsHere, participants: people } = snapshot;
  const arrived = snapshot.items.length > 0 || people.length > 0;
  if (!arrived || whoIsHere.status === 'opening') return { status: 'opening' };
  const receipt = {
    title: snapshot.title,
    mealType: snapshot.mealType,
    purchasedAt: snapshot.purchasedAt,
  };
  if (whoIsHere.status === 'offline') return { status: 'offline', receipt, people };
  const hereNow = peopleHeldBy(whoIsHere).flatMap((person): readonly ParticipantId[] =>
    person.participantId === undefined ? [] : [person.participantId],
  );
  return { status: 'online', receipt, people, hereNow };
}
