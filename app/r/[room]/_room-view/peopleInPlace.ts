/**
 * A row in a list of the people on a receipt: someone on it, or the gap someone removed left, which
 * keeps their room until it closes, so nothing below moves as they go (#397).
 */
export type PlacedRow<Person> =
  | { readonly kind: 'person'; readonly person: Person }
  | { readonly kind: 'gap'; readonly person: Person };

/**
 * The rows that list `people`, in their order, given the rows listed until now: anyone no longer
 * among them leaves a gap where their row was, and each gap already there stays, after the row it
 * followed. A gap goes once its person is back.
 */
export function placeRows<Person extends { readonly id: string }>(
  rows: readonly PlacedRow<Person>[],
  people: readonly Person[],
): readonly PlacedRow<Person>[] {
  const ids = new Set(people.map(({ id }) => id));
  const placed: PlacedRow<Person>[] = people.map((person) => ({ kind: 'person', person }));
  // Where the next gap goes: after the last row listed until now that's still listed.
  let next = 0;
  rows.forEach(({ person }) => {
    if (ids.has(person.id)) {
      next = placed.findIndex((row) => row.kind === 'person' && row.person.id === person.id) + 1;
    } else {
      placed.splice(next, 0, { kind: 'gap', person });
      next += 1;
    }
  });
  return placed;
}

/** `rows` with their gaps closed. */
export function withoutGaps<Person>(
  rows: readonly PlacedRow<Person>[],
): readonly PlacedRow<Person>[] {
  return rows.filter((row) => row.kind === 'person');
}
