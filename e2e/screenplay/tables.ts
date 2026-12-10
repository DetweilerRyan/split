/** A row of a scenario's data table, by its column names, as `hashes()` gives it. */
export type TableRow = Readonly<Record<string, string>>;

/** The value in `row`'s `column`, which every row of the `table` table must have. */
export function cell(row: TableRow, column: string, table: string): string {
  const value = row[column];
  if (value === undefined) throw new Error(`The ${table} table needs a "${column}" column.`);
  return value;
}
