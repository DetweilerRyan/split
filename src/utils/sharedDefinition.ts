import type { z } from 'zod';

import type { Cell } from './_shared-document/cell';
import { type Row, entryAt } from './_shared-document/state';
import {
  type SharedCopy,
  type Write,
  heldText,
  record,
  storedLink,
  storedRows,
  writtenIn,
} from './sharedDocument';

// What a shared document holds, described once, from small parts, as zod describes a value. A
// description says each part's type, which of the writes made at once it shows, and what shows in
// place of a value no check passes. Reading through it gives typed values, checked once when they
// arrive, and the same object for whatever didn't change. Each part also says the actions that
// change it, which are the only way to write. sharedDefinition.readme.md says how to describe a
// document.

/**
 * Which one to show of the writes of a value that phones made without hearing each other. It gets
 * only those that pass the value's schema, at least one, in an order every copy agrees on, which
 * says nothing of which was made first. It must give the same answer for the same values: it can
 * change what's shown, never what copies hold.
 */
export type Resolve<T> = (written: readonly [T, ...(readonly T[])]) => T;

/**
 * One value, as `value` describes it. `shown` gives what to show of its writes that none has
 * replaced: it checks each against the schema, resolves those that pass, and gives the fallback
 * when none does. Nothing else about the value is seen from outside.
 */
export type ValueDef<T> = { readonly shown: (written: readonly unknown[]) => T };

type ValueDefs = Readonly<Record<string, ValueDef<unknown>>>;

type Shown<Defs extends ValueDefs> = {
  readonly [Name in keyof Defs]: Defs[Name] extends ValueDef<infer T> ? T : never;
};

/** A row an action reaches, and the writes the action may make to it. */
export type RowHandle<Id extends string, Values extends ValueDefs> = {
  readonly id: Id;
  /** The write that sets some of the row's values. */
  readonly set: (values: Partial<Shown<Values>>) => Write;
  /** The write that removes the row for good. */
  readonly remove: () => Write;
};

/** The actions of a part described without any. */
// oxlint-disable-next-line typescript/no-generated-empty-object-type -- no actions is the empty object. With any wider default, asking a part for an action it lacks would pass the type check.
type NoActions = Readonly<Record<never, never>>;

/**
 * A part's actions as a caller makes them. Each gives the copy after, or null, with nothing
 * changed, when the action refused or the copy didn't take its writes.
 */
export type Acts<Actions> = {
  readonly [Name in keyof Actions]: Actions[Name] extends (...args: infer Args) => unknown
    ? (...args: Args) => SharedCopy | null
    : never;
};

/** A table's rows, as `row` describes them: what a row is given when added, and its values. */
export type RowDef<
  Id extends string,
  Given extends ValueDefs,
  Values extends ValueDefs,
  Actions = object,
> = {
  /** A row's id as its schema reads it, or null for text that isn't one. */
  readonly readId: (text: string) => Id | null;
  readonly given: Given;
  readonly values: Values;
  /** For rows of the table named, what gives a row's actions as `phone` makes them on `copy`. */
  readonly actsOn: (table: string) => (copy: SharedCopy, phone: string, id: Id) => Acts<Actions>;
};

/** Any table's rows. An id goes in to `actsOn` and comes out of `readId`, so it's spelt out. */
type AnyRowDef = {
  readonly readId: (text: string) => string | null;
  readonly given: ValueDefs;
  readonly values: ValueDefs;
  readonly actsOn: (table: string) => (copy: SharedCopy, phone: string, id: never) => object;
};

/** A link between the rows of two tables, such as whether a person claims an item. */
export type LinkDef<From extends string, To extends string, T> = ValueDef<T> & {
  readonly from: From;
  readonly to: To;
};

/** A row as a description shows it. One that didn't change is the same object as before. */
export type ShownRow<Def extends AnyRowDef> =
  Def extends RowDef<infer Id, infer Given, infer Values>
    ? { readonly id: Id; readonly given: Shown<Given>; readonly values: Shown<Values> }
    : never;

type Tables = Readonly<Record<string, AnyRowDef>>;
type Links<T extends Tables> = Readonly<
  Record<string, LinkDef<keyof T & string, keyof T & string, unknown>>
>;

