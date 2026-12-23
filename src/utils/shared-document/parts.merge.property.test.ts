import { expect } from 'vitest';

import { type Infer, type SharedCopy, shared } from './sharedDocument';
import { type Draw, type Settled, describeMerging, recordRaw } from './sharedDocument.testing';

// How the parts themselves merge: a document made only of `shared`'s combinators, so every promise
// the kit checks is checked through real parts, and each part's own rule for writes made at once
// is checked against what the phones did. A library: its name, how many visits it has counted, a
// list of books, a list of clubs that each hold a topic, a list of meetings, a list of motions and
// a set of members, a set of tags, and a set of the days of the month it's closed.
//
// Each resolver is here where an entry holds nothing, where it holds parts, and two entries deep,
// so a write inside a meeting or a motion races the removal of its club:
//
// | Part              | Resolver               |
// | :---------------- | :--------------------- |
// | `name`            | `either`, a value's    |
// | `visits`          | the larger             |
// | `books`           | `removeWins`, a list's |
// | `clubs`           | `addWins`              |
// | a club's meetings | `addWins`              |
// | a club's motions  | `removeWins`, a list's |
// | a club's members  | `addWins`, a set's     |
// | `tags`            | `addWins`, a set's     |
// | `closed`          | `removeWins`           |

/** The larger: a count of visits only goes up, so of two made at once the larger has both. */
function larger(counts: readonly [number, ...(readonly number[])]): number {
  return Math.max(...counts);
}

const library = shared.record({
  name: shared.string().fallback(''),
  visits: shared.number().fallback(0).resolve(larger),
  books: shared.list(shared.record({ title: shared.string().fallback('') })),
  clubs: shared
    .list(
      shared.record({
        topic: shared.string().fallback(''),
        meetings: shared
          .list(shared.record({ place: shared.string().fallback('') }))
          .resolve(shared.addWins),
        motions: shared.list(shared.record({ text: shared.string().fallback('') })),
        members: shared.set(shared.string()),
      }),
    )
    .resolve(shared.addWins),
  tags: shared.set(shared.string()),
  closed: shared.set(shared.number()).resolve(shared.removeWins),
});
type Library = Infer<typeof library>;

/** A meeting or a motion a new club starts with: its id, and its place or its text. */
type Row = { readonly id: string; readonly text: string };

/** An edit of the library's own values, its books, its tags or the days it's closed. */
type ShelfEdit =
  | { readonly kind: 'rename'; readonly name: string }
  | { readonly kind: 'countVisits'; readonly visits: number }
  | { readonly kind: 'insertBook'; readonly book: string; readonly title: string }
  | { readonly kind: 'retitleBook'; readonly book: string; readonly title: string }
  | { readonly kind: 'removeBook'; readonly book: string }
  | { readonly kind: 'addTag'; readonly tag: string }
  | { readonly kind: 'removeTag'; readonly tag: string }
  /**
   * What a newer app does, which keeps a note under each tag. No part of this description writes
   * beneath a set's member, and a set must show the same whatever is stored there.
   */
  | { readonly kind: 'noteTag'; readonly tag: string; readonly note: string }
  | { readonly kind: 'closeDay'; readonly day: number }
  | { readonly kind: 'openDay'; readonly day: number };

/** An edit of a club, or of what one holds. */
type ClubEdit =
  | {
      readonly kind: 'insertClub';
      readonly club: string;
      readonly topic: string;
      readonly meetings: readonly Row[];
      readonly motions: readonly Row[];
      readonly members: readonly string[];
    }
  | { readonly kind: 'retopicClub'; readonly club: string; readonly topic: string }
  | { readonly kind: 'removeClub'; readonly club: string }
  | {
      readonly kind: 'insertMeeting';
      readonly club: string;
      readonly meeting: string;
      readonly place: string;
    }
  | {
      readonly kind: 'moveMeeting';
      readonly club: string;
      readonly meeting: string;
      readonly place: string;
    }
  | { readonly kind: 'removeMeeting'; readonly club: string; readonly meeting: string }
  | {
      readonly kind: 'insertMotion';
      readonly club: string;
      readonly motion: string;
      readonly text: string;
    }
  | {
      readonly kind: 'rewordMotion';
      readonly club: string;
      readonly motion: string;
      readonly text: string;
    }
  | { readonly kind: 'removeMotion'; readonly club: string; readonly motion: string }
  | { readonly kind: 'addMember'; readonly club: string; readonly member: string }
  | { readonly kind: 'removeMember'; readonly club: string; readonly member: string };

