import { nameKey } from '../receipt/roomSnapshot';

/** What counts as the same shown name: `nameKey`'s words, or the name itself when it has none. */
function sameNameKey(name: string): string {
  return nameKey(name) ?? name;
}

/**
 * The name each person is shown by, given their `names` as typed, in the order they joined. The
 * first to have a name is shown by it alone; everyone after them with the same name, as
 * `findParticipant` compares names, is shown with the next number no one is shown by, such as "Bob
 * 2" (#401). So no two people are ever shown by the same name, every phone holding the same order
 * shows the same names, and a number goes once the name it told apart is no longer shared.
 */
export function shownNames(names: readonly string[]): readonly string[] {
  const shown = new Set<string>();
  return names.map((name) => {
    let candidate = name;
    for (let number = 2; shown.has(sameNameKey(candidate)); number += 1) {
      candidate = `${name} ${number}`;
    }
    shown.add(sameNameKey(candidate));
    return candidate;
  });
}
