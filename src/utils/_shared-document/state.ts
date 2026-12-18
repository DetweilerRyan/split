import { z } from 'zod';

import { parseJson } from '@/utils/parseJson';

import {
  type Cell,
  cellSchema,
  changeKey,
  isCoherent,
  joinCells,
  notReplacedBy,
  replacedIn,
  sawIn,
} from './cell';
import { type Stamp, type Stamped, earlier, stampOf, stampSchema } from './stamp';
import { type Version, mergeVersions, versionSchema } from './version';
import {
  type Change,
  type PlacedWrite,
  type RowRef,
  type Write,
  idSchema,
  nameSchema,
  valuesSchema,
} from './write';

// What a copy knows, and how two copies' knowledge merges. Each part merges by one of three rules:
// a write stays until one that had heard it replaces it, the earliest add wins, or a removal never
// clears. Each rule gives one answer in any order and grouping, and so does all of it.

/** The layout of a stored document. Raise it when an older app would misread a new one. */
const FORMAT = 2;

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

/** Every cell of `state`, wherever it is. */
function cellsIn({ values, tables, links }: State): readonly Cell[] {
  return [
    ...Object.values(values),
    ...Object.values(tables).flatMap((rows) =>
      Object.values(rows).flatMap((row) => Object.values(row.values)),
    ),
    ...Object.values(links).flatMap((named) => Object.values(named)),
  ];
}

/**
 * A state as another copy sent or stored it. It refuses one no copy could hold, such as a write
 * from a change its version doesn't count. Merged in, that would leave copies different for good,
 * or a value nobody could change again.
 */
export const receivedStateSchema = stateSchema.refine((state) => {
  const added: readonly (readonly Stamped[])[] = Object.values(state.tables).flatMap((rows) =>
    Object.values(rows).flatMap((row) => (row.added === null ? [] : [[row.added]])),
  );
  return [...cellsIn(state), ...added].every((cell) => isCoherent(cell, state.version, state.tick));
});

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

/**
 * Every table's entries in one, with those that share a key merged, all at once, by `merge`. An
 * entry only one table holds stays the same object, so a screen can tell it didn't change, and
 * costs one step: most of a large document is in one table of the two an edit merges.
 */
function mergeTables<T>(
  tables: readonly Table<T>[],
  merge: (entries: readonly T[]) => T,
): Table<T> {
  const merged = new Map<string, T>();
  // oxlint-disable-next-line readonly/types -- each list is added to in place, so thousands of tables that share a key cost thousands of steps.
  const shared = new Map<string, T[]>();
  for (const table of tables) {
    for (const [key, entry] of Object.entries(table)) {
      const first = merged.get(key);
      const more = shared.get(key);
      if (first === undefined) merged.set(key, entry);
      else if (more === undefined) shared.set(key, [first, entry]);
      else more.push(entry);
    }
  }
  for (const [key, entries] of shared) merged.set(key, merge(entries));
  return Object.fromEntries(merged);
}