type LibraryEdit = ShelfEdit | ClubEdit;

function editLibrary(copy: SharedCopy, phone: string, edit: LibraryEdit): SharedCopy | null {
  const act = library.on(copy, phone);
  switch (edit.kind) {
    case 'rename':
      return act.name.set(edit.name);
    case 'countVisits':
      return act.visits.set(edit.visits);
    case 'insertBook':
      return act.books.insert(edit.book, { title: edit.title });
    case 'retitleBook':
      return act.books.at(edit.book).title.set(edit.title);
    case 'removeBook':
      return act.books.remove(edit.book);
    case 'insertClub':
      return act.clubs.insert(edit.club, {
        topic: edit.topic,
        meetings: edit.meetings.map(({ id, text }) => ({ id, value: { place: text } })),
        motions: edit.motions.map(({ id, text }) => ({ id, value: { text } })),
        members: edit.members,
      });
    case 'retopicClub':
      return act.clubs.at(edit.club).topic.set(edit.topic);
    case 'removeClub':
      return act.clubs.remove(edit.club);
    case 'insertMeeting':
      return act.clubs.at(edit.club).meetings.insert(edit.meeting, { place: edit.place });
    case 'moveMeeting':
      return act.clubs.at(edit.club).meetings.at(edit.meeting).place.set(edit.place);
    case 'removeMeeting':
      return act.clubs.at(edit.club).meetings.remove(edit.meeting);
    case 'insertMotion':
      return act.clubs.at(edit.club).motions.insert(edit.motion, { text: edit.text });
    case 'rewordMotion':
      return act.clubs.at(edit.club).motions.at(edit.motion).text.set(edit.text);
    case 'removeMotion':
      return act.clubs.at(edit.club).motions.remove(edit.motion);
    case 'addMember':
      return act.clubs.at(edit.club).members.add(edit.member);
    case 'removeMember':
      return act.clubs.at(edit.club).members.remove(edit.member);
    case 'addTag':
      return act.tags.add(edit.tag);
    case 'removeTag':
      return act.tags.remove(edit.tag);
    case 'noteTag':
      return recordRaw(copy, phone, [
        { kind: 'set', path: ['tags', [JSON.stringify(edit.tag)], 'note'], value: edit.note },
      ]);
    case 'closeDay':
      return act.closed.add(edit.day);
    case 'openDay':
      return act.closed.remove(edit.day);
  }
}

// Few of each, so phones often write the same thing at once.
const NAMES = ['Hall', 'Study', ''];
// Some alike, so the larger of two is sometimes both.
const COUNTS = [3, 12, 12, 0, -2.5];
const TITLES = ['Emma', 'Dune', ''];
const TOPICS = ['Crime', 'Plays', ''];
const PLACES = ['Attic', 'Yard', ''];
const TEXTS = ['Meet weekly', 'Lend to all', ''];
const MEMBERS = ['ana', 'bob'];
// As JSON, which a set stores its members as, `"open late"` sorts before `"open"` and `"10"`
// before `"2"`. A capital sorts before every small letter, which no dictionary says.
const TAGS = ['open', 'open late', 'Quiet'];
const DAYS = [2, 10, 31];

function aBook({ shown, pick }: Draw<Library>): string {
  return pick(shown.books).id;
}

function aClub({ shown, pick }: Draw<Library>): string {
  return pick(shown.clubs).id;
}

/** A meeting one of the clubs shows, with its club. */
function aMeeting({ shown, pick }: Draw<Library>) {
  const club = pick(shown.clubs.filter(({ value }) => value.meetings.length > 0));
  return { club: club.id, meeting: pick(club.value.meetings).id };
}

/** A motion one of the clubs shows, with its club. */
function aMotion({ shown, pick }: Draw<Library>) {
  const club = pick(shown.clubs.filter(({ value }) => value.motions.length > 0));
  return { club: club.id, motion: pick(club.value.motions).id };
}

type Kinded = { readonly kind: string };
type Of<Edit extends Kinded, K extends Edit['kind']> = Extract<Edit, { readonly kind: K }>;
type ClubRoom = Settled<ClubEdit, Library>;

