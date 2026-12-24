import { type Fault, type Plan, type Step, NAMES, PHONES, at } from './plans.testing';
import {
  type SharedCopy,
  type SyncMessage,
  type Version,
  compact,
  emptyCopy,
  loadCopy,
  storable,
  messageFor,
  receive,
  versionOf,
} from './sharedDocument';
import type { Change } from './write';

// Phones that edit one document offline, reload, and sync over a faulty network, as a plan says.

/** Draws what an edit is about. An edit that has nothing to pick from isn't made. */
export type Draw<Shown> = {
  /** What the phone making the edit shows. */
  readonly shown: Shown;
  /** One of `options`, such as a row the phone shows, or a name. */
  readonly pick: <T>(options: readonly T[]) => T;
  /** A number no other edit in the run gets, for a new row's id. */
  readonly fresh: number;
};

/** An edit that was made, with what its phone showed just before. */
export type Made<Edit, Shown> = { readonly edit: Edit; readonly before: Shown };

/** The room every copy ends with once all have synced, and every edit that went into it. */
export type Settled<Edit, Shown> = {
  readonly shown: Shown;
  /** In the order the phones made them. Of edits made without hearing each other, none is last. */
  readonly made: readonly Made<Edit, Shown>[];
  /**
   * Of the edits `writes` takes, which must all write one same value, the one whose write shows:
   * one that no other of them replaced, having heard it. When several weren't, every copy picks
   * the same one. Undefined when it takes none.
   */
  readonly shownOf: (writes: (edit: Edit) => boolean) => Edit | undefined;
  /**
   * Of the edits `writes` takes, which must all write one same thing, those no other of them
   * replaced: more than one only when phones made them without hearing each other. For a rule
   * about a part that resolves such edits its own way, as a set does.
   */
  readonly unreplacedOf: (writes: (edit: Edit) => boolean) => readonly Edit[];
};

/** Those of `made`, all of which write one same thing, that no other of them replaced. */
export function unreplacedOf<Edit, Shown>(
  made: readonly Recorded<Edit, Shown>[],
): readonly Recorded<Edit, Shown>[] {
  return made.filter(
    ({ change: { at } }) =>
      !made.some(
        (other) =>
          other.change.at !== at &&
          (other.change.at.phone === at.phone
            ? other.change.at.seq > at.seq
            : (other.knew[at.phone] ?? 0) >= at.seq),
      ),
  );
}

/** Which of `made`, all of which write one same value, a document shows, as `Settled` says. */
export function shownOf<Edit, Shown>(
  made: readonly Recorded<Edit, Shown>[],
): Recorded<Edit, Shown> | undefined {
  // Last by phone id, which is how every copy picks among writes that none replaced.
  return unreplacedOf(made).toSorted((a, b) => (a.change.at.phone > b.change.at.phone ? -1 : 1))[0];
}

export type MergeSubject<Edit extends { readonly kind: string }, Shown> = {
  /** Makes an edit, or gives null when it isn't allowed. */
  readonly edit: (copy: SharedCopy, phone: string, edit: Edit) => SharedCopy | null;
  readonly show: (copy: SharedCopy) => Shown;
  /** What every copy has heard before the phones start, with a few rows, so edits often meet. */
  readonly opening: readonly Edit[];
  /** How to make each kind of edit. */
  readonly edits: {
    readonly [K in Edit['kind']]: (draw: Draw<Shown>) => Extract<Edit, { readonly kind: K }>;
  };
  /** What must hold of what any copy shows, at any moment, by name. */
  readonly always: Readonly<Record<string, (shown: Shown) => void>>;
  /** What must hold once every copy has heard every edit, by name. */
  readonly settled: Readonly<Record<string, (room: Settled<Edit, Shown>) => void>>;
  /**
   * That the subject's edits put a list's new entry after any it names, as only a subject that
   * writes with no description can. Every other must put each new entry last.
   */
  readonly placesAnywhere?: true;
};

/** An edit, the change it became, and what its phone knew and showed when it made it. */
export type Recorded<Edit, Shown> = Made<Edit, Shown> & {
  /** The copy that made it. */
  readonly by: number;
  readonly change: Change;
  readonly knew: Version;
};

export type World<Edit, Shown> = {
  readonly copies: readonly SharedCopy[];
  /** Each copy as it was saved after each step that changed it. */
  readonly saves: readonly (readonly SharedCopy[])[];
  readonly writers: readonly string[];
  readonly made: readonly Recorded<Edit, Shown>[];
  /** What the run reached: kinds of edit made, network faults, sync patterns. */
  readonly reached: readonly string[];
};

