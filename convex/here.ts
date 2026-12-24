import {
  type DataModelFromSchemaDefinition,
  type GenericDatabaseReader,
  type GenericDatabaseWriter,
  type GenericMutationCtx,
  type GenericQueryCtx,
  type MutationBuilder,
  type QueryBuilder,
  internalMutationGeneric,
  makeFunctionReference,
  mutationGeneric,
  queryGeneric,
} from 'convex/server';
import { ConvexError, type GenericId, v } from 'convex/values';
import 'temporal-polyfill/global';

import { MOST_PHONES_IN_A_ROOM, ROOM_IS_FULL } from '@/domain/room/roomList';

import { checkPass } from './pass';
import type schema from './schema';

// Who's in a room right now. Each open phone says so every 10 s, and one that stops is taken off by
// whichever phone speaks next, or within the hour when none does. None of it is part of the
// receipt, so none of it is merged.

type DataModel = DataModelFromSchemaDefinition<typeof schema>;
const query: QueryBuilder<DataModel, 'public'> = queryGeneric;
const mutation: MutationBuilder<DataModel, 'public'> = mutationGeneric;
const internalMutation: MutationBuilder<DataModel, 'internal'> = internalMutationGeneric;

/**
 * How long after a phone last spoke it counts as gone: two of the 10 s it waits, and 5 s to spare.
 * Convex's own presence component uses the same two times.
 */
const GONE_AFTER_MS = 25_000;
/**
 * How long a phone that said it's away stays listed. A phone's browser stops a hidden page within
 * seconds, so it can't keep saying it's here: it says so once, and the server waits.
 */
const AWAY_FOR_MS = 2 * 60_000;
/** The most phones a room lists, and takes off at once. */
const MOST_PHONES = 100;
/** The most phones a room holds. Past it a new one isn't put on the list. */
const MOST_IN_ROOM = MOST_PHONES_IN_A_ROOM;
/** The most phones one pass holder keeps on a room's list: its tabs, and reloads not yet gone. */
const MOST_FOR_ONE_PASS = 8;
/** The longest id a phone or a person may have. Nothing here reads one. */
const LONGEST_ID = 64;

const hereFields = v.object({
  /** The phone's id, or null for a phone of another holder's. */
  phone: v.union(v.string(), v.null()),
  person: v.union(v.string(), v.null()),
  /** Whether this is the asking phone's own row. Another holder may list the same phone id. */
  mine: v.boolean(),
  /** Whether its page is hidden. It's taken off when that has lasted 2 minutes. */
  away: v.boolean(),
});

type HereRow = {
  readonly phone: string;
  readonly person: string | null;
  readonly away?: boolean;
  readonly owner: string;
};

/**
 * A row as the list gives it to a holder. It gives a phone's id only to the holder whose phone it
 * is: someone who learned another's could try to write as it.
 */
function listed(row: HereRow, mine: boolean, isOwn: boolean) {
  return { phone: isOwn ? row.phone : null, person: row.person, mine, away: row.away === true };
}

/** Takes off the phone that `heard` is of. */
async function takeOff(
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Convex's database, which this writes to.
  db: GenericDatabaseWriter<DataModel>,
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Convex's id is a branded string, which the rule doesn't take as readonly.
  heard: {
    readonly _id: GenericId<'heard'>;
    readonly roomId: string;
    readonly owner: string;
    readonly phone: string;
  },
): Promise<void> {
  await db.delete('heard', heard._id);
  const row = await db
    .query('here')
    .withIndex('by_phone', (q) =>
      q.eq('roomId', heard.roomId).eq('owner', heard.owner).eq('phone', heard.phone),
    )
    .unique();
  if (row !== null) await db.delete('here', row._id);
}

const sweepAgain = makeFunctionReference<'mutation', Readonly<Record<string, never>>, null>(
  'here:sweep',
);

type Phone = { readonly roomId: string; readonly phone: string };

/** The holder's row for the phone on the room's list, or null. */
async function hereRow(
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Convex's own type, which the rule doesn't take as readonly.
  db: GenericDatabaseReader<DataModel>,
  owner: string,
  { roomId, phone }: Phone,
) {
  return db
    .query('here')
    .withIndex('by_phone', (q) => q.eq('roomId', roomId).eq('owner', owner).eq('phone', phone))
    .unique();
}

