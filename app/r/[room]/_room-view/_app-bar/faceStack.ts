// Which faces Share shows, and how the stack it draws moves as people join and leave. The faces are
// the other people online in the room, in the order they arrived. The room keeps no record of
// anyone who has left, so nobody shows offline (#316).

/** Someone else online in the room, as Share shows them. */
export type Other = { readonly id: string; readonly name: string };

/** How many faces Share shows before it counts the rest in a `+N` bubble. */
export const faceCap = 3;

/** The faces Share shows, the first `faceCap` people in the order given, and how many more there are. */
export function shareFaces(others: readonly Other[]): {
  readonly faces: readonly Other[];
  readonly more: number;
} {
  return { faces: others.slice(0, faceCap), more: Math.max(0, others.length - faceCap) };
}

/**
 * A circle in the stack: a face, keyed `face:` and the person's id, or the `+N` bubble, keyed
 * `more`, after the last face. The prefix keeps a person whose id is `more` apart from the bubble.
 */
export type StackSpot = {
  readonly key: string;
  /** A face's initial, or the bubble's `+N`. */
  readonly label: string;
  readonly kind: 'face' | 'more';
  /** Its place in the stack, from 0 at the left; the bubble's is the face cap. */
  readonly slot: number;
};

/** A circle the stack draws: one that's there, one animating in, or one animating out. */
export type StackEntry = StackSpot & { readonly phase: 'shown' | 'joining' | 'leaving' };

/** The letter a face shows: the first of the name, upper-cased, or `?` for a blank name. */
function initialOf(name: string) {
  const first = Array.from(name.trim())[0];
  return first === undefined ? '?' : first.toUpperCase();
}

/** The circles Share's stack should end up showing for `others`. */
export function stackSpots(others: readonly Other[]): readonly StackSpot[] {
  const { faces, more } = shareFaces(others);
  const spots: StackSpot[] = faces.map((other, slot) => ({
    key: `face:${other.id}`,
    label: initialOf(other.name),
    kind: 'face',
    slot,
  }));
  if (more > 0) spots.push({ key: 'more', label: `+${more}`, kind: 'more', slot: faceCap });
  return spots;
}

/** The stack as it first draws: every circle there, with nothing animating. */
export function settledStack(spots: readonly StackSpot[]): readonly StackEntry[] {
  return spots.map((spot) => ({ ...spot, phase: 'shown' }));
}

/**
 * The stack drawn after the people change from `drawn` to `spots`. A circle that stays keeps its
 * phase, at its new slot; a new one joins; one no longer there leaves from the slot it had, and
 * stays drawn until `withoutLeft` removes it. Circles are in slot order, with one leaving before
 * one arriving at the same slot, so each draws over those to its left.
 */
export function restack(
  drawn: readonly StackEntry[],
  spots: readonly StackSpot[],
): readonly StackEntry[] {
  const kept = new Set(spots.map((spot) => spot.key));
  const leaving = drawn
    .filter((entry) => !kept.has(entry.key))
    .map((entry): StackEntry => ({ ...entry, phase: 'leaving' }));
  const staying = spots.map((spot): StackEntry => {
    const before = drawn.find((entry) => entry.key === spot.key);
    const phase = before === undefined || before.phase === 'leaving' ? 'joining' : before.phase;
    return { ...spot, phase };
  });
  return [...leaving, ...staying].toSorted((a, b) => a.slot - b.slot);
}

/** The stack once the circle keyed `key` has finished leaving. */
export function withoutLeft(drawn: readonly StackEntry[], key: string): readonly StackEntry[] {
  return drawn.filter((entry) => entry.key !== key || entry.phase !== 'leaving');
}