/** The copies `after` has that `before` doesn't: those a step changed. */
export function changedBy<Edit, Shown>(
  before: World<Edit, Shown>,
  after: World<Edit, Shown>,
): readonly SharedCopy[] {
  return after.copies.filter((copy) => !before.copies.includes(copy));
}

function replaced<T>(list: readonly T[], index: number, item: T): readonly T[] {
  return list.map((each, position) => (position === index ? item : each));
}

/** `copy` as a phone's storage gives it back. */
export function stored(copy: SharedCopy): SharedCopy {
  const loaded = loadCopy(JSON.parse(JSON.stringify(storable(copy))));
  if (loaded === null) throw new Error('The copy could not be loaded.');
  return loaded;
}

// oxlint-disable-next-line functional/no-classes -- `instanceof` tells an edit with nothing to pick from a bug in the test's own code.
class NothingToPick extends Error {
  override readonly name = 'NothingToPick';
}

function drawFrom(numbers: readonly number[]) {
  let next = 0;
  return function pick<T>(options: readonly T[]): T {
    const drawn = numbers[next % numbers.length] ?? 0;
    next += 1;
    if (options.length === 0) throw new NothingToPick();
    return at(options, drawn % options.length);
  };
}

export function shuffled<T>(list: readonly T[], seed: number): readonly T[] {
  return list
    .map((item, index) => ({ item, key: (Math.imul(index + 1, 2_654_435_761) ^ seed) >>> 0 }))
    .toSorted((a, b) => a.key - b.key)
    .map(({ item }) => item);
}

/** What arrives of `message` over a network that fails as `fault` says. */
function deliveries(message: SyncMessage, fault: Fault, seed: number): readonly SyncMessage[] {
  if (fault === 'twice') return [message, message];
  if (message.kind === 'whole') return fault === 'cut' ? [] : [message];
  if (fault === 'none') return [message];
  const { changes } = message;
  const arrived = fault === 'cut' ? changes.slice(0, changes.length / 2) : shuffled(changes, seed);
  return [{ kind: 'changes', changes: arrived }];
}

function faultsIn(
  message: SyncMessage,
  { fault, to, from }: Extract<Step, { readonly kind: 'sync' }>,
) {
  if (message.kind === 'whole') return ['a whole state sent'];
  if (message.changes.length < 2) return [];
  const others = message.changes.some(({ at: made }) => !made.phone.startsWith(at(NAMES, from)));
  return [
    ...(fault === 'none' ? [] : [`changes delivered: ${fault}`]),
    ...(from > 0 && to > 0 ? ['two phones syncing with no server'] : []),
    ...(from > 0 && others ? ['a phone passing on another phone’s change'] : []),
  ];
}

/** `room` once the copy at `index` has become `copy`, and been saved. */
function withCopy<Edit, Shown>(
  room: World<Edit, Shown>,
  index: number,
  copy: SharedCopy,
): World<Edit, Shown> {
  const saved = stored(copy);
  return {
    ...room,
    copies: replaced(room.copies, index, saved),
    saves: replaced(room.saves, index, [...at(room.saves, index), saved]),
  };
}

/** `room` once copy `to` has asked copy `from` for what it lacks. */
function sync<Edit, Shown>(
  room: World<Edit, Shown>,
  step: Extract<Step, { readonly kind: 'sync' }>,
): World<Edit, Shown> {
  const to = at(room.copies, step.to);
  const message = messageFor(at(room.copies, step.from), versionOf(to));
  const after = deliveries(message, step.fault, step.seed).reduce(receive, to);
  return {
    ...withCopy(room, step.to, after),
    reached: [...room.reached, ...faultsIn(message, step)],
  };
}

function reload<Edit, Shown>(
  room: World<Edit, Shown>,
  { phone, lost }: Extract<Step, { readonly kind: 'reload' }>,
): World<Edit, Shown> {
  const saves = at(room.saves, phone);
  const kept = saves.slice(0, Math.max(1, saves.length - lost));
  const writer = `${at(NAMES, phone)}-${String(room.reached.length)}-${String(saves.length)}`;
  return {
    ...room,
    copies: replaced(room.copies, phone, at(kept, kept.length - 1)),
    saves: replaced(room.saves, phone, kept),
    writers: replaced(room.writers, phone, writer),
    reached: [...room.reached, kept.length < saves.length ? 'a save lost' : 'a reload'],
  };
}

/** The edits a copy has heard, in the order they were made. One lost with a phone's saves never happened. */
export function heardBy<Edit, Shown>(
  copy: SharedCopy,
  room: World<Edit, Shown>,
): readonly Recorded<Edit, Shown>[] {
  const version = versionOf(copy);
  return room.made.filter(({ change }) => (version[change.at.phone] ?? 0) >= change.at.seq);
}

