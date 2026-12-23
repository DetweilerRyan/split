import { type Collection, type Listed, idIn, isEntryIn } from './entry';
import { inListOrder } from './listOrder';
import {
  type AnyPart,
  type Core,
  type Cursor,
  type Part,
  type Writes,
  core,
  partOf,
  remembered,
  together,
} from './part';
import { type Entry, type Node, entryAt, entryId, entryKey } from './state';
import { string } from './string';
import { type Primitive, type Resolve, removeWins } from './value';
import type { Path } from './write';

// A list: items in the order they were put in, each under an id of its own.

type ListHandle<Id, Handle, Initial> = {
  /** The actions of the item with this id. Each refuses when the item isn't in the list. */
  readonly at: (id: Id) => Handle;
  /**
   * Puts a new item in at the end, filled from `initial`. Refuses an id that's in the list
   * already. One that was taken out goes back in the place it had, since a place never changes.
   */
  readonly insert: (id: Id, initial: Initial) => Writes | null;
  /** Takes the item out, with all it holds. Refuses one that isn't in. */
  readonly remove: (id: Id) => Writes | null;
};

/** What says which of a list's entries are its items. */
type ListSpec<Id extends string> = {
  readonly ids: Primitive<Id, unknown>;
  readonly resolve: Resolve<boolean>;
};

/** A list as it's described: its items' part, and what says which entries are items. */
type ListOf<Id extends string, Shown, Handle, Initial> = ListSpec<Id> & {
  readonly item: Part<Shown, Handle, Initial>;
};

/**
 * Every item the list stored at `node` has held, in list order, with whether it's in. One taken
 * out keeps its place, which those put after it need.
 */
function placedIn<Id extends string>(node: Node | undefined, { ids, resolve }: ListSpec<Id>) {
  const placed = Object.entries(node?.entries ?? {}).flatMap(([key, entry]) =>
    entry.placed === undefined ? [] : [{ id: entryId(key), ...entry.placed, entry }],
  );
  return inListOrder(placed).map(({ id, entry }) => {
    const checked = idIn(ids, id);
    return {
      id,
      entry,
      listed: checked !== undefined && isEntryIn(entry, resolve) ? checked : null,
    };
  });
}

/** The items of the list stored at `node` that are in, each with its entry, in list order. */
function listedIn<Id extends string>(
  node: Node | undefined,
  spec: ListSpec<Id>,
): readonly { readonly id: Id; readonly entry: Entry }[] {
  return placedIn(node, spec).flatMap(({ listed, entry }) =>
    listed === null ? [] : [{ id: listed, entry }],
  );
}

function entryPath(path: Path, id: string): Path {
  return [...path, [id]];
}

/**
 * The writes that put `id` in `list`, at `path`, filled from `initial`: after `after`, or with no
 * place when that's undefined, for one that has a place already.
 */
function inserted<Id extends string, Initial>(
  list: ListOf<Id, unknown, unknown, Initial>,
  path: Path,
  [id, initial]: readonly [Id, Initial],
  after: string | null | undefined,
): Writes | null {
  const at = entryPath(path, id);
  const add = after === undefined ? { path: at } : { path: at, after };
  return together([{ kind: 'add', ...add }], list.item[core].init(at, initial));
}

/** Whether the list stored at `node` shows an item under `id`. */
function isListed<Id extends string>(
  list: ListSpec<Id>,
  node: Node | undefined,
  id: string,
): boolean {
  const entry = entryAt(node?.entries, entryKey(id));
  // One a broken phone stored under an id that isn't one is never shown, so never reached.
  if (entry?.placed === undefined || idIn(list.ids, id) === undefined) return false;
  return isEntryIn(entry, list.resolve);
}

/** The writes that put a new item in the list at the cursor, or null when it can't go in. */
function insertedAt<Id extends string, Initial>(
  list: ListOf<Id, unknown, unknown, Initial>,
  { path, node, isIn }: Cursor,
  item: readonly [Id, Initial],
): Writes | null {
  const [id] = item;
  if (!isIn || idIn(list.ids, id) === undefined || isListed(list, node, id)) return null;
  // One the list has held keeps its place: a second place could move it on other copies.
  const hasPlace = entryAt(node?.entries, entryKey(id))?.placed !== undefined;
  if (hasPlace) return inserted(list, path, item, undefined);
  // After the last the list has held, in or out, so it's last whatever else is put back.
  return inserted(list, path, item, placedIn(node, list).at(-1)?.id ?? null);
}

function listHandle<Id extends string, Handle, Initial>(
  list: ListOf<Id, unknown, Handle, Initial>,
  cursor: Cursor,
): ListHandle<Id, Handle, Initial> {
  const { path, node, isIn } = cursor;
  return {
    at: (id) =>
      list.item[core].handle({
        path: entryPath(path, id),
        node: entryAt(node?.entries, entryKey(id))?.node,
        isIn: isIn && isListed(list, node, id),
      }),
    insert: (id, initial) => insertedAt(list, cursor, [id, initial]),
    remove: (id) =>
      isIn && isListed(list, node, id) ? [{ kind: 'remove', path: entryPath(path, id) }] : null,
  };
}

/** The writes that fill a new list at `path` with `initial`, each item after the one before. */
function listInit<Id extends string, Initial>(
  list: ListOf<Id, unknown, unknown, Initial>,
  path: Path,
  initial: readonly Listed<Id, Initial>[],
): Writes | null {
  return together(
    ...initial.map(({ id, value }, index) => {
      if (idIn(list.ids, id) === undefined) return null;
      return inserted(list, path, [id, value], initial[index - 1]?.id ?? null);
    }),
  );
}

function listCore<Id extends string, Shown, Handle, Initial>(
  list: ListOf<Id, Shown, Handle, Initial>,
): Core<
  readonly Listed<Id, Shown>[],
  ListHandle<Id, Handle, Initial>,
  readonly Listed<Id, Initial>[]
> {
  const part = {};
  return {
    read: (node) =>
      remembered(part, node, () =>
        listedIn(node, list).map(({ id, entry }) =>
          remembered(part, entry, () => ({ id, value: list.item[core].read(entry.node) })),
        ),
      ),
    handle: (cursor) => listHandle(list, cursor),
    init: (path, initial) => listInit(list, path, initial),
  };
}

function collectionOf<Id extends string, Shown, Handle, Initial>(
  list: ListOf<Id, Shown, Handle, Initial>,
): Collection<
  readonly Listed<Id, Shown>[],
  ListHandle<Id, Handle, Initial>,
  readonly Listed<Id, Initial>[]
> {
  return {
    ...partOf(listCore(list)),
    resolve: (resolve) => collectionOf({ ...list, resolve }),
  };
}

/**
 * Items in an order, each with an id of its own: where each was put in. Two put in at one place by
 * phones that hadn't heard each other go by phone id. An item taken out is out unless
 * `.resolve(addWins)` says a racing add or change keeps it.
 */
export function listOf<Shown, Handle, Initial>(
  item: Part<Shown, Handle, Initial>,
): Collection<
  readonly Listed<string, Shown>[],
  ListHandle<string, Handle, Initial>,
  readonly Listed<string, Initial>[]
>;
export function listOf<Shown, Handle, Initial, Id extends string>(
  item: Part<Shown, Handle, Initial>,
  ids: Primitive<Id, unknown>,
): Collection<
  readonly Listed<Id, Shown>[],
  ListHandle<Id, Handle, Initial>,
  readonly Listed<Id, Initial>[]
>;
export function listOf(item: AnyPart, ids: Primitive<string, unknown> = string()): unknown {
  return collectionOf({ item, ids, resolve: removeWins });
}