/** Whether `edit` is one of `kinds`. */
function isOf<Edit extends Kinded, K extends Edit['kind']>(
  edit: Edit,
  ...kinds: readonly K[]
): edit is Of<Edit, K> {
  return kinds.some((kind) => kind === edit.kind);
}

/** The edits of one kind, in the order phones made them. */
function madeOf<Edit extends Kinded, K extends Edit['kind']>(
  { made }: Settled<Edit, Library>,
  kind: K,
): readonly Of<Edit, K>[] {
  return made.flatMap(({ edit }) => (isOf(edit, kind) ? [edit] : []));
}

/** `members` as a set shows them: numbers by size, and text code unit by code unit. */
function inSetOrder<T extends string | number>(members: readonly T[]): readonly T[] {
  return members.toSorted((a, b) => (a < b ? -1 : 1));
}

function idsOf(list: readonly { readonly id: string }[]): readonly string[] {
  return list.map(({ id }) => id);
}

// What an entry's writes of in and out come to, as sharedDocument.readme.md's "A list or a set"
// says. `said` is true for each write that put the entry in and false for each that took it out,
// of those no phone replaced: a phone replaces each it had heard when it puts the entry in, takes
// it out, or does either to an entry above it. `isLeft` is whether anything written inside the
// entry is left, which a removal that hadn't heard of it leaves. That counts as one more write
// that put the entry in: beside the entry's own, or alone against the removal of an entry above,
// which replaced every one of the entry's own.

/**
 * Where putting in wins, an entry is in when a write that put it in is left, or anything written
 * inside it is.
 */
function isInWhereAddingWins(said: readonly boolean[], isLeft: boolean): boolean {
  return said.includes(true) || isLeft;
}

/**
 * Where taking out wins, an entry is in when a write of in or out is left, and none of those took
 * it out. What's left inside changes nothing: a removal beside it wins, and with no write of the
 * entry's own left, the removal above it does.
 */
function isInWhereRemovingWins(said: readonly boolean[]): boolean {
  return said.length > 0 && !said.includes(false);
}

/** Whether `edit` puts the club in or takes it out, so replaces all its phone had heard in it. */
function isOverClub(edit: ClubEdit, club: string): boolean {
  return isOf(edit, 'insertClub', 'removeClub') && edit.club === club;
}

/** The topic `edit` gives the club, when it writes one. */
function topicGiven(edit: ClubEdit, club: string): string | undefined {
  return isOf(edit, 'insertClub', 'retopicClub') && edit.club === club ? edit.topic : undefined;
}

/** One of the two lists a club holds. */
type Rows = 'meetings' | 'motions';

/** One meeting or motion, by where it is. */
type RowAt = { readonly rows: Rows; readonly club: string; readonly id: string };

/**
 * What an edit does to one meeting or motion: whether it puts it in (true) or takes it out
 * (false), when it does either, and the place or the text it writes in it, when it writes one.
 */
type RowWrite = RowAt & { readonly said?: boolean; readonly text?: string };

/** What `edit` does to each meeting and motion it writes. */
function rowWrites(edit: ClubEdit): readonly RowWrite[] {
  switch (edit.kind) {
    case 'insertClub':
      return (['meetings', 'motions'] as const).flatMap((rows) =>
        edit[rows].map(({ id, text }) => ({ rows, club: edit.club, id, said: true, text })),
      );
    case 'insertMeeting':
      return [
        { rows: 'meetings', club: edit.club, id: edit.meeting, said: true, text: edit.place },
      ];
    case 'moveMeeting':
      return [{ rows: 'meetings', club: edit.club, id: edit.meeting, text: edit.place }];
    case 'removeMeeting':
      return [{ rows: 'meetings', club: edit.club, id: edit.meeting, said: false }];
    case 'insertMotion':
      return [{ rows: 'motions', club: edit.club, id: edit.motion, said: true, text: edit.text }];
    case 'rewordMotion':
      return [{ rows: 'motions', club: edit.club, id: edit.motion, text: edit.text }];
    case 'removeMotion':
      return [{ rows: 'motions', club: edit.club, id: edit.motion, said: false }];
    case 'retopicClub':
    case 'removeClub':
    case 'addMember':
    case 'removeMember':
      return [];
  }
}

/** What `edit` does to the meeting or motion at `at`, when it writes it. */
function rowWrite(edit: ClubEdit, at: RowAt): RowWrite | undefined {
  return rowWrites(edit).find(
    (write) => write.rows === at.rows && write.club === at.club && write.id === at.id,
  );
}

