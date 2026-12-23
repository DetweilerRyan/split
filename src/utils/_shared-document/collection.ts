import { writtenIn } from './copy';
import { inListOrder } from './listOrder';
import {
  type AnyPart,
  type Core,
  type Cursor,
  type HandleOf,
  type Infer,
  type InitialOf,
  type Part,
  type Writes,
  core,
  partOf,
  remembered,
  together,
} from './part';
import { type Primitive, type Resolve, addWins, checkedBy, removeWins, string } from './primitive';
import { type Entry, type Node, entryAt, entryId, entryKey } from './state';
import { type Path, nameSchema } from './write';

// The parts that hold other parts: a record, with a fixed shape of named parts, and the
// collections, whose entries come and go. An entry is in or out by its own writes of that, which
// merge as a value's do: one made after hearing another replaces it, and of those made without
// hearing each other, the collection's resolver picks.

/** The named parts of a record. */
export type Parts = Readonly<Record<string, AnyPart>>;

type RecordShown<Of extends Parts> = { readonly [Name in keyof Of]: Infer<Of[Name]> };
type RecordHandle<Of extends Parts> = { readonly [Name in keyof Of]: HandleOf<Of[Name]> };
type RecordInitial<Of extends Parts> = { readonly [Name in keyof Of]?: InitialOf<Of[Name]> };

/**
 * An object with `parts`' names, each holding what `each` makes of its part. The result's type is
 * the caller's to state: no check can tie each name to its own type.
 */
// oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- `Result` is the caller's statement of the mapped type, which nothing can infer.
function mapped<Result>(parts: Parts, each: (part: AnyPart, name: string) => unknown): Result {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- a mapped type can't be built name by name any other way. collection.test.ts checks what callers are given.
  return Object.fromEntries(
    Object.entries(parts).map(([name, part]) => [name, each(part, name)]),
  ) as Result;
}

/**
 * A fixed shape of named parts. It never gains or loses one: only what each holds changes. It
 * throws, where the description is made, for a name no copy would take a write to.
 */
export function recordOf<Of extends Parts>(
  parts: Of,
): Part<RecordShown<Of>, RecordHandle<Of>, RecordInitial<Of>> {
  const unnamed = Object.keys(parts).find((name) => !nameSchema.safeParse(name).success);
  if (unnamed !== undefined) {
    throw new Error(
      `A record's part can't be named ${JSON.stringify(unnamed)}: use up to 40 letters and digits, the first a lower-case letter.`,
    );
  }
  const part = {};
  return partOf({
    read: (node) =>
      remembered(part, node, () =>
        mapped<RecordShown<Of>>(parts, (each, name) => each[core].read(entryAt(node?.parts, name))),
      ),
    handle: ({ path, node, isIn }) =>
      mapped<RecordHandle<Of>>(parts, (each, name) =>
        each[core].handle({ path: [...path, name], node: entryAt(node?.parts, name), isIn }),
      ),
    init: (path, initial) =>
      together(
        ...Object.entries(parts).flatMap(([name, each]) => {
          const given: unknown = entryAt(initial, name);
          return given === undefined ? [] : [each[core].init([...path, name], given)];
        }),
      ),
  });
}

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
 * An entry nothing ever put in is out.
 */
function isEntryIn(entry: Entry | undefined, resolve: Resolve<boolean>): boolean {
  const said = writtenIn(entry?.here ?? []).filter((value) => typeof value === 'boolean');
  if (!isFilled(said)) return false;
  const left = said.includes(false) && holdsWrites(entry?.node);
  return resolve(left ? [true, ...said] : said);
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
 * `id` as the list's ids read it, or undefined when it isn't one: it fails their checks, or a
 * brand's function reads it as other text, which no item could then be found under.
 */
function idIn<Id extends string>(ids: Primitive<Id, unknown>, id: string): Id | undefined {
  const checked = checkedBy(ids, id);
  return checked === id ? checked : undefined;
}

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

/** What a set can hold: values that are the same value wherever they're written. */
type Member = string | number | boolean;

type SetHandle<Of> = {
  /** Puts the member in. */
  readonly add: (member: Of) => Writes | null;
  /** Takes the member out. */
  readonly remove: (member: Of) => Writes | null;
};

type SetSpec<Of extends Member> = {
  readonly member: Primitive<Of, unknown>;
  readonly resolve: Resolve<boolean>;
};

/** The key a member is stored under: the JSON that writes it, so `1` and `'1'` are two members. */
function memberKey(member: Member): string {
  return JSON.stringify(member);
}

/** The member stored under `key`, or undefined when it isn't one of this set's. */
function memberAt<Of extends Member>(key: string, member: Primitive<Of, unknown>): Of | undefined {
  try {
    const written: unknown = JSON.parse(entryId(key));
    const checked = checkedBy(member, written);
    return checked !== undefined && memberKey(checked) === entryId(key) ? checked : undefined;
  } catch {
    return undefined;
  }
}

function setOfSpec<Of extends Member>(
  spec: SetSpec<Of>,
): Collection<readonly Of[], SetHandle<Of>, readonly Of[]> {
  const part = {};
  const { member, resolve } = spec;
  /** The write that puts `one` in or takes it out, or null when it isn't one of this set's. */
  function written(path: Path, one: Of, kind: 'add' | 'remove'): Writes | null {
    const checked = checkedBy(member, one);
    return checked === undefined ? null : [{ kind, path: [...path, [memberKey(checked)]] }];
  }
  return {
    ...partOf<readonly Of[], SetHandle<Of>, readonly Of[]>({
      read: (node) =>
        remembered(part, node, () =>
          Object.entries(node?.entries ?? {})
            // In the order of their keys, the same on every copy.
            .toSorted(([a], [b]) => (a < b ? -1 : 1))
            .flatMap(([key, entry]) => {
              const one = memberAt(key, member);
              return one !== undefined && isEntryIn(entry, resolve) ? [one] : [];
            }),
        ),
      handle: ({ path, isIn }) => ({
        add: (one) => (isIn ? written(path, one, 'add') : null),
        remove: (one) => (isIn ? written(path, one, 'remove') : null),
      }),
      init: (path, initial) => together(...initial.map((one) => written(path, one, 'add'))),
    }),
    resolve: (pick) => setOfSpec({ ...spec, resolve: pick }),
  };
}

/**
 * Members with no order, each text, a number, true or false. One put in and taken out by phones
 * that hadn't heard each other stays in, unless `.resolve(removeWins)` says otherwise. It shows as
 * a list in an order that never changes.
 */
export function setOf<Of extends Member>(
  member: Primitive<Of, unknown>,
): Collection<readonly Of[], SetHandle<Of>, readonly Of[]> {
  return setOfSpec({ member, resolve: addWins });
}