/** Groups of tables, such as every copy's tables by name, with each name's merged by `merge`. */
function mergeGroups<T>(
  groups: readonly Table<Table<T>>[],
  merge: (entries: readonly T[]) => T,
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

function mergeRows(rows: readonly Row[]): Row {
  return {
    added: rows.reduce<Row['added']>((first, { added }) => either(first, added, earlier), null),
    values: mergeTables(
      rows.map(({ values }) => values),
      joinCells,
    ),
    removed: rows.some(({ removed }) => removed),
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

type Cells = Row['values'];

/** Each cell in `cells` as `change` leaves it, less those it empties; `cells` itself when none changed. */
function mapCells(cells: Cells, change: (cell: Cell, name: string) => Cell): Cells {
  const changed = Object.entries(cells).map(([name, cell]) => [name, change(cell, name)] as const);
  if (changed.every(([name, cell]) => cell === cells[name])) return cells;
  return Object.fromEntries(changed.filter(([, cell]) => cell.length > 0));
}

/** `state` with each cell as `change` leaves it, given the cell in the same place in `other`. */
function mapState(state: State, other: State, change: (cell: Cell, theirs: Cell) => Cell): State {
  function mapBeside(cells: Cells, theirs: Cells | undefined): Cells {
    return mapCells(cells, (cell, name) => change(cell, entryAt(theirs, name) ?? []));
  }
  function mapRows([table, rows]: readonly [string, Table<Row>]) {
    const theirs = entryAt(other.tables, table);
    const mapped = Object.entries(rows).map(([key, row]) => {
      const values = mapBeside(row.values, entryAt(theirs, key)?.values);
      return [key, values === row.values ? row : { ...row, values }] as const;
    });
    return [table, Object.fromEntries(mapped)] as const;
  }
  return {
    ...state,
    values: mapBeside(state.values, other.values),
    tables: Object.fromEntries(Object.entries(state.tables).map(mapRows)),
    links: Object.fromEntries(
      Object.entries(state.links).map(([name, links]) => [
        name,
        mapBeside(links, entryAt(other.links, name)),
      ]),
    ),
  };
}

/**
 * Everything any of `states` holds, as one. It drops what a removal hides: a removal never clears,
 * so a copy that drops it early and one that drops it late end the same.
 */
function join(states: readonly State[]): State {
  const tables = mergeGroups(
    states.map((state) => state.tables),
    mergeRows,
  );
  const shown = mapTable(tables, (rows) => mapTable(rows, withoutHidden));
  const links = mergeGroups(
    states.map((state) => state.links),
    joinCells,
  );
  return {
    format: FORMAT,
    version: mergeVersions(states.map((state) => state.version)),
    tick: states.reduce((tick, state) => Math.max(tick, state.tick), 0),
    values: mergeTables(
      states.map((state) => state.values),
      joinCells,
    ),
    tables: shown,
    links: mapTable(links, (named) =>
      Object.fromEntries(Object.entries(named).filter(([key]) => isLinkLive(shown, key))),
    ),
  };
}

/** What two copies know, as one. Each drops the writes the other has heard and since replaced. */
export function mergeStates(a: State, b: State): State {
  function less(mine: State, other: State): State {
    return mapState(mine, other, (cell, theirs) => notReplacedBy(cell, other.version, theirs));
  }
  return join([less(a, b), less(b, a)]);
}

/** `state` once `changes` have been made to it. It must have heard all that each says it saw. */
export function applyChanges(state: State, changes: readonly Change[]): State {
  const byKey = new Map(changes.map((change) => [changeKey(change.at), change]));
  const joined = join([state, ...changes.flatMap(statesOf)]);
  return mapState(joined, EMPTY_STATE, (cell) => replacedIn(cell, byKey));
}

/** The cells of `state` that `write` writes over. */
function cellsUnder(state: State, write: Write): readonly Cell[] {
  function named(cells: Cells | undefined, names: readonly string[]): readonly Cell[] {
    return names.flatMap((name) => {
      const cell = entryAt(cells, name);
      return cell === undefined ? [] : [cell];
    });
  }
  switch (write.kind) {
    case 'setValues':
      return named(state.values, Object.keys(write.values));
    case 'setRow':
      return named(
        entryAt(entryAt(state.tables, write.table), rowKey(write.id))?.values,
        Object.keys(write.values),
      );
    case 'setLink':
      return named(entryAt(state.links, write.link), [linkKey(write.from, write.to)]);
    case 'addRow':
    case 'removeRow':
      return [];
  }
}

/** What `writes` replace when `phone` makes them to `state`. */
export function sawBy(state: State, phone: string, writes: readonly Write[]): Version {
  return sawIn(
    writes.flatMap((write) => cellsUnder(state, write)),
    phone,
  );
}

function cellsOf(values: Readonly<Record<string, unknown>>, at: Stamp): Row['values'] {
  return Object.fromEntries(Object.entries(values).map(([name, value]) => [name, [{ value, at }]]));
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
        links: { [write.link]: { [linkKey(write.from, write.to)]: [{ value: write.value, at }] } },
      };
  }
}

/** A state for each write of `change`, which says only what it wrote. */
function statesOf({ at, writes }: Change): readonly State[] {
  return writes.map((write, index) => ({
    ...EMPTY_STATE,
    version: { [at.phone]: at.seq },
    tick: at.tick,
    ...stateOfWrite(write, stampOf(at, index)),
  }));
}