/** Whether `edit` puts the member in the club (true) or takes them out (false), when it does either. */
function memberSaid(edit: ClubEdit, club: string, member: string): boolean | undefined {
  if (isOf(edit, 'insertClub') && edit.club === club) {
    return edit.members.includes(member) ? true : undefined;
  }
  if (!isOf(edit, 'addMember', 'removeMember')) return undefined;
  if (edit.club !== club || edit.member !== member) return undefined;
  return edit.kind === 'addMember';
}

/** Those of `values` that are there. */
function found<T>(values: readonly (T | undefined)[]): readonly T[] {
  return values.filter((value) => value !== undefined);
}

/**
 * The text that shows of what `writes` gave, by the default resolver, or none when there are no
 * writes. None of `writes` may have replaced another.
 */
function shownAmong(
  room: ClubRoom,
  writes: readonly ClubEdit[],
  given: (edit: ClubEdit) => string | undefined,
): string {
  const shown = room.shownOf((edit) => writes.includes(edit));
  return (shown === undefined ? undefined : given(shown)) ?? '';
}

/**
 * What one meeting or motion comes to: the writes that put it in or took it out and none
 * replaced, whether a place or a text written in it is left, and which shows.
 */
function rowTold(room: ClubRoom, at: RowAt) {
  // Whether it's in: its own inserts and removals, and those of its club, each replace the rest.
  const said = found(
    room
      .unreplacedOf((edit) => isOverClub(edit, at.club) || rowWrite(edit, at)?.said !== undefined)
      .map((edit) => rowWrite(edit, at)?.said),
  );
  // What's written in it: each of those replaces what it had heard there, and so does a new one.
  const written = room
    .unreplacedOf((edit) => isOverClub(edit, at.club) || rowWrite(edit, at) !== undefined)
    .filter((edit) => rowWrite(edit, at)?.text !== undefined);
  return {
    id: at.id,
    said,
    isLeft: written.length > 0,
    text: shownAmong(room, written, (edit) => rowWrite(edit, at)?.text),
  };
}

/** Whether a member is in a club's set: a member holds nothing, so only its own writes say. */
function memberTold(room: ClubRoom, club: string, member: string) {
  const said = found(
    room
      .unreplacedOf(
        (edit) =>
          isOverClub(edit, club) ||
          (isOf(edit, 'addMember', 'removeMember') && edit.club === club && edit.member === member),
      )
      .map((edit) => memberSaid(edit, club, member)),
  );
  return { member, said, isIn: isInWhereAddingWins(said, false) };
}

/** Every meeting or motion the club has held, as `rowTold` gives each. */
function rowsTold(room: ClubRoom, club: string, rows: Rows) {
  const held = room.made.flatMap(({ edit }) =>
    rowWrites(edit).flatMap((write) =>
      write.rows === rows && write.club === club && write.said === true ? [write.id] : [],
    ),
  );
  return held.map((id) => rowTold(room, { rows, club, id }));
}

/** What one club comes to: whether it's listed, and what it shows if so. */
function clubTold(room: ClubRoom, club: string) {
  const said = room
    .unreplacedOf((edit) => isOverClub(edit, club))
    .map((edit) => edit.kind === 'insertClub');
  // Its topic: a club put in or taken out replaces a topic it had heard, and so does a new topic.
  const topics = room
    .unreplacedOf(
      (edit) => isOverClub(edit, club) || (isOf(edit, 'retopicClub') && edit.club === club),
    )
    .filter((edit) => topicGiven(edit, club) !== undefined);
  const meetings = rowsTold(room, club, 'meetings');
  const motions = rowsTold(room, club, 'motions');
  const members = MEMBERS.map((member) => memberTold(room, club, member));
  // Anything written in the club that's left: its topic, a meeting or a motion put in, a place or
  // a text written in one, or a member put in. One that was only taken out is nothing written.
  // A motion counts as a meeting does, though what's left in a motion never puts the motion in.
  const isLeft =
    topics.length > 0 ||
    [...meetings, ...motions].some((row) => row.said.includes(true) || row.isLeft) ||
    members.some((member) => member.said.includes(true));
  return {
    id: club,
    isIn: isInWhereAddingWins(said, isLeft),
    topic: shownAmong(room, topics, (edit) => topicGiven(edit, club)),
    meetings: meetings.filter((row) => isInWhereAddingWins(row.said, row.isLeft)),
    motions: motions.filter((row) => isInWhereRemovingWins(row.said)),
    members: inSetOrder(members.filter(({ isIn }) => isIn).map(({ member }) => member)),
  };
}

