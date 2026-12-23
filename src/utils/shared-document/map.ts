import {
  type Collection,
  type Member,
  compareMembers,
  isEntryIn,
  memberAt,
  memberKey,
} from './entry';
import {
  type Cursor,
  type Part,
  type Seat,
  type Writes,
  core,
  partOf,
  remembered,
  together,
} from './part';
import { type Entry, type Node, entryAt, entryKey } from './state';
import { type Primitive, type Resolve, checkedBy, removeWins } from './value';

// A map: parts under keys, in the order of the keys. It stores no order, so two phones that each
// put an entry in can't disagree on where it goes.

/** One entry of a map as it shows: its key, and what it holds. */
export type Keyed<Key, Shown> = { readonly key: Key; readonly value: Shown };

type MapHandle<Key, Handle, Initial> = {
  /** The actions of the entry under this key. Each refuses when the key isn't in the map. */
  readonly at: (key: Key) => Handle;
  /**
   * Puts an entry under the key, filled from `initial`, in place of any that's there: nothing
   * its phone had heard under the key is left.
   */
  readonly set: (key: Key, initial: Initial) => Writes | null;
  /** Takes the entry out, with all it holds. Refuses a key that isn't in. */
  readonly remove: (key: Key) => Writes | null;
};

type MapOf<Key extends Member, Shown, Handle, Initial> = {
  readonly keys: Primitive<Key, unknown>;
  readonly item: Part<Shown, Handle, Initial>;
  readonly resolve: Resolve<boolean>;
};

/** The entry under `key`: its path, and what's stored there. Null when it isn't one of the map's keys. */
function entryFor<Key extends Member>(
  keys: Primitive<Key, unknown>,
  { path, node }: Seat,
  key: Key,
): (Seat & { readonly entry: Entry | undefined }) | null {
  const checked = checkedBy(keys, key);
  if (checked === undefined) return null;
  const stored = memberKey(checked);
  const entry = entryAt(node?.entries, entryKey(stored));
  return { path: [...path, [stored]], node: entry?.node, entry };
}

/** The entries of the map stored at `node` that are in, each with its key, in the order of their keys. */
function entriesIn<Key extends Member>(
  node: Node | undefined,
  { keys, resolve }: Pick<MapOf<Key, unknown, unknown, unknown>, 'keys' | 'resolve'>,
): readonly { readonly key: Key; readonly entry: Entry }[] {
  return (
    Object.entries(node?.entries ?? {})
      .flatMap(([stored, entry]) => {
        const key = memberAt(stored, keys);
        return key !== undefined && isEntryIn(entry, resolve) ? [{ key, entry }] : [];
      })
      // In the order of the keys themselves, the same on every copy, however each stores them.
      .toSorted((a, b) => compareMembers(a.key, b.key))
  );
}

/** The writes that put an entry under `key`, filled from `initial`, in place of any that's there. */
function setIn<Key extends Member, Initial>(
  map: MapOf<Key, unknown, unknown, Initial>,
  seat: Seat,
  [key, initial]: readonly [Key, Initial],
): Writes | null {
  const at = entryFor(map.keys, seat, key);
  if (at === null) return null;
  return together([{ kind: 'add', path: at.path }], map.item[core].init(at, initial));
}

/** The write that takes the entry under `key` out, or null when it isn't in. */
function removedFrom<Key extends Member>(
  map: MapOf<Key, unknown, unknown, unknown>,
  cursor: Cursor,
  key: Key,
): Writes | null {
  const at = entryFor(map.keys, cursor, key);
  const isHeld = at !== null && isEntryIn(at.entry, map.resolve);
  return cursor.isIn && isHeld ? [{ kind: 'remove', path: at.path }] : null;
}

function mapHandle<Key extends Member, Handle, Initial>(
  map: MapOf<Key, unknown, Handle, Initial>,
  cursor: Cursor,
): MapHandle<Key, Handle, Initial> {
  return {
    at: (key) => {
      const at = entryFor(map.keys, cursor, key);
      return map.item[core].handle({
        // A key that isn't one leads nowhere: every action there refuses.
        path: at?.path ?? cursor.path,
        node: at?.node,
        isIn: cursor.isIn && at !== null && isEntryIn(at.entry, map.resolve),
      });
    },
    set: (key, initial) => (cursor.isIn ? setIn(map, cursor, [key, initial]) : null),
    remove: (key) => removedFrom(map, cursor, key),
  };
}

function mapOfSpec<Key extends Member, Shown, Handle, Initial>(
  map: MapOf<Key, Shown, Handle, Initial>,
): Collection<
  readonly Keyed<Key, Shown>[],
  MapHandle<Key, Handle, Initial>,
  readonly Keyed<Key, Initial>[]
> {
  const part = {};
  return {
    ...partOf<
      readonly Keyed<Key, Shown>[],
      MapHandle<Key, Handle, Initial>,
      readonly Keyed<Key, Initial>[]
    >({
      read: (node) =>
        remembered(part, node, () =>
          entriesIn(node, map).map(({ key, entry }) =>
            remembered(part, entry, () => ({ key, value: map.item[core].read(entry.node) })),
          ),
        ),
      handle: (cursor) => mapHandle(map, cursor),
      init: (seat, initial) =>
        together(...initial.map(({ key, value }) => setIn(map, seat, [key, value]))),
    }),
    resolve: (resolve) => mapOfSpec({ ...map, resolve }),
  };
}

/**
 * Parts under keys, each key text, a number, true or false. It shows `{ key, value }` for each
 * entry, in the order of the keys: false before true, then numbers by size, then text by code
 * units. An entry taken out as
 * another phone writes in it stays out, unless `.resolve(addWins)` says otherwise.
 */
export function mapOf<Key extends Member, Shown, Handle, Initial>(
  keys: Primitive<Key, unknown>,
  item: Part<Shown, Handle, Initial>,
): Collection<
  readonly Keyed<Key, Shown>[],
  MapHandle<Key, Handle, Initial>,
  readonly Keyed<Key, Initial>[]
> {
  return mapOfSpec({ keys, item, resolve: removeWins });
}
