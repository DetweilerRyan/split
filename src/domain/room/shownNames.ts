import { type Participant, nameKey, shownName } from '@/domain/receipt/roomSnapshot';

/** What counts as the same shown name: `nameKey`'s words, or the name itself when it has none. */
function sameNameKey(name: string): string {
  return nameKey(name) ?? name;
}

/**
 * The number each person is shown with after their name, given their `names` as typed, in the
 * order they joined, or `null` for none. The first to have a name is shown by it alone; everyone
 * after them with the same name, as `findParticipant` compares names, is shown with the next number
 * no one is shown by, such as "Bob 2" (#401). So no two people are ever shown by the same name,
 * every phone holding the same order shows the same names, and a number goes once the name it told
 * apart is no longer shared.
 */
export function shownNumbers(names: readonly string[]): readonly (number | null)[] {
  const shown = new Set<string>();
  return names.map((name) => {
    let number: number | null = null;
    while (shown.has(sameNameKey(shownName({ name, number })))) number = (number ?? 1) + 1;
    shown.add(sameNameKey(shownName({ name, number })));
    return number;
  });
}

/** The name each person is shown by, as `shownNumbers` numbers them, in plain text. */
export function shownNames(names: readonly string[]): readonly string[] {
  const numbers = shownNumbers(names);
  return names.map((name, index) => shownName({ name, number: numbers[index] ?? null }));
}

/**
 * The number someone joining after `people` with `name` would be shown with, or `null` for none,
 * as `shownNumbers` gives it once they've joined.
 */
export function numberJoining(
  people: readonly Pick<Participant, 'name'>[],
  name: string,
): number | null {
  return shownNumbers([...people.map((person) => person.name), name]).at(-1) ?? null;
}

/**
 * Who someone becomes by joining as another of `person`, whose shown name they typed as `typed`:
 * the name they join with, as typed, and the number they'd be shown with. Typing a name shown with
 * a number, such as "Bob 2", joins with the name alone, "Bob", so they're shown as the next Bob
 * rather than as "Bob 2 2". Pass `person` with the number they were shown with when the name was
 * typed, which decides the name, even if it has changed since.
 */
export function joiningAsAnother(
  people: readonly Pick<Participant, 'name'>[],
  person: Pick<Participant, 'name' | 'number'>,
  typed: string,
): Pick<Participant, 'name' | 'number'> {
  const name = person.number === null ? typed.trim() : person.name;
  return { name, number: numberJoining(people, name) };
}
