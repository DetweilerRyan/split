import { z } from 'zod';

import { encoded } from './held';

// Which write is which, and which of two comes first in the one order every copy agrees on.
// Everything else that merges is built on `later` and `earlier`.

// Letters, digits, `_` and `-`, and never `__proto__`, which a record can't hold as a key.
export const phoneIdSchema = z.string().regex(/^[A-Za-z0-9][\w-]{0,63}$/);

/**
 * Which change a write came in: the phone, and which of the phone's changes it is. There's no
 * clock or counter shared between phones, which one broken phone could run to its end for all.
 */
export const changeStampSchema = z
  .strictObject({ phone: phoneIdSchema, seq: z.int().min(1) })
  .readonly();
export type ChangeStamp = z.infer<typeof changeStampSchema>;

const { phone, seq } = changeStampSchema.unwrap().shape;
/**
 * A change's phone and sequence number, then the write's place in the change, so no two writes
 * share a stamp. It's a list, not an object, since a document stores one with every value.
 */
export const stampSchema = z.tuple([phone, seq, z.int().min(0)]).readonly();
export type Stamp = z.infer<typeof stampSchema>;

/** The stamp of the write at `index` in the change stamped `at`. */
export function stampOf(at: ChangeStamp, index: number): Stamp {
  return [at.phone, at.seq, index];
}

/** The change a write came in, by its phone and which of the phone's changes it is. */
export function changeOf([phone, seq]: Stamp): ChangeStamp {
  return { phone, seq };
}

export type Stamped = { readonly at: Stamp };

/** Which write a stamp is of, as text: its phone, which of the phone's changes, and its place. */
export function writeKey([phone, seq, write]: Stamp): string {
  return `${phone} ${String(seq)} ${String(write)}`;
}

/** Above 0 when `a` is the later of two writes by one phone, below 0 when the earlier. */
export function compareOwn([, seqA, writeA]: Stamp, [, seqB, writeB]: Stamp): number {
  return seqA === seqB ? writeA - writeB : seqA - seqB;
}

/**
 * An order every copy puts stamps in: by phone, then as the phone made them. Above 0 when `a` comes
 * after `b`, and 0 for one write. Between phones it says nothing of which was made first. Nothing
 * here can: a write made after hearing another replaces it, and of writes made without hearing
 * each other, none was first.
 */
export function compareStamps(a: Stamp, b: Stamp): number {
  const [phoneA] = a;
  const [phoneB] = b;
  if (phoneA !== phoneB) return phoneA > phoneB ? 1 : -1;
  return compareOwn(a, b);
}

/** `value` as JSON with each object's keys sorted, so storage that reorders keys changes nothing. */
function sortedJson(value: unknown): string {
  // Encoded first: JSON would write a date as bare text, the same as that text written.
  return JSON.stringify(encoded(value), (_, part: unknown) =>
    typeof part === 'object' && part !== null && !Array.isArray(part)
      ? Object.fromEntries(Object.entries(part).toSorted(([a], [b]) => (a < b ? -1 : 1)))
      : part,
  );
}

/**
 * The one of two writes that comes later in every copy's order. Two different writes share a stamp
 * only when a phone's id was reused; the larger then wins, so merging still gives one answer in
 * either order.
 */
export function later<T extends Stamped>(a: T, b: T): T {
  const order = compareStamps(a.at, b.at);
  if (order !== 0) return order > 0 ? a : b;
  return sortedJson(a) >= sortedJson(b) ? a : b;
}

/** The one of two writes that comes earlier in every copy's order. */
export function earlier<T extends Stamped>(a: T, b: T): T {
  return later(a, b) === a ? b : a;
}
