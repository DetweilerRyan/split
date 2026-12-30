import { type ParticipantId } from '@/domain/receipt/participantId';
import { type Participant, nameKey } from '@/domain/receipt/roomSnapshot';
import { numberJoining, shownNumbers } from '@/domain/room/shownNames';

/**
 * What a name typed on the people pages would do to how people are shown, when it's a name someone
 * else has (#401): the person given it is shown with a number (`numbered`), or, when they were
 * added before the other, keeps the name alone and the other is shown with a number (`another`).
 */
export type SameNameAdvice =
  | { readonly kind: 'numbered'; readonly name: string; readonly number: number }
  | {
      readonly kind: 'another';
      readonly name: string;
      /** The other person's name, and the number they'd be shown with. */
      readonly other: Pick<Participant, 'name'> & { readonly number: number };
    };

/** Whom the advice is about: the person on this phone, or anyone else. */
export type Whom = 'you' | 'them';

/** What saving a name does, as a refusal says it: saving a new name, or adding someone. */
export type NameAction = 'save' | 'add';

/**
 * Why `name` can't be saved or added on the people pages, or `null` when it can: it needs a letter
 * or number, in any script, since a name without one names nobody, as joining asks.
 */
export function peopleNameRefusal(name: string, action: NameAction): string | null {
  const verb = action === 'save' ? 'save it' : 'add them';
  if (name.trim() === '') return `There's no name yet. Type a name to ${verb}.`;
  if (nameKey(name) === null) return `A name needs a letter or a number. Add one to ${verb}.`;
  return null;
}

/**
 * The advice for renaming the person `id` to `typed`, given everyone on the bill in the order they
 * were added, or `null` when the name is no one else's, or names nobody.
 */
export function renameAdvice(
  people: readonly Participant[],
  id: ParticipantId,
  typed: string,
): SameNameAdvice | null {
  const name = typed.trim();
  const index = people.findIndex((person) => person.id === id);
  if (index === -1 || nameKey(name) === null) return null;
  const numbers = shownNumbers(people.map((person, at) => (at === index ? name : person.name)));
  const own = numbers[index] ?? null;
  if (own !== null) return { kind: 'numbered', name, number: own };
  const other = newlyNumbered(people, numbers);
  return other === null ? null : { kind: 'another', name, other };
}

/**
 * The person shown by their name alone now who `numbers`, the numbers after a rename, would show
 * with a number, or `null` for nobody.
 */
function newlyNumbered(
  people: readonly Participant[],
  numbers: readonly (number | null)[],
): (Pick<Participant, 'name'> & { readonly number: number }) | null {
  for (const [at, person] of people.entries()) {
    const number = numbers[at] ?? null;
    if (person.number === null && number !== null) return { name: person.name, number };
  }
  return null;
}

/** The advice for adding someone named `typed` after everyone on the bill, or `null` for none. */
export function addAdvice(people: readonly Participant[], typed: string): SameNameAdvice | null {
  const name = typed.trim();
  if (nameKey(name) === null) return null;
  const number = numberJoining(people, name);
  return number === null ? null : { kind: 'numbered', name, number };
}
