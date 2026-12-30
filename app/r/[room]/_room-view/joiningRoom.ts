import { type ParticipantId } from '@/domain/receipt/participantId';
import { type Person, type RoomSnapshot, type WhoIsHereLetIn } from '@/domain/receipt/roomSnapshot';

import type { JoiningRoom } from './_joining-screen/JoiningScreen';

/** What the room's phone knows that the joining screen shows. */
export type JoiningSnapshot = Pick<
  RoomSnapshot,
  'title' | 'mealType' | 'purchasedAt' | 'participants' | 'copy'
> & {
  readonly whoIsHere: WhoIsHereLetIn;
};

/**
 * What the joining screen shows of the room:
 *
 * - **`opening`** until this phone holds a copy of the receipt: the room's, or one it saved before.
 * - **`connecting`** while it holds a copy but the connection is still opening, so it can't tell
 *   who is here yet.
 * - **`online`** while it's in touch, with the people on the receipt someone is using on another
 *   phone now.
 * - **`reconnecting`** while it has lost touch for a moment, with the people someone was using
 *   then.
 * - **`offline`** while it's out of touch.
 */
export function joiningRoom(snapshot: JoiningSnapshot): JoiningRoom {
  const { copy, whoIsHere, participants: people } = snapshot;
  if (copy === 'none') return { status: 'opening' };
  const receipt = {
    title: snapshot.title,
    mealType: snapshot.mealType,
    purchasedAt: snapshot.purchasedAt,
  };
  switch (whoIsHere.status) {
    case 'opening':
      return { status: 'connecting', receipt, people };
    case 'online':
      return { status: 'online', receipt, people, hereNow: onTheReceipt(whoIsHere.here) };
    case 'reconnecting':
      return {
        status: 'reconnecting',
        receipt,
        people,
        hereAMomentAgo: onTheReceipt(whoIsHere.here),
      };
    case 'offline':
      return { status: 'offline', receipt, people };
  }
}

/** Who `here` are on the receipt, leaving out a phone that doesn't say. */
function onTheReceipt(here: readonly Person[]): readonly ParticipantId[] {
  return here.flatMap((person) =>
    person.participantId === undefined ? [] : [person.participantId],
  );
}
