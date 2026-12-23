import { encoded } from './held';
import type { Recorded, World } from './phones.testing';
import type { Path, Write } from './write';

// Which races a run of a merge test reached: two writes about one thing, when neither phone had
// heard the other's. A race is named by where it is, with each entry's key left out, so every item
// of one list counts as one place.

/** `path` with each entry's key left out, such as `items[].claimedBy[]`. */
function shapeOf(path: Path): string {
  const shape = path.map((step) => (typeof step === 'string' ? `.${step}` : '[]')).join('');
  return shape === '' ? 'the document' : shape.replace(/^\./, '');
}

/** The entries `path` passes through or ends at, each as the path that ends at it. */
function entriesOn(path: Path): readonly Path[] {
  return path.flatMap((step, index) =>
    typeof step === 'string' ? [] : [path.slice(0, index + 1)],
  );
}

/** Where a value lives: the entry nearest above it, or the document. */
function homeOf(path: Path): string {
  return shapeOf(entriesOn(path).at(-1) ?? []);
}

function valueRace(path: Path): string {
  return `two writes of one value in ${homeOf(path)}`;
}
function addRace(entry: Path): string {
  return `two entries placed in ${shapeOf(entry.slice(0, -1))}`;
}
function inOutRace(entry: Path): string {
  return `one entry of ${shapeOf(entry.slice(0, -1))} put in and taken out`;
}
function insideRace(entry: Path): string {
  return `a write inside and a removal of one entry of ${shapeOf(entry.slice(0, -1))}`;
}

function same(a: unknown, b: unknown): boolean {
  // As stored: JSON alone would write a date as bare text, the same as that text.
  return JSON.stringify(encoded(a)) === JSON.stringify(encoded(b));
}

/** Whether `write` is inside the entry at `entry`, and isn't that entry's own in or out. */
function isInside(write: Write, entry: Path): boolean {
  const reaches = entriesOn(write.path).some((each) => same(each, entry));
  return reaches && (write.kind === 'set' || !same(write.path, entry));
}

/** The races `a` is in with `b`, named by where they are. */
function racesOf(a: Write, b: Write): readonly string[] {
  if (a.kind === 'set') {
    if (b.kind === 'set') return same(a.path, b.path) ? [valueRace(a.path)] : [];
    return b.kind === 'remove' && isInside(a, b.path) ? [insideRace(b.path)] : [];
  }
  if (a.kind === 'remove') return [];
  if (b.kind === 'remove') {
    if (same(a.path, b.path)) return [inOutRace(a.path)];
    return isInside(a, b.path) ? [insideRace(b.path)] : [];
  }
  const inOneList = same(a.path.slice(0, -1), b.path.slice(0, -1));
  const placed = a.after !== undefined && b.kind === 'add' && b.after !== undefined;
  return placed && inOneList ? [addRace(a.path)] : [];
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

/** Every race that edits which make `changes`, each the writes one edit made together, can be in. */
export function racesPossible(changes: readonly (readonly Write[])[]): readonly string[] {
  // Each place something is taken out of, by its shape.
  const removed = new Set(
    changes.flat().flatMap((write) => (write.kind === 'remove' ? [shapeOf(write.path)] : [])),
  );
  return changes.flatMap((writes) => {
    const placed = writes.flatMap((write) =>
      write.kind === 'add' && write.after !== undefined ? [write.path] : [],
    );
    return writes.flatMap((write) => {
      // What fills a list's new item races nothing: the item has a new id, so no other phone
      // writes in it, or takes it out, before hearing of it.
      if (placed.some((entry) => isInside(write, entry))) return [];
      const inside = entriesOn(write.path)
        .filter((entry) => removed.has(shapeOf(entry)) && isInside(write, entry))
        .map(insideRace);
      if (write.kind === 'set') return [valueRace(write.path), ...inside];
      if (write.kind === 'remove') return [];
      if (write.after !== undefined) return [addRace(write.path), ...inside];
      return [...(removed.has(shapeOf(write.path)) ? [inOutRace(write.path)] : []), ...inside];
    });
  });
}