type IdOf<T extends Tables, Name extends keyof T> =
  T[Name] extends RowDef<infer Id, ValueDefs, ValueDefs> ? Id : never;

/** What an action may write to a table: a new row, or an existing row's writes. */
type TableHandle<Def extends AnyRowDef> =
  Def extends RowDef<infer Id, infer Given, infer Values extends ValueDefs>
    ? {
        /** The write that adds a row, listed after the rows this phone lists. */
        readonly add: (id: Id, given: Shown<Given>, values: Partial<Shown<Values>>) => Write;
        readonly row: (id: Id) => RowHandle<Id, Values>;
      }
    : never;

/** A document an action reaches: what it shows now, and the writes the action may make. */
export type DocumentHandle<V extends ValueDefs, T extends Tables, L extends Links<T>> = {
  readonly shown: ShownDocument<V, T, L>;
  /** The write that sets some of the document's own values. */
  readonly set: (values: Partial<Shown<V>>) => Write;
  readonly tables: { readonly [Name in keyof T]: TableHandle<T[Name]> };
  /** For each link, the write that sets it from one row to another. */
  readonly links: {
    readonly [Name in keyof L]: L[Name] extends LinkDef<infer From, infer To, infer Value>
      ? (from: IdOf<T, From>, to: IdOf<T, To>, value: Value) => Write
      : never;
  };
};

/** What a document shows, as its description types it. */
export type ShownDocument<V extends ValueDefs, T extends Tables, L extends Links<T>> = {
  readonly values: Shown<V>;
  /** Each table's rows, in list order, less those removed, and those whose id isn't one. */
  readonly tables: { readonly [Name in keyof T]: readonly ShownRow<T[Name]>[] };
  /** Each link's value from one row to another. It's the fallback when the link was never set. */
  readonly links: {
    readonly [Name in keyof L]: L[Name] extends LinkDef<infer From, infer To, infer Value>
      ? (from: IdOf<T, From>, to: IdOf<T, To>) => Value
      : never;
  };
};

/** What a description's document shows, as `z.infer` gives what a schema reads. */
export type InferShown<Definition> = Definition extends {
  readonly reader: () => (copy: SharedCopy) => infer Document;
}
  ? Document
  : never;

/**
 * An object with `source`'s keys, each holding what `each` makes of its value. The result's type is
 * the caller's to state: no check can tie each key to its own type.
 */
// oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- `Result` is the caller's statement of the mapped type, which nothing can infer.
function mapped<Source extends object, Result>(
  source: Source,
  each: (value: Source[keyof Source & string], name: keyof Source & string) => unknown,
): Result {
  const entries: (readonly [string, unknown])[] = [];
  for (const name in source) entries.push([name, each(source[name], name)]);
  // oxlint-disable-next-line typescript/consistent-type-assertions -- a mapped type can't be built key by key any other way. sharedDefinition.test.ts checks what callers are given.
  return Object.fromEntries(entries) as Result;
}

/** Whether two objects hold the same thing under each key, so the earlier one can be kept. */
function isSame(a: object, b: object): boolean {
  const [before, after] = [Object.entries(a), new Map(Object.entries(b))];
  return (
    before.length === after.size && before.every(([key, value]) => Object.is(after.get(key), value))
  );
}

/** Whether `key` names a place in a list: a whole number, written the one way a list writes it. */
function isPlace(key: string): boolean {
  const place = Number(key);
  return Number.isInteger(place) && place >= 0 && String(place) === key;
}

/**
 * Whether `value` is a plain list, all of which its items say. Not a class's, one with no
 * prototype, or one that carries more than its items, as a pattern's match carries where it was
 * found: a copy made item by item would lose that.
 */
function isList(value: unknown): value is readonly unknown[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) return false;
  const keys = Object.keys(value);
  // Its own keys are `length`, which isn't listed, and its items' places. Those list first, so
  // the last key listed is a place unless the list carries something more.
  return Reflect.ownKeys(value).length === keys.length + 1 && isPlace(keys.at(-1) ?? '0');
}

/**
 * Whether `value` is a plain object, all of which its own enumerable text keys and their values
 * say: as a literal or a parsed value is. Not a class's, one with no prototype, or one with a
 * symbol key, a hidden key or a getter, since a copy made key by key would lose what makes it so.
 */
