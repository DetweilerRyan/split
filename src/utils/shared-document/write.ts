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

/** How many steps a path may take from the document to a part. */
export const DEEPEST_PATH = 12;

/** The name of a record's part. `__proto__` isn't one, as a record can't hold it. */
export const nameSchema = z.string().regex(/^[a-z][A-Za-z0-9]{0,39}$/);
/** The key of an entry in a list, a set or a map, made where it's added. Any text, so `constructor` is one. */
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
 * `value` as JSON text, with a date or a time as `encoded` writes it. Null when JSON can't hold it,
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
 * A value as a copy holds it. It reads one as it was stored or sent too, and makes each date or
 * time in it the object it is: only once its depth is checked, so a deep one can't run out of
 * stack. Its size is that of what's stored.
 */
export const valueSchema = z
  .unknown()
  .refine((value) => {
    const json = jsonOf(value);
    return json !== null && json.length <= LONGEST_VALUE && depthOf(json) <= DEEPEST_VALUE;
  })
  .transform(decoded);

/** One step from a part to a part inside it: a record's part by name, or an entry by its key, in a list of one. */
const stepSchema = z.union([nameSchema, z.tuple([idSchema]).readonly()]);
export type Step = z.infer<typeof stepSchema>;

/** Where a part is, from the document down: no steps for the document itself. */
const pathSchema = z.array(stepSchema).max(DEEPEST_PATH).readonly();
export type Path = z.infer<typeof pathSchema>;

/** A path that ends at an entry. */
const entryPathSchema = pathSchema.refine((path) => Array.isArray(path.at(-1)));

const writeSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('set'), path: pathSchema, value: valueSchema }).readonly(),
  z
    .strictObject({
      kind: z.literal('add'),
      path: entryPathSchema,
      /**
       * In a list, the entry this one is put after, or null for none. Those put after the same one
       * list by stamp, so this says where it goes only among them. Left out elsewhere, and for
       * one that has a place.
       */
      after: idSchema.nullable().optional(),
    })
    .readonly(),
  z.strictObject({ kind: z.literal('remove'), path: entryPathSchema }).readonly(),
]);
/**
 * One thing a phone does to the document:
 *
 * - **`set`** writes the value at a path.
 * - **`add`** puts an entry in a list, a set or a map. It replaces what its phone had heard of the
 *   entry, so one that was removed starts again.
 * - **`remove`** takes an entry out. It replaces what its phone had heard of the entry and of all
 *   inside it, and nothing else: what another phone wrote there without hearing it stays.
 */
export type Write = z.infer<typeof writeSchema>;

export const changeSchema = z
  .strictObject({
    at: changeStampSchema,
    /**
     * What these writes replace: for each other phone whose writes they're made over, how many of
     * that phone's changes the writer had heard. A copy takes the change once it has heard them too.
     */
    saw: versionSchema.refine((saw) => Object.keys(saw).length <= MOST_SEEN),
    writes: z.array(writeSchema).min(1).max(MOST_WRITES).readonly(),
  })
  .readonly();
/** Writes one phone made together. Every copy takes all of them or none. */
export type Change = z.infer<typeof changeSchema>;
