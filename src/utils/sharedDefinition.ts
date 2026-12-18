import type { z } from 'zod';

import type { Cell } from './_shared-document/cell';
import type { Row } from './_shared-document/state';
import { type SharedCopy, storedLink, storedRows, writtenIn } from './sharedDocument';

// What a shared document holds, described once, from small parts, as zod describes a value. A
// description says each part's type, which of the writes made at once it shows, and what shows in
// place of a value no check passes. Reading through it gives typed values, checked once when they
// arrive, and the same object for whatever didn't change. sharedDefinition.readme.md says how to
// describe a document.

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

/** A table's rows, as `row` describes them: what a row is given when added, and its values. */
export type RowDef<Id extends string, Given extends ValueDefs, Values extends ValueDefs> = {
  /** A row's id as its schema reads it, or null for text that isn't one. */
  readonly readId: (text: string) => Id | null;
  readonly given: Given;
  readonly values: Values;
};

type AnyRowDef = RowDef<string, ValueDefs, ValueDefs>;

/** A link between the rows of two tables, such as whether a person claims an item. */
export type LinkDef<From extends string, To extends string, T> = ValueDef<T> & {
  readonly from: From;
  readonly to: To;
};

type Shown<Defs extends ValueDefs> = {
  readonly [Name in keyof Defs]: Defs[Name] extends ValueDef<infer T> ? T : never;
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
  // oxlint-disable-next-line typescript/consistent-type-assertions -- a mapped type can't be built key by key any other way. sharedDefinition.types.test.ts checks what callers are given.
  return Object.fromEntries(entries) as Result;
}

/** Whether two objects hold the same thing under each key, so the earlier one can be kept. */
function isSame(a: object, b: object): boolean {
  const [before, after] = [Object.entries(a), new Map(Object.entries(b))];
  return before.length === after.size && before.every(([key, value]) => after.get(key) === value);
}

/** `next`, or `last` when it holds the same, so what didn't change stays the same object. */
function kept<T extends object>(last: T | undefined, next: T): T {
  return last !== undefined && isSame(last, next) ? last : next;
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

/** One value. `resolve` is which to show of writes made at once: there's no default. */
export function value<S extends z.ZodType>(
  schema: S,
  options: { readonly resolve: Resolve<z.output<S>>; readonly fallback: z.output<S> },
): ValueDef<z.output<S>> {
  return {
    shown(written) {
      const [first, ...rest] = written.flatMap((each) => {
        const read = schema.safeParse(each);
        return read.success ? [read.data] : [];
      });
      return first === undefined ? options.fallback : options.resolve([first, ...rest]);
    },
  };
}

/**
 * Either of the writes made at once, the same one on every copy: the one `readCopy` shows, from
 * the phone whose id sorts last. That's no better than chance, so use it where any will do.
 */
export function either<T>(written: readonly [T, ...(readonly T[])]): T {
  return written.at(-1) ?? written[0];
}

/** A table's rows. A row whose id fails `id` isn't shown. */
export function row<
  S extends z.ZodType<string>,
  Given extends ValueDefs,
  Values extends ValueDefs,
>(def: {
  readonly id: S;
  readonly given: Given;
  readonly values: Values;
}): RowDef<z.output<S>, Given, Values> {
  return {
    readId(text) {
      const read = def.id.safeParse(text);
      return read.success ? read.data : null;
    },
    given: def.given,
    values: def.values,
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
        each.shown(name in given ? [given[name]] : []),
      ),
      values: mapped<ValueDefs, object>(rowDef.values, (each, name) =>
        read(each, stored.values[name]),
      ),
    };
    rows.set(stored, shown);
    return shown;
  };
}

/** `next`, or `before` when it lists the same rows, so a list that didn't change stays the same. */
function keptList(
  before: readonly object[] | undefined,
  next: readonly object[],
): readonly object[] {
  const same =
    before?.length === next.length && before.every((each, index) => each === next[index]);
  return same ? before : next;
}

/**
 * A document: its own values, its tables and the links between their rows. `reader` gives what
 * reads one room's copies, as they change.
 */
export function document<V extends ValueDefs, T extends Tables, L extends Links<T>>(def: {
  readonly values: V;
  readonly tables: T;
  readonly links: L;
}) {
  type Document = ShownDocument<V, T, L>;
  // What each stored value and row shows. They're kept by the stored object, which the shared
  // document keeps the same until it changes, so every reader shares them.
  const read = valueReader();
  const shownRow = rowReader(read);

  return {
    /**
     * What reads the copies of one room. Give it each copy the room comes to, and it gives what
     * that shows. It remembers what it gave last, and gives the same object again for whatever
     * shows the same: the whole document, a table, a row, or the document's values. Make one for
     * each room that's open, and keep it while it is.
     */
    reader(): (copy: SharedCopy) => Document {
      const last: { values?: object; tables?: object; shown?: Document; of?: SharedCopy['state'] } =
        {};
      const lists = new Map<string, readonly object[]>();

      function shownRows(copy: SharedCopy, table: string, rowDef: AnyRowDef): readonly object[] {
        const listed = storedRows(copy, table).flatMap(({ id, row: stored }) => {
          return shownRow(rowDef, id, stored) ?? [];
        });
        const list = keptList(lists.get(table), listed);
        lists.set(table, list);
        return list;
      }

      return function shownBy(copy) {
        if (last.shown !== undefined && last.of === copy.state) return last.shown;
        const values = kept(
          last.values,
          mapped<V, object>(def.values, (each, name) => read(each, copy.state.values[name])),
        );
        const tables = kept(
          last.tables,
          mapped<T, object>(def.tables, (rowDef, table) => shownRows(copy, table, rowDef)),
        );
        // A link is read from the copy when it's asked for, so each copy has its own.
        const links = mapped<L, object>(
          def.links,
          (linkDef, name) => (from: string, to: string) => {
            const ends = [
              { table: linkDef.from, id: from },
              { table: linkDef.to, id: to },
            ] as const;
            return read(linkDef, storedLink(copy, name, ...ends));
          },
        );
        const parts = { values, tables, links };
        const shown = mapped<typeof parts, Document>(parts, (part) => part);
        Object.assign(last, { values, tables, shown, of: copy.state });
        return shown;
      };
    },
  };
}
