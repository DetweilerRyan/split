import { participantId } from '@/domain/receipt/roomSnapshot';

/**
 * Why `name` can't join the bill, as the field says it, or `null` when it can: it needs a letter
 * or number, in any script, since a name without one names nobody.
 */
export function nameRefusal(name: string): string | null {
  if (name.trim() === '') return "There's no name yet. Type your name to join.";
  if (participantId(name) === null) {
    return 'A name needs a letter or a number. Add one to join.';
  }
  return null;
}