/** Each club the room should list, by its id. */
function clubsTold(room: ClubRoom): ReadonlyMap<string, ReturnType<typeof clubTold>> {
  return new Map(
    madeOf(room, 'insertClub')
      .map(({ club }) => clubTold(room, club))
      .flatMap((club) => (club.isIn ? [[club.id, club] as const] : [])),
  );
}

/** The texts of `rows`, by id. */
function textsOf(rows: readonly { readonly id: string; readonly text: string }[]) {
  return new Map(rows.map(({ id, text }) => [id, text]));
}

/** What must hold of what any copy shows, whichever of the library's parts the phones edit. */
const always = {
  'no book, club, meeting or motion is listed twice': ({ books, clubs }: Library) => {
    const inClubs = clubs.flatMap(({ value }) => [value.meetings, value.motions]);
    [books, clubs, ...inClubs].forEach((list) => {
      expect(idsOf(list)).toStrictEqual([...new Set(idsOf(list))]);
    });
  },
  'each set of text shows its members code unit by code unit, each once': ({
    tags,
    clubs,
  }: Library) => {
    [tags, ...clubs.map(({ value }) => value.members)].forEach((members) => {
      expect(members).toStrictEqual(inSetOrder([...new Set(members)]));
    });
  },
  'the days closed show by size, each once': ({ closed }: Library) => {
    expect(closed).toStrictEqual(inSetOrder([...new Set(closed)]));
  },
  'every value shows as its own kind, whatever is stored': (shown: Library) => {
    const texts = [
      shown.name,
      ...shown.books.map(({ value }) => value.title),
      ...shown.clubs.flatMap(({ value }) => [
        value.topic,
        ...value.meetings.map((meeting) => meeting.value.place),
        ...value.motions.map((motion) => motion.value.text),
      ]),
    ];
    expect(texts.map((text) => typeof text)).toStrictEqual(texts.map(() => 'string'));
    expect(Number.isFinite(shown.visits)).toBe(true);
  },
};

// The kit plays the library in two halves, each with its own kinds of edit. A round of edits is
// mostly of two kinds, so with every kind in one run, two that must race, such as a new place for
// a meeting and its removal, seldom met: some races fell under the kit's 5% of runs.

