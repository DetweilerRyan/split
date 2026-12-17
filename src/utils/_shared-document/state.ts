import { z } from 'zod';

import { parseJson } from '@/utils/parseJson';

import { type Stamp, type Stamped, earlier, later, stampSchema } from './stamp';
import { mergeVersions, versionSchema } from './version';
import {
  type Change,
  type PlacedWrite,
  type RowRef,
  idSchema,
  nameSchema,
  valueSchema,
  valuesSchema,
} from './write';

// What a copy knows, and how two copies' knowledge merges. Each part merges by one of three rules:
// the latest write wins, the earliest add wins, or a removal never clears. Each rule gives one
// answer in any order and grouping, and so does all of it.

/** The layout of a stored document. Raise it when an older app would misread a new one. */
const FORMAT = 1;

const cellSchema = z.strictObject({ value: valueSchema, at: stampSchema }).readonly();
/** A value, and when it was written. The latest write wins. */
export type Cell = z.infer<typeof cellSchema>;
const cellsSchema = z.record(nameSchema, cellSchema).readonly();

const rowSchema = z
  .strictObject({
    /** The row's first add, which wins. Null before it arrives, as when a later write came first. */
    added: z
      .strictObject({ after: idSchema.nullable(), given: valuesSchema, at: stampSchema })
      .readonly()
      .nullable(),
    values: cellsSchema,
    /** Never clears, so a removed row stays removed whatever arrives later. */
    removed: z.boolean(),
  })
  .readonly();
export type Row = z.infer<typeof rowSchema>;

// The prefix keeps a row whose id is `__proto__` an ordinary key.
const ROW_PREFIX = 'id:';
/** Each row under its `rowKey`. */
const rowsSchema = z.record(z.string().startsWith(ROW_PREFIX), rowSchema).readonly();

const linkEndsSchema = z.tuple([nameSchema, idSchema, nameSchema, idSchema]).readonly();

/** The tables and ids of the rows `key` links, or null when it isn't a `linkKey`. */
function linkEnds(key: string): z.infer<typeof linkEndsSchema> | null {
  const ends = linkEndsSchema.safeParse(parseJson(key)).data;
  return ends !== undefined && JSON.stringify(ends) === key ? ends : null;
}

/** Each link's value under its `linkKey`. */
const linksSchema = z
  .record(
    z.string().refine((key) => linkEnds(key) !== null),
    cellSchema,
  )
  .readonly();

export const stateSchema = z
  .strictObject({
    format: z.literal(FORMAT),
    version: versionSchema,
    /** The highest tick of any change held, which a phone's next stamp goes past. */
    tick: z.int().min(0),
    values: cellsSchema,
    tables: z.record(nameSchema, rowsSchema).readonly(),
    links: z.record(nameSchema, linksSchema).readonly(),
  })
  .readonly();
export type State = z.infer<typeof stateSchema>;

type Table<T> = Readonly<Record<string, T>>;

export const EMPTY_STATE: State = {
  format: FORMAT,
  version: {},
  tick: 0,
  values: {},
  tables: {},
  links: {},
};

export function rowKey(id: string): string {
  return `${ROW_PREFIX}${id}`;
}

export function rowId(key: string): string {
  return key.slice(ROW_PREFIX.length);
}

export function linkKey(from: RowRef, to: RowRef): string {
  return JSON.stringify([from.table, from.id, to.table, to.id]);
}

/** `table`'s entry at `key`, if it has one of its own, so `constructor` isn't found by accident. */
export function entryAt<T>(table: Table<T> | undefined, key: string): T | undefined {
  return table !== undefined && Object.hasOwn(table, key) ? table[key] : undefined;
}

/** Every table's entries in one, with those that share a key merged by `merge`. */
function mergeTables<T>(tables: readonly Table<T>[], merge: (a: T, b: T) => T): Table<T> {
  const merged = new Map<string, T>();
  for (const [key, entry] of tables.flatMap((table) => Object.entries(table))) {
    const mine = merged.get(key);
    merged.set(key, mine === undefined ? entry : merge(mine, entry));
  }
  return Object.fromEntries(merged);
}