function isPlain(value: unknown): value is Readonly<Record<string, unknown>> {
  if (typeof value !== 'object' || value === null) return false;
  if (Object.getPrototypeOf(value) !== Object.prototype) return false;
  const keys = Object.keys(value);
  return (
    Reflect.ownKeys(value).length === keys.length &&
    keys.every((key) => Object.getOwnPropertyDescriptor(value, key)?.get === undefined)
  );
}

/** The id of `item`, when it's an object with a text or number `id` of its own. */
function idOf(item: unknown): string | number | undefined {
  if (typeof item !== 'object' || item === null || !Object.hasOwn(item, 'id')) return undefined;
  const id: unknown = Reflect.get(item, 'id');
  return typeof id === 'string' || typeof id === 'number' ? id : undefined;
}

/** Each of `list`'s items by its id, or null unless every item has one and no two share one. */
function byId(list: readonly unknown[]): ReadonlyMap<string | number | undefined, unknown> | null {
  // `Array.from`, since `map` would pass over a gap, which has no id either.
  const found = new Map(Array.from(list, (item) => [idOf(item), item] as const));
  return found.size === list.length && !found.has(undefined) ? found : null;
}

/** Whether every item of `list` has an id, and no two share one. */
function hasIds(list: readonly unknown[]): boolean {
  return byId(list) !== null;
}

/**
 * Whether two values are one date or time, or two URLs that say the same. The earlier is then
 * kept, though it's another object: a copy read from storage, or sent whole, makes each date
 * anew, and a `show` step that makes a `URL` from stored text makes one on every read.
 */
function isSameHeld(before: unknown, next: unknown): boolean {
  if (before instanceof URL && next instanceof URL) return before.href === next.href;
  const held = heldText(next);
  return held !== null && held === heldText(before);
}

/** `next`, a list, built from as much of `before` as holds the same. */
function sharingItems(before: readonly unknown[], next: readonly unknown[]): unknown {
  // Items that each have an id are matched by it, so one that moved is still found: when an
  // item is removed, or added before the end, those after it are matched with themselves.
  const known = hasIds(next) ? byId(before) : null;
  const items = next.map((each, index) => {
    return sharing(known === null ? before[index] : known.get(idOf(each)), each);
  });
  const list = keptList(before, items);
  // With nothing of `before` in it, `next` itself is given, and not a copy of it.
  return list === before ? before : keptList(next, items);
}

/**
 * `next`, built from as much of `before` as holds the same: `before` itself when all of it does,
 * and otherwise each list or plain object inside that does. Two values hold the same when they're
 * identical, or are lists or plain objects whose parts hold the same. So what shows the same stays
 * the same object, however the copy it was read from was made.
 */
function sharing(before: unknown, next: unknown): unknown {
  if (Object.is(before, next)) return before;
  if (isList(before) && isList(next)) return sharingItems(before, next);
  if (isPlain(before) && isPlain(next)) return sharingParts(before, next);
  return isSameHeld(before, next) ? before : next;
}

/** `next`, a plain object, built from as much of `before` as holds the same. */
function sharingParts(
  before: Readonly<Record<string, unknown>>,
  next: Readonly<Record<string, unknown>>,
): unknown {
  const parts = Object.entries(next).map(([key, each]) => {
    return [key, sharing(Object.hasOwn(before, key) ? before[key] : undefined, each)] as const;
  });
  // The same keys in the same order, each holding the same: a read of `before` then can't be
  // told from one of `next`, even by one that lists its keys.
  const keys = Object.keys(before);
  const isKept =
    parts.length === keys.length &&
    parts.every(([key, each], index) => keys[index] === key && Object.is(before[key], each));
  if (isKept) return before;
  // With nothing of `before` in it, `next` itself is given, and not a copy of it: an object
  // `next` holds in two places then stays one object.
  const isNew = parts.every(([key, each]) => Object.is(next[key], each));
  return isNew ? next : Object.fromEntries(parts);
}

/** `next`, sharing what it can with `before`: `sharing`, with `next`'s type kept. */
function kept<T>(before: T | undefined, next: T): T {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- `sharing` gives `next`, `before`, or an object built with `next`'s keys from parts that hold what `next`'s do. Each holds what `next` holds, which no type can say.
  return sharing(before, next) as T;
}

