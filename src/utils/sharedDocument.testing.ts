import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  type MergeSubject,
  type Recorded,
  type World,
  changedBy,
  heardBy,
  shownOf,
  shuffled,
  simulatePhones,
  stored,
} from './_shared-document/phones.testing';
import {
  competingIn,
  plainCompeting,
  plainDocument,
  saidBy,
} from './_shared-document/plainDocument.testing';
import { type Plan, type Step, at, junks, plans, spoiled } from './_shared-document/plans.testing';
import { racesIn, racesPossible } from './_shared-document/races.testing';
import {
  type SharedCopy,
  type SyncMessage,
  type Version,
  compact,
  emptyCopy,
  messageFor,
  missing,
  readCopy,
  receive,
  versionOf,
} from './sharedDocument';

// Tests that whatever is built on a shared document still merges. `describeMerging` takes one way
// to make each kind of edit. It plays them on phones that go offline, reload and sync over a faulty
// network, and checks every promise sharedDocument.readme.md makes.

export type { Draw, MergeSubject, Settled } from './_shared-document/phones.testing';

/** Checks each rule, and names the one that's broken. */
function checkRules<T>(rules: Readonly<Record<string, (value: T) => void>>, value: T): void {
  Object.entries(rules).forEach(([rule, check]) => {
    try {
      check(value);
    } catch (error) {
      throw new Error(`This rule is broken: ${rule}`, { cause: error });
    }
  });
}

function rowIds(copy: SharedCopy, table: string): readonly string[] {
  return readCopy(copy)
    .rows(table)
    .map(({ id }) => id);
}

/** The whole state, as a copy that dropped its log sends it. */
function whole(copy: SharedCopy): SyncMessage {
  return messageFor(compact(copy), {});
}

function checkMergeLaws(a: SharedCopy, b: SharedCopy, c: SharedCopy): void {
  const ab = receive(a, whole(b));
  expect(ab.state).toEqual(receive(b, whole(a)).state);
  expect(receive(ab, whole(c)).state).toEqual(receive(a, whole(receive(b, whole(c)))).state);
  expect(receive(ab, whole(b)).state).toEqual(ab.state);
}

/** Each change a copy at `theirs` lacks of those one at `version` holds, as its phone and number. */
function lacked(version: Version, theirs: Version): readonly string[] {
  return missing(version, theirs).flatMap(({ phone, after, upTo }) =>
    Array.from({ length: upTo - after }, (_, n) => `${phone} ${String(after + n + 1)}`),
  );
}

function checkSends(from: SharedCopy, to: SharedCopy): void {
  const message = messageFor(from, versionOf(to));
  expect(receive(to, message).state).toEqual(receive(to, whole(from)).state);
  if (message.kind === 'whole') return;
  const sent = message.changes.map(({ at: { phone, seq } }) => `${phone} ${String(seq)}`);
  expect(sent.toSorted()).toStrictEqual(lacked(versionOf(from), versionOf(to)).toSorted());
}

function checkOrderKept(before: SharedCopy, after: SharedCopy): void {
  Object.keys(before.state.tables).forEach((table) => {
    const now = rowIds(after, table);
    const then = rowIds(before, table).filter((id) => now.includes(id));
    expect(now.filter((id) => then.includes(id))).toStrictEqual(then);
  });
}

function checkListedLast(
  before: SharedCopy,
  after: SharedCopy,
  { change }: Recorded<unknown, unknown>,
): void {
  change.writes.forEach((write) => {
    if (write.kind !== 'addRow') return;
    const now = rowIds(after, write.table);
    // Less any row the same change removed.
    const then = rowIds(before, write.table).filter((id) => now.includes(id));
    expect(now.slice(0, then.length)).toStrictEqual(then);
    expect(now).toContain(write.id);
  });
}

const FAULTS = [
  'a whole state sent',
  'changes delivered: twice',
  'changes delivered: cut',
  'changes delivered: shuffled',
  'two phones syncing with no server',
  'a phone passing on another phone’s change',
  'a reload',
  'a save lost',
];

