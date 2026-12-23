import { encoded } from './held';
import type { Recorded, World } from './phones.testing';
import type { PlacedWrite } from './write';

// Which races a run of a merge test reached: two writes about one thing, when neither phone had
// heard the other's.

type WriteOf<K extends PlacedWrite['kind']> = Extract<PlacedWrite, { readonly kind: K }>;

const VALUE_RACE = 'two writes of one value';
function addRace(table: string): string {
  return `two rows added to ${table}`;
}
function setRace(table: string): string {
  return `two writes of one value in ${table}`;
}
function removalRace(table: string): string {
  return `a write to and a removal of one row in ${table}`;
}
function linkRace(link: string): string {
  return `two writes of one ${link} link`;
}
function linkRemovalRace(link: string, table: string): string {
  return `a ${link} link and a removal in ${table}`;
}

function sharesName(a: object, b: object): boolean {
  return Object.keys(a).some((name) => Object.hasOwn(b, name));
}

function sameJson(a: unknown, b: unknown): boolean {
  // As stored: JSON alone would write a date as bare text, the same as that text.
  return JSON.stringify(encoded(a)) === JSON.stringify(encoded(b));
}

function racesOfSetRow(a: WriteOf<'setRow'>, b: PlacedWrite): readonly string[] {
  if (b.kind !== 'setRow' && b.kind !== 'removeRow') return [];
  if (b.table !== a.table || b.id !== a.id) return [];
  if (b.kind === 'removeRow') return [removalRace(a.table)];
  return sharesName(a.values, b.values) ? [setRace(a.table)] : [];
}

function racesOfSetLink(a: WriteOf<'setLink'>, b: PlacedWrite): readonly string[] {
  if (b.kind === 'removeRow') {
    const isEnd = [a.from, a.to].some(({ table, id }) => table === b.table && id === b.id);
    return isEnd ? [linkRemovalRace(a.link, b.table)] : [];
  }
  if (b.kind !== 'setLink' || a.link !== b.link) return [];
  // Two phones that write the same value look the same whichever wins.
  const differ = !sameJson(a.value, b.value);
  return differ && sameJson([a.from, a.to], [b.from, b.to]) ? [linkRace(a.link)] : [];
}

/** The races `a` is in with `b`, named by what they're about. */
function racesOf(a: PlacedWrite, b: PlacedWrite): readonly string[] {
  switch (a.kind) {
    case 'setValues':
      return b.kind === 'setValues' && sharesName(a.values, b.values) ? [VALUE_RACE] : [];
    case 'addRow':
      return b.kind === 'addRow' && a.table === b.table ? [addRace(a.table)] : [];
    case 'setRow':
      return racesOfSetRow(a, b);
    case 'setLink':
      return racesOfSetLink(a, b);
    case 'removeRow':
      return [];
  }
}

type AnyMade = Recorded<unknown, unknown>;

/** Whether the phone that made `b` had heard `a`. */
function heard(b: AnyMade, { change: { at } }: AnyMade): boolean {
  return (b.knew[at.phone] ?? 0) >= at.seq;
}

function racesBetween(a: AnyMade, b: AnyMade): readonly string[] {
  if (heard(a, b) || heard(b, a)) return [];
  return a.change.writes.flatMap((x) =>
    b.change.writes.flatMap((y) => [...racesOf(x, y), ...racesOf(y, x)]),
  );
}

/** The races the edits of one run were in. */
export function racesIn({ made }: World<unknown, unknown>): readonly string[] {
  return made.flatMap((a, index) => made.slice(index + 1).flatMap((b) => racesBetween(a, b)));
}

/** Every race that edits which make `writes` can be in. */
export function racesPossible(writes: readonly PlacedWrite[]): readonly string[] {
  const removed = new Set(
    writes.flatMap((write) => (write.kind === 'removeRow' ? [write.table] : [])),
  );
  return writes.flatMap((write) => {
    switch (write.kind) {
      case 'setValues':
        return [VALUE_RACE];
      case 'addRow':
        return [addRace(write.table)];
      case 'setRow':
        return [
          setRace(write.table),
          ...(removed.has(write.table) ? [removalRace(write.table)] : []),
        ];
      case 'setLink':
        return [
          linkRace(write.link),
          ...[write.from.table, write.to.table]
            .filter((table) => removed.has(table))
            .map((table) => linkRemovalRace(write.link, table)),
        ];
      case 'removeRow':
        return [];
    }
  });
}
