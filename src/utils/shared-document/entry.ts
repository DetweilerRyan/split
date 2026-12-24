import { writtenIn } from './copy';
import type { Part } from './part';
import type { Entry, Node } from './state';
import { entryId, entryKey } from './state';
import { type Primitive, type Resolve, checkedBy } from './value';

// What the collections share: parts whose entries come and go. An entry is in or out by its own
// writes of that, which merge as a value's do: one made after hearing another replaces it, and of
// those made without hearing each other, the collection's resolver picks.

/** Whether a node holds anything written to it: a value, or an entry that says it's in. */
function holdsWrites(node: Node | undefined): boolean {
  if (node === undefined) return false;
  return (
    node.cell !== undefined ||
    Object.values(node.parts ?? {}).some(holdsWrites) ||
    Object.values(node.entries ?? {}).some(
      (entry) => (entry.here ?? []).some(({ value }) => value === true) || holdsWrites(entry.node),
    )
  );
}

function isFilled<T>(list: readonly T[]): list is readonly [T, ...(readonly T[])] {
  return list.length > 0;
}

/**
 * Whether `entry` is in, by `resolve`. Its writes of in or out vote. So does what was written
 * inside it without hearing a removal, which the removal left: under `addWins` that keeps the entry.
 *
 * The removal may have been of an entry above this one, which replaced this one's own write of in.
 * What's left inside then votes against that removal, as it would against one of this entry.
 * An entry nothing put in, with nothing written inside, is out.
 */
export function isEntryIn(entry: Entry | undefined, resolve: Resolve<boolean>): boolean {
  const said = writtenIn(entry?.here ?? []).filter((value) => typeof value === 'boolean');
  const isLeft = holdsWrites(entry?.node);
  if (!isFilled(said)) return isLeft && resolve([true, false]);
  return resolve(isLeft && said.includes(false) ? [true, ...said] : said);
}

/** A part whose entries come and go. */
export type Collection<Shown, Handle, Initial> = Part<Shown, Handle, Initial> & {
  /**
   * How to choose when an entry was put in and taken out by phones that hadn't heard each other.
   * `addWins` and `removeWins` are ready-made.
   */
  readonly resolve: (pick: Resolve<boolean>) => Collection<Shown, Handle, Initial>;
};

/** One item of a list as it shows: its id, and what it holds. */
export type Listed<Id, Shown> = { readonly id: Id; readonly value: Shown };

/**
 * `id` as the list's ids read it, or undefined when it isn't one: it fails their checks, or a
 * brand's function reads it as other text, which no item could then be found under.
 */
export function idIn<Id extends string>(ids: Primitive<Id, unknown>, id: string): Id | undefined {
  const checked = checkedBy(ids, id);
  return checked === id ? checked : undefined;
}

/** What a set can hold: values that are the same value wherever they're written. */
export type Member = string | number | boolean;

/**
 * Whether `a` lists before `b`: false before true, then numbers by size, then text by code units.
 * The same on every phone, unlike a locale's order.
 */
export function compareMembers(a: Member, b: Member): number {
  const kinds = ['boolean', 'number', 'string'];
  if (typeof a !== typeof b) return kinds.indexOf(typeof a) - kinds.indexOf(typeof b);
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** The key a member is stored under: the JSON that writes it, so `1` and `'1'` are two members. */
export function memberKey(member: Member): string {
  return JSON.stringify(member);
}

/** The member stored under `key`, or undefined when it isn't one of this set's. */
export function memberAt<Of extends Member>(
  key: string,
  member: Primitive<Of, unknown>,
): Of | undefined {
  try {
    const written: unknown = JSON.parse(entryId(key));
    const checked = checkedBy(member, written);
    return checked !== undefined && memberKey(checked) === entryId(key) ? checked : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The key `member` is stored under, or undefined when it isn't one of `part`'s, or wouldn't read
 * back as itself: an infinity, which JSON writes as null, or a key whose brand gives something new
 * each time it's asked. Stored, such a key would never show.
 */
export function keyFor<Of extends Member>(
  part: Primitive<Of, unknown>,
  member: Of,
): string | undefined {
  const checked = checkedBy(part, member);
  if (checked === undefined) return undefined;
  const key = memberKey(checked);
  return memberAt(entryKey(key), part) === undefined ? undefined : key;
}
