/**
 * A row in a list of the people on a receipt: someone on it, or the gap someone removed left, which
 * keeps their room until it closes, so nothing below moves as they go (#397).
 */
export type PlacedRow<Person> =
  | { readonly kind: 'person'; readonly person: Person }
  | { readonly kind: 'gap'; readonly person: Person };

/**
 * The rows that list `people`, in their order, given the rows listed until now: anyone no longer
 * among them leaves a gap where their row was, unless `leavesGap` says they don't, and each gap
 * already there stays, after the row it followed. A gap goes once its person is back.
 */
export function placeRows<Person extends { readonly id: string }>(
  rows: readonly PlacedRow<Person>[],
  people: readonly Person[],
  leavesGap: (id: string) => boolean,
): readonly PlacedRow<Person>[] {
  const ids = new Set(people.map(({ id }) => id));
  const placed: PlacedRow<Person>[] = people.map((person) => ({ kind: 'person', person }));
  // Where the next gap goes: after the last row listed until now that's still listed.
  let next = 0;
  rows.forEach((row) => {
    const { person } = row;
    if (ids.has(person.id)) {
      next = placed.findIndex((at) => at.kind === 'person' && at.person.id === person.id) + 1;
    } else if (row.kind === 'gap' || leavesGap(person.id)) {
      placed.splice(next, 0, { kind: 'gap', person });
      next += 1;
    }
  });
  return placed;
}

/** `rows` with the gaps of the people `closes` says close, by their ids, closed. */
export function withoutGaps<Person extends { readonly id: string }>(
  rows: readonly PlacedRow<Person>[],
  closes: (id: string) => boolean,
): readonly PlacedRow<Person>[] {
  return rows.filter((row) => row.kind === 'person' || !closes(row.person.id));
}