/** The holder's row of when the phone last spoke, or null. */
async function heardRow(
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Convex's own type, which the rule doesn't take as readonly.
  db: GenericDatabaseReader<DataModel>,
  owner: string,
  { roomId, phone }: Phone,
) {
  return db
    .query('heard')
    .withIndex('by_phone', (q) => q.eq('roomId', roomId).eq('owner', owner).eq('phone', phone))
    .unique();
}

/**
 * The phones in the room, and who each is, or null before it says: the asking phone's own row
 * first, when it's on the list, then up to 100 others. So nobody can crowd a phone off its own
 * list. It reads nothing a phone changes by speaking again, so Convex runs it only when someone
 * comes, goes or says who they are.
 */
async function listRoom(
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Convex's own type, which the rule doesn't take as readonly.
  ctx: GenericQueryCtx<DataModel>,
  { roomId, phone }: Phone,
) {
  const owner = await checkPass(ctx.auth, roomId);
  const mine = await hereRow(ctx.db, owner, { roomId, phone });
  const all = await ctx.db
    .query('here')
    .withIndex('by_phone', (q) => q.eq('roomId', roomId))
    .take(MOST_PHONES);
  const others = all.filter((each) => each._id !== mine?._id);
  return [
    ...(mine === null ? [] : [listed(mine, true, true)]),
    ...others.map((each) => listed(each, false, each.owner === owner)),
  ];
}

/**
 * Takes off each phone in the room that was quiet at `at`, but the one speaking. That one stays,
 * however long it was quiet: taking it off and putting it back would tell every phone the list
 * had changed. It reads only phones already quiet, so two that speak at once seldom hold each
 * other up. When they do, Convex runs one of them again.
 */
async function takeOffQuiet(
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Convex's own type, which the rule doesn't take as readonly.
  db: GenericDatabaseWriter<DataModel>,
  owner: string,
  { roomId, phone }: Phone,
  at: number,
): Promise<void> {
  const quiet = await db
    .query('heard')
    .withIndex('by_time', (q) => q.eq('roomId', roomId).lt('at', at - GONE_AFTER_MS))
    .take(MOST_PHONES);
  for (const gone of quiet) {
    if (gone.owner === owner && gone.phone === phone) continue;
    await takeOff(db, gone);
  }
}

/** Fails when the room's list has no place for another of the holder's phones. */
async function checkPlaceFor(
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Convex's own type, which the rule doesn't take as readonly.
  db: GenericDatabaseReader<DataModel>,
  owner: string,
  roomId: string,
): Promise<void> {
  const mine = await db
    .query('here')
    .withIndex('by_phone', (q) => q.eq('roomId', roomId).eq('owner', owner))
    .take(MOST_FOR_ONE_PASS);
  if (mine.length === MOST_FOR_ONE_PASS) {
    throw new Error(`One browser has at most ${String(MOST_FOR_ONE_PASS)} phones in a room.`);
  }
  // Someone with the room's link can fill a room, and keep others off its list. Without the
  // limit they could grow it without end.
  const room = await db
    .query('here')
    .withIndex('by_phone', (q) => q.eq('roomId', roomId))
    .take(MOST_IN_ROOM);
  // An error a phone can tell from any other, to say the room is full.
  if (room.length === MOST_IN_ROOM) throw new ConvexError(ROOM_IS_FULL);
}

type Said = Phone & { readonly person: string | null };

/**
 * Says `phone` is in the room at `at`, as `person`, and takes off each phone that has gone quiet.
 * A row belongs to the holder of the pass that made it, and is found by holder and phone together:
 * no other holder can speak for it, take it off, or take its place.
 */
async function sayHere(
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Convex's own type, which the rule doesn't take as readonly.
  ctx: GenericMutationCtx<DataModel>,
  { roomId, phone, person }: Said,
  at: number,
): Promise<null> {
  const owner = await checkPass(ctx.auth, roomId);
  if (Math.max(phone.length, person?.length ?? 0) > LONGEST_ID) {
    throw new Error(`The id of a phone or a person has at most ${String(LONGEST_ID)} characters.`);
  }
  // Quiet phones go first, so a holder's own old rows never count against it below.
  await takeOffQuiet(ctx.db, owner, { roomId, phone }, at);

  const here = await hereRow(ctx.db, owner, { roomId, phone });
  if (here === null) {
    await checkPlaceFor(ctx.db, owner, roomId);
    await ctx.db.insert('here', { roomId, phone, person, owner, away: false });
  } else if (here.person !== person || here.away === true) {
    await ctx.db.patch('here', here._id, { person, away: false });
  }

  const heard = await heardRow(ctx.db, owner, { roomId, phone });
  if (heard === null) await ctx.db.insert('heard', { roomId, owner, phone, at });
  else await ctx.db.patch('heard', heard._id, { at });
  return null;
}