const WAITING = 'a change waiting for one it replaces';

/**
 * What an empty copy takes of every change `room` made when some are lost and the rest arrive in
 * any order, as `seed` says; and whether one it could otherwise take waits for one it replaces.
 */
function takeSome(room: World<unknown, unknown>, seed: number) {
  const changes = shuffled(room.made, seed).map(({ change }) => change);
  const lost = changes.slice(0, seed % 3);
  const copy = receive(emptyCopy(), { kind: 'changes', changes: changes.slice(lost.length) });
  const version = versionOf(copy);
  const waits = changes
    .slice(lost.length)
    .some(({ at: { phone, seq } }) => seq === (version[phone] ?? 0) + 1);
  return { copy, waits, changes };
}

/** Each kind of edit, race and fault that fewer than 5% of `rooms` reached. */
function rareIn(
  rooms: readonly World<{ readonly kind: string }, unknown>[],
  kinds: readonly string[],
): readonly string[] {
  const reached = rooms.map((room, seed) => {
    const waits = takeSome(room, seed).waits ? [WAITING] : [];
    return new Set([...room.reached, ...racesIn(room), ...waits]);
  });
  const writes = rooms.flatMap(({ made }) => made.flatMap(({ change }) => change.writes));
  const wanted = new Set([
    ...kinds.map((kind) => `an edit of kind ${kind}`),
    ...racesPossible(writes),
    ...FAULTS,
    WAITING,
  ]);
  return [...wanted].filter(
    (what) => reached.filter((each) => each.has(what)).length < rooms.length / 20,
  );
}

/**
 * Tests that `subject`'s edits merge: every promise a shared document makes, `subject`'s own rules,
 * and that the edits it makes do race.
 */
