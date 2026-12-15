import { type Participant, findParticipant } from '@/domain/receipt/roomSnapshot';

import { nameRefusal } from '../nameRefusal';

/**
 * What tapping Join with a typed name does:
 *
 * - **`refused`:** the name names nobody, so the field says why beside itself.
 * - **`isThatYou`:** someone on the receipt has the same name, so the screen asks whether it's
 *   them before joining. Two people can share a name, so it isn't refused.
 * - **`newName`:** nobody on the receipt has it, so the person joins with it.
 */
export type JoinAnswer =
  | { readonly kind: 'refused'; readonly why: string }
  | { readonly kind: 'isThatYou'; readonly person: Participant }
  | { readonly kind: 'newName'; readonly name: string };

/** What Join does with `name`, typed on the joining screen, given the `people` on the receipt. */
export function joinAnswer(name: string, people: readonly Participant[]): JoinAnswer {
  const why = nameRefusal(name);
  if (why !== null) return { kind: 'refused', why };
  const person = findParticipant(people, name);
  return person === undefined ? { kind: 'newName', name } : { kind: 'isThatYou', person };
}
