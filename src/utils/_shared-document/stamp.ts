import { z } from 'zod';

// When a write was made, and which of two writes wins. Everything else that merges is built on
// `later` and `earlier`.

// Letters, digits, `_` and `-`, and never `__proto__`, which a record can't hold as a key.
export const phoneIdSchema = z.string().regex(/^[A-Za-z0-9][\w-]{0,63}$/);

/**
 * Which change a write came in: one more than the highest tick its phone had made or read, the
 * phone, and which of the phone's changes it is. Phone and `seq` name the change.
 */
export const changeStampSchema = z
  .strictObject({ tick: z.int().min(1), phone: phoneIdSchema, seq: z.int().min(1) })
  .readonly();
export type ChangeStamp = z.infer<typeof changeStampSchema>;

const { tick, phone, seq } = changeStampSchema.unwrap().shape;
/**
 * A change's tick, phone and sequence number, then the write's place in the change, so no two
 * writes share a stamp. It's a list, not an object, since a document stores one with every value.
 */
export const stampSchema = z.tuple([tick, phone, seq, z.int().min(0)]).readonly();
export type Stamp = z.infer<typeof stampSchema>;

/** The stamp of the write at `index` in the change stamped `at`. */
export function stampOf(at: ChangeStamp, index: number): Stamp {
  return [at.tick, at.phone, at.seq, index];
}

/** The change a write came in, by its phone and which of the phone's changes it is. */
export function changeOf([, phone, seq]: Stamp): Pick<ChangeStamp, 'phone' | 'seq'> {
  return { phone, seq };
}

export type Stamped = { readonly at: Stamp };

/**
 * Which write a stamp is of: its phone, which of the phone's changes, and its place in that. Never
 * the tick, which a broken phone may set to anything. The tick only says which write shows.
 */
export function writeKey([, phone, seq, write]: Stamp): string {
  return `${phone} ${String(seq)} ${String(write)}`;
}

/** Above 0 when `a` is the later of two writes by one phone, below 0 when the earlier. */
export function compareOwn([, , seqA, writeA]: Stamp, [, , seqB, writeB]: Stamp): number {
  return seqA === seqB ? writeA - writeB : seqA - seqB;
}

/** Above 0 when `a` was made after `b`, below 0 when before, and 0 for one write. */
export function compareStamps(a: Stamp, b: Stamp): number {
  const [tickA, phoneA, seqA, writeA] = a;
  const [tickB, phoneB, seqB, writeB] = b;
  if (tickA !== tickB) return tickA - tickB;
  if (phoneA !== phoneB) return phoneA > phoneB ? 1 : -1;
  return seqA === seqB ? writeA - writeB : seqA - seqB;
}

/** `value` as JSON with each object's keys sorted, so storage that reorders keys changes nothing. */
function sortedJson(value: unknown): string {
  return JSON.stringify(value, (_, part: unknown) =>
    typeof part === 'object' && part !== null && !Array.isArray(part)
      ? Object.fromEntries(Object.entries(part).toSorted(([a], [b]) => (a < b ? -1 : 1)))
      : part,
  );
}

/**
 * The later of two writes. Two different writes share a stamp only when a phone's id was reused;
 * the larger then wins, so merging still gives one answer in either order.
 */
export function later<T extends Stamped>(a: T, b: T): T {
  const order = compareStamps(a.at, b.at);
  if (order !== 0) return order > 0 ? a : b;
  return sortedJson(a) >= sortedJson(b) ? a : b;
}

/** The earlier of two writes. */
export function earlier<T extends Stamped>(a: T, b: T): T {
  return later(a, b) === a ? b : a;
}
