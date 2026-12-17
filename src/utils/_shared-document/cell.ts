import { z } from 'zod';

import {
  type ChangeStamp,
  type Stamped,
  changeOf,
  compareStamps,
  later,
  stampSchema,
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

function isSame(a: Stamped, b: Stamped): boolean {
  return compareStamps(a.at, b.at) === 0;
}

/** Those of `cell`'s writes that `keeps` keeps; `cell` itself when that's all of them. */
export function filterCell(cell: Cell, keeps: (written: Written) => boolean): Cell {
  return cell.every(keeps) ? cell : cell.filter(keeps);
}

/**
 * Every write in either cell. Two different writes share a stamp only when a phone's id was reused:
 * `later` then picks one, the same on every copy.
 */
export function joinCells(a: Cell, b: Cell): Cell {
  const joined = a.map((mine) => {
    const twin = b.find((theirs) => isSame(mine, theirs));
    return twin === undefined ? mine : later(mine, twin);
  });
  const added = b.filter((theirs) => !a.some((mine) => isSame(mine, theirs)));
  return [...joined, ...added].toSorted((x, y) => compareStamps(x.at, y.at));
}

/**
 * Those of `mine` that a copy at version `theirs`, whose own cell is `other`, hasn't replaced. A
 * copy that has heard a write and no longer holds it has replaced it.
 */
export function notReplacedBy(mine: Cell, theirs: Version, other: Cell): Cell {
  return filterCell(
    mine,
    (written) => !hasHeard(theirs, written) || other.some((each) => isSame(each, written)),
  );
}

/** A change's stamp, and what it says it replaces, as `write.ts` describes. */
export type Replacing = { readonly at: ChangeStamp; readonly saw: Version };

/**
 * `cell` once each change in `changes` has replaced what it saw. `cell` holds what they wrote here
 * too. A phone has always seen its own earlier writes.
 */
export function replacedIn(cell: Cell, changes: ReadonlyMap<string, Replacing>): Cell {
  return filterCell(
    cell,
    (written) =>
      !cell.some((other) => {
        const made = changeOf(other.at);
        if (made.phone === changeOf(written.at).phone) {
          return compareStamps(other.at, written.at) > 0;
        }
        const change = changes.get(changeKey(made));
        return change !== undefined && hasHeard(change.saw, written);
      }),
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