/** Groups of tables, such as every copy's tables by name, with each name's merged by `merge`. */
function mergeGroups<T>(
  groups: readonly Table<Table<T>>[],
  merge: (a: T, b: T) => T,
): Table<Table<T>> {
  const named = Map.groupBy(
    groups.flatMap((group) => Object.entries(group)),
    ([name]) => name,
  );
  return Object.fromEntries(
    [...named].map(([name, found]) => [
      name,
      mergeTables(
        found.map(([, table]) => table),
        merge,
      ),
    ]),
  );
}

function either<T extends Stamped>(a: T | null, b: T | null, pick: (a: T, b: T) => T): T | null {
  if (a === null) return b;
  return b === null ? a : pick(a, b);
}

function mergeRows(a: Row, b: Row): Row {
  return {
    added: either(a.added, b.added, earlier),
    values: mergeTables([a.values, b.values], later),
    removed: a.removed || b.removed,
  };
}

/** A row less what its removal hides. It keeps its place, which rows added after it need. */
function withoutHidden(row: Row): Row {
  if (!row.removed) return row;
  return {
    added: row.added === null ? null : { ...row.added, given: {} },
    values: {},
    removed: true,
  };
}

function mapTable<T>(table: Table<T>, change: (entry: T) => T): Table<T> {
  return Object.fromEntries(Object.entries(table).map(([key, entry]) => [key, change(entry)]));
}

/** Whether neither row a link joins has been removed. One that hasn't arrived yet counts as there. */
function isLinkLive(tables: State['tables'], key: string): boolean {
  const ends = linkEnds(key);
  if (ends === null) return false;
  const [fromTable, from, toTable, to] = ends;
  return [[fromTable, from] as const, [toTable, to] as const].every(
    ([table, id]) => entryAt(entryAt(tables, table), rowKey(id))?.removed !== true,
  );
}

/**
 * `states` merged into one. It drops what a removal hides: a removal never clears, so a copy that
 * drops it early and one that drops it late end the same.
 */
export function mergeStates(states: readonly State[]): State {
  const tables = mergeGroups(
    states.map((state) => state.tables),
    mergeRows,
  );
  const shown = mapTable(tables, (rows) => mapTable(rows, withoutHidden));
  const links = mergeGroups(
    states.map((state) => state.links),
    later,
  );
  return {
    format: FORMAT,
    version: mergeVersions(states.map((state) => state.version)),
    tick: states.reduce((tick, state) => Math.max(tick, state.tick), 0),
    values: mergeTables(
      states.map((state) => state.values),
      later,
    ),
    tables: shown,
    links: mapTable(links, (named) =>
      Object.fromEntries(Object.entries(named).filter(([key]) => isLinkLive(shown, key))),
    ),
  };
}

function cellsOf(values: Readonly<Record<string, unknown>>, at: Stamp): Row['values'] {
  return Object.fromEntries(Object.entries(values).map(([name, value]) => [name, { value, at }]));
}

const UNKNOWN_ROW: Row = { added: null, values: {}, removed: false };

function stateOfRow({ table, id }: RowRef, row: Partial<Row>): Partial<State> {
  return { tables: { [table]: { [rowKey(id)]: { ...UNKNOWN_ROW, ...row } } } };
}

/** What one write says, and nothing else. */
function stateOfWrite(write: PlacedWrite, at: Stamp): Partial<State> {
  switch (write.kind) {
    case 'setValues':
      return { values: cellsOf(write.values, at) };
    case 'addRow':
      return stateOfRow(write, {
        added: { after: write.after, given: write.given, at },
        values: cellsOf(write.values, at),
      });
    case 'setRow':
      return stateOfRow(write, { values: cellsOf(write.values, at) });
    case 'removeRow':
      return stateOfRow(write, { removed: true });
    case 'setLink':
      return {
        links: { [write.link]: { [linkKey(write.from, write.to)]: { value: write.value, at } } },
      };
  }
}

/** A state for each write of `change`, so applying a change is a merge like any other. */
export function statesOf({ at, writes }: Change): readonly State[] {
  return writes.map((write, index) => ({
    ...EMPTY_STATE,
    version: { [at.phone]: at.seq },
    tick: at.tick,
    ...stateOfWrite(write, { ...at, write: index }),
  }));
}
