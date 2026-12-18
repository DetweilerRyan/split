import { z } from 'zod';

import {
  type ChangeStamp,
  type Stamp,
  type Stamped,
  changeOf,
  compareOwn,
  compareStamps,
  later,
  stampSchema,
  writeKey,
} from './stamp';
import { type Version, heldFrom } from './version';
import { MOST_SEEN, valueSchema } from './write';

// One value of a document, as every write of it that no other has replaced. Usually that's one
// write. Writes made at once, by phones that hadn't heard each other, all stay until a phone that
// has heard them writes again. Nothing outside _shared-document/ sees more than one: `shownIn`
// picks it.

const writtenSchema = z.strictObject({ value: valueSchema, at: stampSchema }).readonly();
/** A value as one phone wrote it, and when. */
type Written = z.infer<typeof writtenSchema>;

export const cellSchema = z.array(writtenSchema).min(1).readonly();
/** The writes of one value that none has replaced, the earliest first. */
export type Cell = z.infer<typeof cellSchema>;

/** The value a cell shows: its latest write's. Every copy that holds the same writes picks it. */
export function shownIn(cell: Cell): unknown {
  return cell.reduce(later).value;
}

/** Whether a copy at `version` has heard the change `at` came in. */
export function hasHeard(version: Version, { at }: Stamped): boolean {
  const { phone, seq } = changeOf(at);
  return heldFrom(version, phone) >= seq;
}

/** Those of `cell`'s writes that `keeps` keeps; `cell` itself when that's all of them. */
function filterCell(cell: Cell, keeps: (written: Written) => boolean): Cell {
  return cell.every(keeps) ? cell : cell.filter(keeps);
}

/**
 * Every write in any of `cells`, the earliest first. Copies hold one write under two forms only
 * when a phone's id was reused, or a phone is broken: `later` then picks one, the same on every
 * copy. It reads each write once, so a thousand cells cost no more than their writes.
 */
export function joinCells(cells: readonly Cell[]): Cell {
  const joined = new Map<string, Written>();
  for (const written of cells.flat()) {
    const key = writeKey(written.at);
    const known = joined.get(key);
    joined.set(key, known === undefined ? written : later(known, written));
  }
  return [...joined.values()].toSorted((x, y) => compareStamps(x.at, y.at));
}

/**
 * Those of `mine` that a copy at version `theirs`, whose own cell is `other`, hasn't replaced. A
 * copy that has heard a write and no longer holds it has replaced it.
 */
export function notReplacedBy(mine: Cell, theirs: Version, other: Cell): Cell {
  const held = new Set(other.map(({ at }) => writeKey(at)));
  return filterCell(
    mine,
    (written) => !hasHeard(theirs, written) || held.has(writeKey(written.at)),
  );
}

/** A change's stamp, and what it says it replaces, as `write.ts` describes. */
export type Replacing = { readonly at: ChangeStamp; readonly saw: Version };

/** For each phone with a write in `cell`, its latest there, by the phone's own count. */
function latestByPhone(cell: Cell): ReadonlyMap<string, Stamp> {
  const latest = new Map<string, Stamp>();
  for (const { at } of cell) {
    const { phone } = changeOf(at);
    const known = latest.get(phone);
    if (known === undefined || compareOwn(at, known) > 0) latest.set(phone, at);
  }
  return latest;
}

/** For each phone, how many of its changes some change of `changes` that wrote `cell` had seen. */
function seenBy(cell: Cell, changes: ReadonlyMap<string, Replacing>): Version {
  const seen = new Map<string, number>();
  for (const { at } of cell) {
    // What a change saw of its own phone is all earlier than the change, or it wasn't taken.
    const saw = Object.entries(changes.get(changeKey(changeOf(at)))?.saw ?? {});
    for (const [phone, upTo] of saw) seen.set(phone, Math.max(upTo, seen.get(phone) ?? 0));
  }
  return Object.fromEntries(seen);
}

/**
 * `cell` once each change in `changes` has replaced what it saw. `cell` holds what they wrote here
 * too. A phone's write also replaces every earlier one of its own, so a cell keeps one for each
 * phone. It reads each write once, however many there are.
 */
export function replacedIn(cell: Cell, changes: ReadonlyMap<string, Replacing>): Cell {
  const latest = latestByPhone(cell);
  const seen = seenBy(cell, changes);
  return filterCell(
    cell,
    (written) => latest.get(changeOf(written.at).phone) === written.at && !hasHeard(seen, written),
  );
}

/**
 * Whether `writes` are ones a copy at `version` and `tick` could hold together, as a cell: one for
 * each phone, the earliest first, each from a change the copy has heard, none stamped past its
 * tick. A state with any other cell is refused. Merging needs the first three to give one answer in
 * any order. The tick is checked because no copy holds a write past its own.
 */
export function isCoherent(writes: readonly Stamped[], version: Version, tick: number): boolean {
  const phones = new Set(writes.map(({ at }) => changeOf(at).phone));
  return (
    phones.size === writes.length &&
    writes.every((written, index) => {
      const before = writes[index - 1];
      const inOrder = before === undefined || compareStamps(before.at, written.at) < 0;
      return inOrder && hasHeard(version, written) && written.at[0] <= tick;
    })
  );
}

export function changeKey({ phone, seq }: Pick<ChangeStamp, 'phone' | 'seq'>): string {
  return `${phone} ${String(seq)}`;
}

/**
 * What a change of `phone`'s that writes over `cells` replaces: for each other phone with a write
 * there, how many of its changes this one had heard. Where more than `MOST_SEEN` phones have one, it
 * names those that wrote last, and the next write replaces more. Saying too little is always safe:
 * what's left stays beside the new write.
 */
export function sawIn(cells: readonly Cell[], phone: string): Version {
  const saw = new Map<string, number>();
  const latestFirst = cells.flat().toSorted((a, b) => compareStamps(b.at, a.at));
  for (const { at } of latestFirst) {
    const made = changeOf(at);
    if (made.phone === phone || (!saw.has(made.phone) && saw.size === MOST_SEEN)) continue;
    saw.set(made.phone, Math.max(made.seq, saw.get(made.phone) ?? 0));
  }
  return Object.fromEntries(saw);
}