/**
 * Marks the asking holder's `phone` as away at `at`, as when its page is hidden, and keeps it on
 * the list for 2 minutes more without another word. It does nothing when that holder has no such
 * phone there. The phone is back as soon as it says it's here.
 */
async function sayAway(
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Convex's own type, which the rule doesn't take as readonly.
  ctx: GenericMutationCtx<DataModel>,
  { roomId, phone }: Phone,
  at: number,
): Promise<null> {
  const owner = await checkPass(ctx.auth, roomId);
  const [here, heard] = await Promise.all([
    hereRow(ctx.db, owner, { roomId, phone }),
    heardRow(ctx.db, owner, { roomId, phone }),
  ]);
  if (here === null || heard === null) return null;
  if (here.away !== true) await ctx.db.patch('here', here._id, { away: true });
  // A phone counts as gone `GONE_AFTER_MS` past this time, so this one goes when its 2 minutes end.
  await ctx.db.patch('heard', heard._id, { at: at + AWAY_FOR_MS - GONE_AFTER_MS });
  return null;
}

/**
 * Takes off each phone that had gone at `at`, in any room. A phone is otherwise taken off only when
 * another in its room speaks, so the last to leave a room would stay for good. convex/crons.ts runs
 * it each hour.
 */
async function sweepGone(
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Convex's own type, which the rule doesn't take as readonly.
  ctx: GenericMutationCtx<DataModel>,
  at: number,
): Promise<null> {
  const gone = await ctx.db
    .query('heard')
    .withIndex('by_age', (q) => q.lt('at', at - GONE_AFTER_MS))
    .take(MOST_IN_ROOM);
  for (const each of gone) await takeOff(ctx.db, each);
  // There may be more than one transaction should take off.
  if (gone.length === MOST_IN_ROOM) await ctx.scheduler.runAfter(0, sweepAgain, {});
  return null;
}

/**
 * Takes the asking holder's `phone` off the room's list at once, as when its page closes. It does
 * nothing when that holder has no such phone there.
 */
async function leaveRoom(
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Convex's own type, which the rule doesn't take as readonly.
  ctx: GenericMutationCtx<DataModel>,
  { roomId, phone }: Phone,
) {
  const owner = await checkPass(ctx.auth, roomId);
  const [here, heard] = await Promise.all([
    hereRow(ctx.db, owner, { roomId, phone }),
    heardRow(ctx.db, owner, { roomId, phone }),
  ]);
  if (here !== null) await ctx.db.delete('here', here._id);
  if (heard !== null) await ctx.db.delete('heard', heard._id);
  return null;
}

const phoneArgs = { roomId: v.string(), phone: v.string() };

/**
 * The room's presence functions, reading the time from `now`: milliseconds since 1970. The ones
 * Convex runs read the server's clock, below. A test passes a clock of its own.
 */
export function hereFunctions(now: () => number) {
  return {
    list: query({ args: phoneArgs, returns: v.array(hereFields), handler: listRoom }),
    say: mutation({
      args: { ...phoneArgs, person: v.union(v.string(), v.null()) },
      returns: v.null(),
      handler: async (ctx, said) => sayHere(ctx, said, now()),
    }),
    away: mutation({
      args: phoneArgs,
      returns: v.null(),
      handler: async (ctx, phone) => sayAway(ctx, phone, now()),
    }),
    sweep: internalMutation({
      args: {},
      returns: v.null(),
      handler: async (ctx) => sweepGone(ctx, now()),
    }),
    leave: mutation({ args: phoneArgs, returns: v.null(), handler: leaveRoom }),
  };
}

export const { list, say, away, sweep, leave } = hereFunctions(
  () => Temporal.Now.instant().epochMilliseconds,
);
