import { z } from 'zod';

import { decoded, encoded } from './held';
import { changeStampSchema } from './stamp';
import { versionSchema } from './version';

// What a phone writes, and what travels between copies. Every copy, on any version of the app,
// must read these the same way, so a limit here never changes: sharedDocument.readme.md says how to
// add a kind of write.

const LONGEST_VALUE = 10_000;
const LONGEST_ID = 200;
const MOST_WRITES = 5_000;
/** How deep a value's lists and objects may nest. Deeper, and merging could run out of stack. */
const DEEPEST_VALUE = 32;
/** The most other phones whose writes one change says it replaces. */
export const MOST_SEEN = 64;

/** The name of a value, table, field or link. `__proto__` isn't one, as a record can't hold it. */
export const nameSchema = z.string().regex(/^[a-z][A-Za-z0-9]{0,39}$/);
/** A row's id, made once, where the row is added. Any text, so `constructor` is one. */
export const idSchema = z.string().min(1).max(LONGEST_ID);

/** How deep the lists and objects of `json` nest: 0 for text or a number. */
function depthOf(json: string): number {
  let [depth, deepest, inText, escaped] = [0, 0, false, false];
  for (const char of json) {
    if (inText) {
      inText = escaped || char !== '"';
      escaped = !escaped && char === '\\';
    } else if (char === '"') inText = true;
    else if (char === '[' || char === '{') deepest = Math.max(deepest, (depth += 1));
    else if (char === ']' || char === '}') depth -= 1;
  }
  return deepest;
}

/**
 * `value` as JSON text, with a date or a URL as `encoded` writes it. Null when JSON can't hold it,
 * as with `undefined` or a `bigint`, or when it nests too deep to go through.
 */
function jsonOf(value: unknown): string | null {
  try {
    // `stringify` gives undefined for a value it leaves out, whatever its type says.
    const json: unknown = JSON.stringify(encoded(value));
    return typeof json === 'string' ? json : null;
  } catch {
    return null;
  }
}

/**
 * A value as a copy holds it. It reads one as it was stored or sent too, and makes each date, time
 * or URL in it the object it is: only once its depth is checked, so a deep one can't run out of
 * stack. Its size is that of what's stored.
 */
export const valueSchema = z
  .unknown()
  .refine((value) => {
    const json = jsonOf(value);
    return json !== null && json.length <= LONGEST_VALUE && depthOf(json) <= DEEPEST_VALUE;
  })
  .transform(decoded);
export const valuesSchema = z.record(nameSchema, valueSchema).readonly();

const rowRefSchema = z.strictObject({ table: nameSchema, id: idSchema }).readonly();
/** A row, by its table and its id there. */
export type RowRef = z.infer<typeof rowRefSchema>;

const addRowShape = {
  kind: z.literal('addRow'),
  ...rowRefSchema.unwrap().shape,
  /** What the row keeps as it was first added, such as a person's colour. */
  given: valuesSchema,
  /** The row's values, which `setRow` changes. */
  values: valuesSchema,
};
const plainWrites = [
  z.strictObject({ kind: z.literal('setValues'), values: valuesSchema }).readonly(),
  z
    .strictObject({
      kind: z.literal('setRow'),
      ...rowRefSchema.unwrap().shape,
      values: valuesSchema,
    })
    .readonly(),
  z.strictObject({ kind: z.literal('removeRow'), ...rowRefSchema.unwrap().shape }).readonly(),
  z
    .strictObject({
      kind: z.literal('setLink'),
      link: nameSchema,
      from: rowRefSchema,
      to: rowRefSchema,
      value: valueSchema,
    })
    .readonly(),
] as const;

const writeSchema = z.discriminatedUnion('kind', [
  z.strictObject(addRowShape).readonly(),
  ...plainWrites,
]);
/**
 * One thing a phone does to the document:
 *
 * - **`setValues`** sets some of the document's own values.
 * - **`addRow`** adds a row at the end of its table's list.
 * - **`setRow`** sets some of a row's values.
 * - **`removeRow`** removes a row for good, with every link to it.
 * - **`setLink`** sets the value of a link between two rows, such as whether a person claims an item.
 */
export type Write = z.infer<typeof writeSchema>;

const placedWriteSchema = z.discriminatedUnion('kind', [
  z.strictObject({ ...addRowShape, after: idSchema.nullable() }).readonly(),
  ...plainWrites,
]);
/** A write with the place of the row it adds: after the last row its phone listed. */
export type PlacedWrite = z.infer<typeof placedWriteSchema>;

export const changeSchema = z
  .strictObject({
    at: changeStampSchema,
    /**
     * What these writes replace: for each other phone whose writes they're made over, how many of
     * that phone's changes the writer had heard. A copy takes the change once it has heard them too.
     */
    saw: versionSchema.refine((saw) => Object.keys(saw).length <= MOST_SEEN),
    writes: z.array(placedWriteSchema).min(1).max(MOST_WRITES).readonly(),
  })
  .readonly();
/** Writes one phone made together. Every copy takes all of them or none. */
export type Change = z.infer<typeof changeSchema>;