/**
 * What reads values by `defs`. It remembers what it made of each stored value, so one that didn't
 * change is never checked or resolved again.
 */
function valueReader() {
  const seen = new WeakMap<Cell, unknown>();
  return function read(def: ValueDef<unknown>, cell: Cell | undefined): unknown {
    if (cell === undefined) return def.shown([]);
    if (!seen.has(cell)) {
      seen.set(cell, def.shown(writtenIn(cell)));
    }
    return seen.get(cell);
  };
}

/** Whether `list` holds anything. A value a schema reads as `undefined` still counts. */
function isFilled<T>(list: readonly T[]): list is readonly [T, ...(readonly T[])] {
  return list.length > 0;
}

/** One value. `resolve` is which to show of writes made at once: there's no default. */
export function value<S extends z.ZodType>(
  schema: S,
  options: { readonly resolve: Resolve<z.output<S>>; readonly fallback: z.output<S> },
): ValueDef<z.output<S>> {
  return {
    shown(written) {
      const passed = written.flatMap((each) => {
        const read = schema.safeParse(each);
        return read.success ? [read.data] : [];
      });
      return isFilled(passed) ? options.resolve(passed) : options.fallback;
    },
  };
}

/**
 * Either of the writes made at once, the same one on every copy: the one `readCopy` shows, from
 * the phone whose id sorts last. That's no better than chance, so use it where any will do.
 */
export function either<T>(written: readonly [T, ...(readonly T[])]): T {
  // Not `at(-1) ?? …`: a write of null is a write, and may be the one to show.
  return written.reduce((_, each) => each);
}

/** What an action may write to the row `id` of `table`. */
function rowHandle<Id extends string, Values extends ValueDefs>(
  table: string,
  id: Id,
): RowHandle<Id, Values> {
  return {
    id,
    set: (values) => ({ kind: 'setRow', table, id, values: { ...values } }),
    remove: () => ({ kind: 'removeRow', table, id }),
  };
}

/**
 * A table's rows. A row whose id fails `id` isn't shown. `actions` gets the row an action is made
 * on, and gives the actions: each gives one write to the row, or null to refuse.
 */
export function row<
  S extends z.ZodType<string>,
  Given extends ValueDefs,
  Values extends ValueDefs,
  Actions extends Readonly<Record<string, (...args: readonly never[]) => Write | null>> = NoActions,
>(def: {
  readonly id: S;
  readonly given: Given;
  readonly values: Values;
  readonly actions?: ((row: RowHandle<z.output<S>, Values>) => Actions) | undefined;
}): RowDef<z.output<S>, Given, Values, Actions> {
  type Id = z.output<S>;
  return {
    readId(text) {
      const read = def.id.safeParse(text);
      return read.success ? read.data : null;
    },
    given: def.given,
    values: def.values,
    actsOn(table) {
      return (copy, phone, id) =>
        mapped<Actions, Acts<Actions>>(
          def.actions?.(rowHandle<Id, Values>(table, id)) ??
            mapped<object, Actions>({}, () => null),
          (action) =>
            (...args: readonly never[]) => {
              const write = action(...args);
              return write === null ? null : record(copy, phone, [write]);
            },
        );
    },
  };
}

/** A link from each row of the table `from` to each of the table `to`. */
export function link<From extends string, To extends string, S extends z.ZodType>(
  from: From,
  to: To,
  schema: S,
  options: { readonly resolve: Resolve<z.output<S>>; readonly fallback: z.output<S> },
): LinkDef<From, To, z.output<S>> {
  return { from, to, ...value(schema, options) };
}

/**
 * What gives the row a stored row shows by its description, or null when its id isn't one. It
 * remembers each, so a stored row that didn't change shows as the same object.
 */
function rowReader(read: ReturnType<typeof valueReader>) {
  const rows = new WeakMap<object, object>();
  return function shownRow(rowDef: AnyRowDef, text: string, stored: Row): object | null {
    const id = rowDef.readId(text);
    if (id === null) return null;
    const known = rows.get(stored);
    if (known !== undefined) return known;
    const given = stored.added?.given ?? {};
    const shown = {
      id,
      // What a row was given is written once, with the row, so there's nothing to resolve.
      given: mapped<ValueDefs, object>(rowDef.given, (each, name) =>
        each.shown(Object.hasOwn(given, name) ? [given[name]] : []),
      ),
      values: mapped<ValueDefs, object>(rowDef.values, (each, name) =>
        read(each, entryAt(stored.values, name)),
      ),
    };
    rows.set(stored, shown);
    return shown;
  };
}