export function describeMerging<Edit extends { readonly kind: string }, Shown>(
  name: string,
  subject: MergeSubject<Edit, Shown>,
): void {
  type Room = World<Edit, Shown>;
  const { run, settle, settleAmongPhones, show } = simulatePhones(subject);

  /** Checks each run the phones could have, at its end, or after each step. */
  function checkEnd(check: (room: Room) => void): void {
    fc.assert(fc.property(plans, (plan: Plan) => check(run(plan))));
  }
  function checkSteps(check: (before: Room, after: Room, step: Step) => void): void {
    fc.assert(fc.property(plans, (plan: Plan) => void run(plan, check)));
  }

  function expectSame(copies: readonly SharedCopy[]): void {
    const first = at(copies, 0);
    copies.slice(1).forEach((copy) => {
      expect(copy.state).toEqual(first.state);
      expect(show(copy)).toStrictEqual(show(first));
    });
  }

  function checkPlain(before: Room, after: Room): void {
    changedBy(before, after).forEach((copy) => {
      expect(saidBy(copy)).toEqual(plainDocument(heardBy(copy, after)));
    });
  }

  function checkCompeting(before: Room, after: Room): void {
    changedBy(before, after).forEach((copy) => {
      const expected = plainCompeting(heardBy(copy, after));
      const held = competingIn(copy);
      held.forEach((writes, place) => expect(writes, place).toStrictEqual(expected.get(place)));
      // Only a removal hides a value, and `says what each phone’s edits come to` checks which it hides.
      const { tables } = copy.state;
      const anyRemoved = Object.values(tables).some((rows) =>
        Object.values(rows).some(({ removed }) => removed),
      );
      if (!anyRemoved) expect(held.size).toBe(expected.size);
    });
  }

  function checkAllSends({ copies }: Room): void {
    copies.forEach((from) => copies.forEach((to) => checkSends(from, to)));
  }

  function checkSome(room: Room, seed: number): void {
    const { copy, changes } = takeSome(room, seed);
    const nothing = { ...room, copies: [] };
    checkPlain(nothing, { ...room, copies: [copy] });
    checkCompeting(nothing, { ...room, copies: [copy] });
    const rest = receive(copy, { kind: 'changes', changes });
    expect(rest.state).toEqual(receive(emptyCopy(), { kind: 'changes', changes }).state);
    expect(heardBy(rest, room)).toHaveLength(room.made.length);
  }

  function checkAllOrdersKept(before: Room, after: Room, { kind }: Step): void {
    // A phone that lost its saves shows an older room, which nothing can prevent.
    if (kind === 'reload') return;
    before.copies.forEach((copy, index) => checkOrderKept(copy, at(after.copies, index)));
  }

  function checkAlways(before: Room, after: Room): void {
    changedBy(before, after).forEach((copy) => checkRules(subject.always, show(copy)));
  }

  function checkSettled(room: Room): void {
    const end = settle(room);
    const server = at(end.copies, 0);
    const made = heardBy(server, end);
    checkRules(subject.settled, {
      shown: show(server),
      made,
      shownOf: (writes) => shownOf(made.filter(({ edit }) => writes(edit)))?.edit,
    });
  }

  function checkSpoiled(plan: Plan, drawn: Parameters<typeof spoiled>[1]): void {
    const changes = run(plan).made.map(({ change }, index) => spoiled(change, drawn, index));
    const copy = receive(emptyCopy(), { kind: 'changes', changes });
    checkRules(subject.always, show(copy));
    expect(show(stored(copy))).toStrictEqual(show(copy));
  }

  // Each test replays 100 runs or more, which takes seconds on a busy machine. A soak takes two
  // minutes, as docs/engineering/testing/property-testing.md says.
  describe(`merging ${name}`, { timeout: 180_000 }, () => {
    it('shows the same on every copy once each has synced through the server', () => {
      checkEnd((room) => expectSame(settle(room).copies));
    });

    it('shows the same on every phone once they have synced with each other, with no server', () => {
      checkEnd((room) => expectSame(settleAmongPhones(room).copies.slice(1)));
    });

    it('says what each phone’s edits come to, worked out from what each had heard', () => {
      checkSteps(checkPlain);
    });

    it('holds exactly the writes no phone had heard and replaced', () => {
      checkSteps(checkCompeting);
    });

    it('merges whole copies to the same in any order and grouping, and twice changes nothing', () => {
      checkEnd(({ copies }) => checkMergeLaws(at(copies, 1), at(copies, 2), at(copies, 3)));
    });

    it('sends another copy exactly the changes it lacks, which give what a whole merge gives', () => {
      checkEnd(checkAllSends);
    });

    it('takes what it can of changes that arrive in any order with some lost, and the rest later', () => {
      fc.assert(fc.property(plans, fc.nat(), (plan, seed) => checkSome(run(plan), seed)));
    });

    it('never changes the order of two rows a copy already lists', () => {
      checkSteps(checkAllOrdersKept);
    });

    it('lists a new row after every row its phone listed', () => {
      checkSteps((before, after) => {
        const made = after.made[before.made.length];
        if (made === undefined) return;
        checkListedLast(at(before.copies, made.by), at(after.copies, made.by), made);
      });
    });

    it('keeps every `always` rule on every copy, at every step', () => {
      checkSteps(checkAlways);
    });

    it('keeps every `settled` rule once every copy has heard every edit', () => {
      checkEnd(checkSettled);
    });

    it('keeps every `always` rule, and never throws, whatever a broken phone writes', () => {
      fc.assert(fc.property(plans, junks, checkSpoiled));
    });

    // A race the edits never get into is one no test above checks, and each still passes. One seed
    // gives the same runs each time, so this fails only when the edits or the kit change.
    it('makes every kind of edit, race and fault in at least 5% of runs', () => {
      // oxlint-disable-next-line property/no-random -- measures how often runs reach a race, which no single input can. Its seed is fixed.
      const rooms = fc.sample(plans, { numRuns: 500, seed: 1 }).map((plan) => run(plan));

      expect(rareIn(rooms, Object.keys(subject.edits))).toStrictEqual([]);
    });
  });
}