describeMerging<ShelfEdit, Library>('the values, the list and the sets of a document of parts', {
  edit: editLibrary,
  show: (copy) => library.read(copy),
  opening: [
    { kind: 'rename', name: 'Hall' },
    { kind: 'countVisits', visits: 3 },
    { kind: 'insertBook', book: 'emma', title: 'Emma' },
    { kind: 'insertBook', book: 'dune', title: 'Dune' },
    { kind: 'addTag', tag: 'open' },
    { kind: 'addTag', tag: 'Quiet' },
    { kind: 'closeDay', day: 10 },
    { kind: 'closeDay', day: 2 },
  ],
  edits: {
    rename: ({ pick }) => ({ kind: 'rename', name: pick(NAMES) }),
    countVisits: ({ pick }) => ({ kind: 'countVisits', visits: pick(COUNTS) }),
    insertBook: ({ pick, fresh }) => ({
      kind: 'insertBook',
      book: `book-${String(fresh)}`,
      title: pick(TITLES),
    }),
    retitleBook: (draw) => ({ kind: 'retitleBook', book: aBook(draw), title: draw.pick(TITLES) }),
    removeBook: (draw) => ({ kind: 'removeBook', book: aBook(draw) }),
    addTag: ({ pick }) => ({ kind: 'addTag', tag: pick(TAGS) }),
    removeTag: ({ pick }) => ({ kind: 'removeTag', tag: pick(TAGS) }),
    noteTag: ({ pick }) => ({ kind: 'noteTag', tag: pick(TAGS), note: pick(['busy', '']) }),
    closeDay: ({ pick }) => ({ kind: 'closeDay', day: pick(DAYS) }),
    openDay: ({ pick }) => ({ kind: 'openDay', day: pick(DAYS) }),
  },
  always,
  settled: {
    'the library has the name it was last given': (room) => {
      const last = room.shownOf((edit) => edit.kind === 'rename');
      expect(room.shown.name).toBe(last !== undefined && isOf(last, 'rename') ? last.name : '');
    },
    'the library has counted the largest of the visits last counted': (room) => {
      const last = room.unreplacedOf((edit) => edit.kind === 'countVisits');
      const counts = last.flatMap((edit) => (isOf(edit, 'countVisits') ? [edit.visits] : []));
      expect(room.shown.visits).toBe(counts.length === 0 ? 0 : Math.max(...counts));
    },
    // Taking out wins in a list of books, and a book's id is new each time, so nothing puts one
    // back: one taken out stays out, whatever was written in it without hearing so.
    'a book is listed when, of the writes that put it in or took it out and none replaced, none took it out':
      (room) => {
        const listed = madeOf(room, 'insertBook').filter(({ book }) =>
          isInWhereRemovingWins(
            room
              .unreplacedOf((edit) => isOf(edit, 'insertBook', 'removeBook') && edit.book === book)
              .map((edit) => edit.kind === 'insertBook'),
          ),
        );
        expect(idsOf(room.shown.books).toSorted()).toStrictEqual(
          listed.map(({ book }) => book).toSorted(),
        );
      },
    'each book has the title it was last given': (room) => {
      room.shown.books.forEach(({ id, value }) => {
        const last = room.shownOf(
          (edit) => isOf(edit, 'insertBook', 'retitleBook') && edit.book === id,
        );
        expect(value.title).toBe(
          last !== undefined && isOf(last, 'insertBook', 'retitleBook') ? last.title : '',
        );
      });
    },
    // Putting in wins in a set by default. A note a newer app wrote under a tag says nothing of
    // whether the tag is in, though it's left inside the entry as a meeting's place is.
    'a tag is in when any of the writes that put it in or took it out, and none replaced, put it in':
      (room) => {
        const tagged = TAGS.filter((tag) =>
          isInWhereAddingWins(
            room
              .unreplacedOf((edit) => isOf(edit, 'addTag', 'removeTag') && edit.tag === tag)
              .map((edit) => edit.kind === 'addTag'),
            false,
          ),
        );
        expect(room.shown.tags).toStrictEqual(inSetOrder(tagged));
      },
    'a day is closed when, of the writes that closed or opened it and none replaced, there’s one and none opened it':
      (room) => {
        const closed = DAYS.filter((day) =>
          isInWhereRemovingWins(
            room
              .unreplacedOf((edit) => isOf(edit, 'closeDay', 'openDay') && edit.day === day)
              .map((edit) => edit.kind === 'closeDay'),
          ),
        );
        expect(room.shown.closed).toStrictEqual(inSetOrder(closed));
      },
  },
});