/** A row a reader gave: `row`, which it made from `from`, what the stored row shows. */
type GivenRow = { readonly from: object; readonly row: object };

/** `next`, or `before` when it lists the same rows, so a list that didn't change stays the same. */
function keptList<T>(before: readonly T[] | undefined, next: readonly T[]): readonly T[] {
  if (before?.length !== next.length) return next;
  // Each place is compared, a gap too, which `every` would pass over.
  for (let index = 0; index < next.length; index += 1) {
    if (index in before !== index in next || !Object.is(before[index], next[index])) return next;
  }
  return before;
}

/**
 * What lists a table's rows for one reader. It remembers the rows it gave last, and gives a row
 * again when it shows the same, and the list again when it lists the same rows.
 */
function rowsReader(shownRow: ReturnType<typeof rowReader>) {
  const lists = new Map<string, readonly object[]>();
  /** For each table, each row given last, by id, and what it was read from. */
  const given = new Map<string, ReadonlyMap<string, GivenRow>>();

  return function shownRows(copy: SharedCopy, table: string, rowDef: AnyRowDef): readonly object[] {
    const before = given.get(table);
    const now = new Map<string, GivenRow>();
    for (const { id, row: stored } of storedRows(copy, table)) {
      const from = shownRow(rowDef, id, stored);
      const last = before?.get(id);
      // A stored row that's new may show what the last one did: after a merge of whole copies
      // every row is new. The row given before is kept then, so it's compared once.
      if (from !== null)
        now.set(id, last?.from === from ? last : { from, row: kept(last?.row, from) });
    }
    given.set(table, now);
    const list = keptList(
      lists.get(table),
      [...now.values()].map(({ row }) => row),
    );
    lists.set(table, list);
    return list;
  };
}

/**
 * What freezes all of a value: each plain list and plain object in it, at any depth, so nothing
 * a reader gives can be changed. Readers share what they give, and a change to it would show to
 * them all. It remembers what it froze, so a part given again isn't gone through again. A value
 * that isn't plain, such as a date, is left as it is.
 */
function freezer(): <T>(value: T) => T {
  const done = new WeakSet<object>();

  function freeze(value: unknown): void {
    if (typeof value !== 'object' || value === null || done.has(value)) return;
    if (!isList(value) && !isPlain(value)) return;
    // Before its parts, so a value that holds itself ends.
    done.add(value);
    for (const part of Object.values(value)) freeze(part);
    Object.freeze(value);
  }

  return (value) => {
    freeze(value);
    return value;
  };
}

/**
 * What reads one room's copies as `seen` shows them, from `stored`, which reads their stored
 * parts. It gives each part of what `seen` gives that holds the same as before as the same object.
 */
function seenBy<Document, Seen>(
  stored: (copy: SharedCopy) => Document,
  seen: (stored: Document) => Seen,
  frozen: <T>(value: T) => T,
): (copy: SharedCopy) => Seen {
  let last: { readonly of: Document; readonly seen: Seen } | undefined;
  return (copy) => {
    const of = stored(copy);
    if (last?.of !== of) last = { of, seen: frozen(kept(last?.seen, seen(of))) };
    return last.seen;
  };
}

/**
 * A document: its own values, its tables and the links between their rows.
 *
 * - `reader` gives what reads one room's copies, as they change.
 * - `rows` and `act` change a copy: a row's actions by its table, and the document's own.
 *   `actions` gets the document as an action finds it, and gives the actions: each gives its
 *   writes, or null to refuse.
 * - `show` adds what's worked out from more than one value.
 */
export function document<
  V extends ValueDefs,
  T extends Tables,
  L extends Links<T>,
  Actions extends Readonly<Record<string, (...args: readonly never[]) => readonly Write[] | null>> =
    NoActions,
