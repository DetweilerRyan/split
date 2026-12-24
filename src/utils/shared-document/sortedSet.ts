import { type Collection, type Listed, compareMembers, idIn, isEntryIn } from './entry';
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
import { type Node, entryAt, entryId, entryKey } from './state';
import { string } from './string';
import { type Primitive, type Resolve, removeWins } from './value';

// A sorted set: items each under an id, in an order worked out from what each shows. It stores no
// order, so an item moves when what it's sorted by changes, and no two phones can disagree on it.

type SortedHandle<Id, Handle, Initial> = {
  /** The actions of the item with this id. Each refuses when the item isn't in the set. */
  readonly at: (id: Id) => Handle;
  /** Puts a new item in, filled from `initial`. Refuses an id that's in the set already. */
  readonly add: (id: Id, initial: Initial) => Writes | null;
  /** Takes the item out, with all it holds. Refuses one that isn't in. */
  readonly remove: (id: Id) => Writes | null;
};

type SortedOf<Id extends string, Shown, Handle, Initial> = {
  readonly item: Part<Shown, Handle, Initial>;
  /** What an item is sorted by, from what it shows. */
  readonly by: (shown: Shown) => string | number;
  readonly ids: Primitive<Id, unknown>;
  readonly resolve: Resolve<boolean>;
};

/**
 * Whether what `a` is sorted by comes before what `b` is. Numbers go before text, by size, and one
 * that isn't a number last of them. Text goes by code units, and an item with nothing to sort by
 * after all the rest. So any two compare one way, on every phone, whatever a sort is given.
 */
function compareBy(a: string | number | undefined, b: string | number | undefined): number {
  // One with nothing to sort by goes after all that have.
  if (a === undefined || b === undefined) return Number(a === undefined) - Number(b === undefined);
  if (typeof a === 'number' && typeof b === 'number' && (Number.isNaN(a) || Number.isNaN(b))) {
    return Number(Number.isNaN(a)) - Number(Number.isNaN(b));
  }
  // Not by subtracting: two that are both without end would give no number at all.
  return compareMembers(a, b);
}

/**
 * What `by` gives for `shown`, or undefined when it throws or gives neither a number nor text. Its
 * type refuses those, but a cast lets them by, and so does a value of unknown shape that a phone
 * stored with no description: a read mustn't throw for it, or order it as its engine likes.
 */
function sortedBy<Shown>(
  by: (shown: Shown) => string | number,
  shown: Shown,
): string | number | undefined {
  try {
    const given: unknown = by(shown);
    return typeof given === 'number' || typeof given === 'string' ? given : undefined;
  } catch {
    return undefined;
  }
}

function isSorted<Id extends string>(
  sorted: Pick<SortedOf<Id, unknown, unknown, unknown>, 'ids' | 'resolve'>,
  node: Node | undefined,
  id: string,
): boolean {
  const entry = entryAt(node?.entries, entryKey(id));
  return idIn(sorted.ids, id) !== undefined && isEntryIn(entry, sorted.resolve);
}

/** The writes that put a new item in under `id`, filled from `initial`, or null for an id that isn't one. */
function addedTo<Id extends string, Initial>(
  sorted: Pick<SortedOf<Id, unknown, unknown, Initial>, 'item' | 'ids'>,
  { path, node }: Seat,
  [id, initial]: readonly [Id, Initial],
): Writes | null {
  if (idIn(sorted.ids, id) === undefined) return null;
  const inside: Seat = {
    path: [...path, [id]],
    node: entryAt(node?.entries, entryKey(id))?.node,
  };
  return together([{ kind: 'add', path: inside.path }], sorted.item[core].init(inside, initial));
}

function sortedHandle<Id extends string, Handle, Initial>(
  sorted: Pick<SortedOf<Id, unknown, Handle, Initial>, 'item' | 'ids' | 'resolve'>,
  cursor: Cursor,
): SortedHandle<Id, Handle, Initial> {
  const { path, node, isIn } = cursor;
  return {
    at: (id) =>
      sorted.item[core].handle({
        path: [...path, [id]],
        node: entryAt(node?.entries, entryKey(id))?.node,
        isIn: isIn && isSorted(sorted, node, id),
      }),
    add: (id, initial) =>
      isIn && !isSorted(sorted, node, id) ? addedTo(sorted, cursor, [id, initial]) : null,
    remove: (id) =>
      isIn && isSorted(sorted, node, id) ? [{ kind: 'remove', path: [...path, [id]] }] : null,
  };
}

function sortedOfSpec<Id extends string, Shown, Handle, Initial>(
  sorted: SortedOf<Id, Shown, Handle, Initial>,
): Collection<
  readonly Listed<Id, Shown>[],
  SortedHandle<Id, Handle, Initial>,
  readonly Listed<Id, Initial>[]
> {
  const part = {};
  return {
    ...partOf<
      readonly Listed<Id, Shown>[],
      SortedHandle<Id, Handle, Initial>,
      readonly Listed<Id, Initial>[]
    >({
      read: (node) =>
        remembered(part, node, () =>
          Object.entries(node?.entries ?? {})
            .flatMap(([stored, entry]) => {
              const id = idIn(sorted.ids, entryId(stored));
              if (id === undefined || !isEntryIn(entry, sorted.resolve)) return [];
              const item = remembered(part, entry, () => ({
                id,
                value: sorted.item[core].read(entry.node),
              }));
              return [{ item, by: sortedBy(sorted.by, item.value) }];
            })
            // Two that sort alike go by id, so no two are ever left to the sort to order.
            .toSorted((a, b) => {
              const order = compareBy(a.by, b.by);
              return order === 0 ? compareMembers(a.item.id, b.item.id) : order;
            })
            .map(({ item }) => item),
        ),
      handle: (cursor) => sortedHandle(sorted, cursor),
      init: (seat, initial) =>
        together(...initial.map(({ id, value }) => addedTo(sorted, seat, [id, value]))),
    }),
    resolve: (resolve) => sortedOfSpec({ ...sorted, resolve }),
  };
}

/**
 * Items each under an id of its own, in the order of what `by` gives for each: a number or text,
 * worked out from what the item shows, and from nothing else. Two that sort alike go by id, and
 * one for which `by` throws, or gives anything else, goes last. No
 * order is stored, so an item moves when what it's sorted by changes. An item taken out as another
 * phone writes in it stays out, unless `.resolve(addWins)` says otherwise.
 */
export function sortedSetOf<Shown, Handle, Initial>(
  item: Part<Shown, Handle, Initial>,
  by: (shown: Shown) => string | number,
): Collection<
  readonly Listed<string, Shown>[],
  SortedHandle<string, Handle, Initial>,
  readonly Listed<string, Initial>[]
>;
export function sortedSetOf<Shown, Handle, Initial, Id extends string>(
  item: Part<Shown, Handle, Initial>,
  by: (shown: Shown) => string | number,
  ids: Primitive<Id, unknown>,
): Collection<
  readonly Listed<Id, Shown>[],
  SortedHandle<Id, Handle, Initial>,
  readonly Listed<Id, Initial>[]
>;
export function sortedSetOf<Shown, Handle, Initial>(
  item: Part<Shown, Handle, Initial>,
  by: (shown: Shown) => string | number,
  ids: Primitive<string, unknown> = string(),
): unknown {
  return sortedOfSpec({ item, by, ids, resolve: removeWins });
}