describeMerging<ClubEdit, Library>('lists two entries deep in a document of parts', {
  edit: editLibrary,
  show: (copy) => library.read(copy),
  opening: [
    {
      kind: 'insertClub',
      club: 'crime',
      topic: 'Crime',
      meetings: [
        { id: 'first', text: 'Attic' },
        { id: 'second', text: 'Yard' },
      ],
      motions: [
        { id: 'first', text: 'Meet weekly' },
        { id: 'second', text: 'Lend to all' },
      ],
      members: ['ana'],
    },
    {
      kind: 'insertClub',
      club: 'plays',
      topic: 'Plays',
      meetings: [{ id: 'first', text: 'Yard' }],
      motions: [{ id: 'first', text: 'Lend to all' }],
      members: ['ana', 'bob'],
    },
    { kind: 'insertMeeting', club: 'plays', meeting: 'second', place: 'Attic' },
    { kind: 'insertMotion', club: 'plays', motion: 'second', text: 'Meet weekly' },
  ],
  edits: {
    // A new club starts with a meeting, a motion and a member, or with none. A meeting's id need
    // only be its own among its club's meetings.
    insertClub: ({ pick, fresh }) => ({
      kind: 'insertClub',
      club: `club-${String(fresh)}`,
      topic: pick(TOPICS),
      meetings: pick([[{ id: 'first', text: pick(PLACES) }], []]),
      motions: pick([[{ id: 'first', text: pick(TEXTS) }], []]),
      members: pick([['ana'], [], MEMBERS]),
    }),
    retopicClub: (draw) => ({ kind: 'retopicClub', club: aClub(draw), topic: draw.pick(TOPICS) }),
    removeClub: (draw) => ({ kind: 'removeClub', club: aClub(draw) }),
    insertMeeting: (draw) => ({
      kind: 'insertMeeting',
      club: aClub(draw),
      meeting: `meeting-${String(draw.fresh)}`,
      place: draw.pick(PLACES),
    }),
    moveMeeting: (draw) => ({ kind: 'moveMeeting', ...aMeeting(draw), place: draw.pick(PLACES) }),
    removeMeeting: (draw) => ({ kind: 'removeMeeting', ...aMeeting(draw) }),
    insertMotion: (draw) => ({
      kind: 'insertMotion',
      club: aClub(draw),
      motion: `motion-${String(draw.fresh)}`,
      text: draw.pick(TEXTS),
    }),
    rewordMotion: (draw) => ({ kind: 'rewordMotion', ...aMotion(draw), text: draw.pick(TEXTS) }),
    removeMotion: (draw) => ({ kind: 'removeMotion', ...aMotion(draw) }),
    addMember: (draw) => ({ kind: 'addMember', club: aClub(draw), member: draw.pick(MEMBERS) }),
    removeMember: (draw) => ({
      kind: 'removeMember',
      club: aClub(draw),
      member: draw.pick(MEMBERS),
    }),
  },
  always,
  settled: {
    // Putting in wins in the list of clubs. A removal replaces all its phone had heard in the
    // club, so a club that was taken out is listed again by what another phone wrote in it
    // without hearing so: a topic, a member, a meeting or a motion, or a place or a text in one.
    'a club is listed when a write that put it in, or anything written in it, was never replaced': (
      room,
    ) => {
      expect(idsOf(room.shown.clubs).toSorted()).toStrictEqual(
        [...clubsTold(room).keys()].toSorted(),
      );
    },
    // A club listed again shows only what was written without hearing of its removal.
    'each club shows the topic last given of those no removal replaced, and none when there’s none':
      (room) => {
        const told = clubsTold(room);
        room.shown.clubs.forEach(({ id, value }) => {
          expect(value.topic).toBe(told.get(id)?.topic);
        });
      },
    // Putting in wins in a club's meetings too. A removal of the club replaces the write that put
    // each meeting in, so a meeting with a place written since is in by that alone.
    'a club’s meeting is listed when a write that put it in, or a place written in it, was never replaced':
      (room) => {
        const told = clubsTold(room);
        room.shown.clubs.forEach(({ id, value }) => {
          expect(idsOf(value.meetings).toSorted()).toStrictEqual(
            idsOf(told.get(id)?.meetings ?? []).toSorted(),
          );
        });
      },
    'each meeting shows the place last given of those no removal replaced, and none when there’s none':
      (room) => {
        const told = clubsTold(room);
        room.shown.clubs.forEach(({ id, value }) => {
          const places = textsOf(told.get(id)?.meetings ?? []);
          value.meetings.forEach((meeting) => {
            expect(meeting.value.place).toBe(places.get(meeting.id));
          });
        });
      },
    // Taking out wins in a club's motions. A text written in a motion while its club was taken
    // out lists the club again, and the motion stays out: the removal replaced the write that put
    // the motion in, and what's left in it doesn't win against that.
    'a club’s motion is listed when, of the writes that put it in or took it out and none replaced, there’s one and none took it out':
      (room) => {
        const told = clubsTold(room);
        room.shown.clubs.forEach(({ id, value }) => {
          expect(idsOf(value.motions).toSorted()).toStrictEqual(
            idsOf(told.get(id)?.motions ?? []).toSorted(),
          );
        });
      },
    'each motion shows the text it was last given': (room) => {
      const told = clubsTold(room);
      room.shown.clubs.forEach(({ id, value }) => {
        const texts = textsOf(told.get(id)?.motions ?? []);
        value.motions.forEach((motion) => {
          expect(motion.value.text).toBe(texts.get(motion.id));
        });
      });
    },
    // A removal of the club, or a club put in with members, counts among the writes of each.
    'a club’s member is in when any of the writes that put them in or took them out, and none replaced, put them in':
      (room) => {
        const told = clubsTold(room);
        room.shown.clubs.forEach(({ id, value }) => {
          expect(value.members).toStrictEqual(told.get(id)?.members);
        });
      },
  },
});