>(def: {
  readonly values: V;
  readonly tables: T;
  readonly links: L;
  readonly actions?: ((doc: DocumentHandle<V, T, L>) => Actions) | undefined;
}) {
  type Document = ShownDocument<V, T, L>;
  // What each stored value and row shows. They're kept by the stored object, so every reader
  // shares them, and one that a change left alone is read once.
  const read = valueReader();
  const shownRow = rowReader(read);
  const frozen = freezer();

  /**
   * What reads the copies of one room. Give it each copy the room comes to, and it gives what
   * that shows. It remembers what it gave last, and gives the same object again for whatever
   * shows the same: a table, a row, or the document's values, and the whole document for the
   * copy it read last. Make one for
   * each room that's open, and keep it while it is.
   */
  function reader(): (copy: SharedCopy) => Document {
    const last: { values?: object; tables?: object; shown?: Document; of?: SharedCopy['state'] } =
      {};
    const shownRows = rowsReader(shownRow);

    return function shownBy(copy) {
      if (last.shown !== undefined && last.of === copy.state) return last.shown;
      const values = kept(
        last.values,
        mapped<V, object>(def.values, (each, name) => read(each, entryAt(copy.state.values, name))),
      );
      // Each list is already the one given before when it lists the same rows.
      const lists = mapped<T, object>(def.tables, (rowDef, table) =>
        shownRows(copy, table, rowDef),
      );
      const tables = last.tables !== undefined && isSame(last.tables, lists) ? last.tables : lists;
      // A link is read from the copy when it's asked for, so each copy has its own.
      const links = mapped<L, object>(def.links, (linkDef, name) => (from: string, to: string) => {
        const ends = [
          { table: linkDef.from, id: from },
          { table: linkDef.to, id: to },
        ] as const;
        // Frozen here, since a link's value is in nothing else a reader freezes.
        return frozen(read(linkDef, storedLink(copy, name, ...ends)));
      });
      const parts = { values, tables, links };
      const shown = frozen(mapped<typeof parts, Document>(parts, (part) => part));
      Object.assign(last, { values, tables, shown, of: copy.state });
      return shown;
    };
  }

  /** What an action may write to the document `copy` holds. */
  function handleOn(copy: SharedCopy): DocumentHandle<V, T, L> {
    const parts = {
      shown: reader()(copy),
      set: (values: object): Write => ({ kind: 'setValues', values: { ...values } }),
      tables: mapped<T, object>(def.tables, (_, table) => ({
        add: (id: string, given: object, values: object): Write => {
          return { kind: 'addRow', table, id, given: { ...given }, values: { ...values } };
        },
        row: (id: string) => rowHandle(table, id),
      })),
      links: mapped<L, object>(
        def.links,
        (linkDef, name) =>
          (from: string, to: string, value: unknown): Write => ({
            kind: 'setLink',
            link: name,
            from: { table: linkDef.from, id: from },
            to: { table: linkDef.to, id: to },
            value,
          }),
      ),
    };
    return mapped<typeof parts, DocumentHandle<V, T, L>>(parts, (part) => part);
  }

  const acts = {
    /** A row's actions, by its table: `rows.people(copy, phone, id).rename(name)`. */
    rows: mapped<T, { readonly [Name in keyof T]: ReturnType<T[Name]['actsOn']> }>(
      def.tables,
      (rowDef, table) => rowDef.actsOn(table),
    ),
    /** The document's own actions: `act(copy, phone).claim(item, person)`. */
    act(copy: SharedCopy, phone: string): Acts<Actions> {
      return mapped<Actions, Acts<Actions>>(
        def.actions?.(handleOn(copy)) ?? mapped<object, Actions>({}, () => null),
        (action) =>
          (...args: readonly never[]) => {
            const writes = action(...args);
            return writes === null ? null : record(copy, phone, writes);
          },
      );
    },
  };

  return {
    reader,
    ...acts,
    /**
     * This document, read as `seen` shows it: a plain function from the stored parts to what
     * screens see. It runs once for each copy a reader is given, unless that's the copy it was
     * given last. A reader gives each part of its result
     * that holds the same as before as the same object, so `seen` keeps nothing itself.
     */
    show<Seen>(seen: (stored: Document) => Seen) {
      return {
        ...acts,
        reader: () => seenBy(reader(), seen, frozen),
      };
    },
  };
}
