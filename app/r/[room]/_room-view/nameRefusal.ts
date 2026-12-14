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

/**
 * `stored`, as a name someone can join with, or `null` when it's none: nothing stored, or text that
 * `nameRefusal` refuses. A name kept on the device is read through it, where it's read, since
 * another tab or an older version may have stored anything there.
 */
export function joinableName(stored: string | null): string | null {
  return stored === null || nameRefusal(stored) !== null ? null : stored;
}