/** How phones draw and make `subject`'s edits. */
function editorOf<Edit extends { readonly kind: string }, Shown>(
  subject: MergeSubject<Edit, Shown>,
) {
  type Room = World<Edit, Shown>;
  // oxlint-disable-next-line typescript/consistent-type-assertions -- `edits` has a key for each kind of edit and no other, which `Object.keys` can't say.
  const kinds = Object.keys(subject.edits).toSorted() as readonly Edit['kind'][];
  // A copy never changes, so what it shows is worked out once. Most steps change one copy of four.
  const shownBy = new WeakMap<SharedCopy, Shown>();
  function show(copy: SharedCopy): Shown {
    const known = shownBy.get(copy);
    if (known !== undefined) return known;
    const shown = subject.show(copy);
    shownBy.set(copy, shown);
    return shown;
  }

  function make(room: Room, index: number, edit: Edit): Room {
    const copy = at(room.copies, index);
    const after = subject.edit(copy, at(room.writers, index), edit);
    if (after === null) return room;
    return {
      ...withCopy(room, index, after),
      made: [
        ...room.made,
        {
          edit,
          before: show(copy),
          by: index,
          change: at(after.log, after.log.length - 1),
          knew: versionOf(copy),
        },
      ],
      reached: [...room.reached, `an edit of kind ${edit.kind}`],
    };
  }

  function drawn(room: Room, step: Extract<Step, { readonly kind: 'edit' }>): Edit | null {
    const shown = show(at(room.copies, step.phone));
    const kind = at(kinds, step.which % kinds.length);
    try {
      return subject.edits[kind]({
        shown,
        pick: drawFrom(step.picks),
        fresh: room.made.length + 1,
      });
    } catch (error) {
      if (error instanceof NothingToPick) return null;
      throw error;
    }
  }

  return { show, make, drawn };
}

/** Phones that make `subject`'s edits, and sync. */
export function simulatePhones<Edit extends { readonly kind: string }, Shown>(
  subject: MergeSubject<Edit, Shown>,
) {
  type Room = World<Edit, Shown>;
  const { show, make, drawn } = editorOf(subject);

  function step(room: Room, next: Step): Room {
    switch (next.kind) {
      case 'edit': {
        const edit = drawn(room, next);
        return edit === null ? room : make(room, next.phone, edit);
      }
      case 'sync':
        return sync(room, next);
      case 'compact':
        return withCopy(room, next.copy, compact(at(room.copies, next.copy)));
      case 'reload':
        return reload(room, next);
    }
  }

  const empty: Room = {
    copies: NAMES.map(emptyCopy),
    saves: NAMES.map(() => [emptyCopy()]),
    writers: NAMES,
    made: [],
    reached: [],
  };

  /** A room in which every copy has heard the opening. */
  function open(): Room {
    const server = subject.opening.reduce((room, edit) => {
      const after = make(room, 0, edit);
      if (after === room) throw new Error(`The opening's ${edit.kind} isn't allowed.`);
      return after;
    }, empty);
    const copies = server.copies.map(() => at(server.copies, 0));
    return { ...server, copies, saves: copies.map((copy) => [copy]), reached: [] };
  }
  // Worked out in the first test that needs it, so a broken edit fails a test, not the whole file.
  let opened: Room | undefined;

  function play(
    from: Room,
    list: readonly Step[],
    each: (before: Room, after: Room, step: Step) => void = () => undefined,
  ): Room {
    return list.reduce((before, next) => {
      const after = step(before, next);
      each(before, after, next);
      return after;
    }, from);
  }

  function run({ startsEmpty, steps: list }: Plan, each?: Parameters<typeof play>[2]): Room {
    opened ??= open();
    return play(startsEmpty ? empty : opened, list, each);
  }

  function syncAll(room: Room, pairs: readonly (readonly [from: number, to: number])[]): Room {
    const each = pairs.map(([from, to]) => {
      return { kind: 'sync', fault: 'none', seed: 0, from, to } as const;
    });
    return play(room, each);
  }

  /** `room` once every phone has told the server all it knows, and heard back. */
  function settle(room: Room): Room {
    return syncAll(room, [
      ...PHONES.map((phone) => [phone, 0] as const),
      ...PHONES.map((phone) => [0, phone] as const),
    ]);
  }

  /** `room` once the phones have told each other all they know, with no server. */
  function settleAmongPhones(room: Room): Room {
    return syncAll(room, [
      [1, 2],
      [2, 3],
      [3, 1],
      [1, 2],
    ]);
  }

  return { run, settle, settleAmongPhones, show };
}
