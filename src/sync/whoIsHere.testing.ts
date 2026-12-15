import { useState } from 'react';

import {
  type Person,
  type WhoIsHere,
  type WhoIsHereLetIn,
  peopleHeldBy,
} from '@/domain/receipt/roomSnapshot';

import { type RoomSignal, nextWhoIsHere } from './whoIsHere';

/** The people at the table, in the order they arrive. */
export const theTable: readonly Person[] = [
  'Bea',
  'Carlo',
  'Dana',
  'Eli',
  'Fran',
  'Gio',
  'Hana',
  'Ivo',
  'Jun',
  'Kai',
  'Lia',
].map((name, index) => ({ id: String(index + 1), name }));

/** The table as the simulation holds it: who's really in the room, and what your phone shows. */
type Table = {
  /** How many of `theTable` have arrived so far. */
  readonly arrived: number;
  /** The others really in the room, whether or not your phone can tell. */
  readonly room: readonly Person[];
  readonly whoIsHere: WhoIsHereLetIn;
};

/**
 * Who's here once Liveblocks sends `signal`, by the room's own rules. The table never fills, since
 * it sends no connection error, so a full room means the rules changed under it.
 */
function nextAtTheTable(
  whoIsHere: WhoIsHere,
  signal: RoomSignal,
  others: readonly Person[],
): WhoIsHereLetIn {
  const after = nextWhoIsHere(whoIsHere, signal, others);
  if (after.status === 'full') throw new Error('The simulated table never fills up.');
  return after;
}

/** The table once `room` changes, which your phone follows only while it's online. */
function moved(table: Table, room: readonly Person[], arrived = table.arrived): Table {
  return {
    arrived,
    room,
    whoIsHere: nextAtTheTable(table.whoIsHere, { kind: 'awarenessChanged' }, room),
  };
}

/**
 * A table people join and leave, and a connection a story can drop and bring back, for a story to
 * watch the faces and the offline state change. It starts as `start`, whose people should be the
 * first of `theTable`. Your phone sees it through the room's own rules, `nextWhoIsHere`, fed what
 * Liveblocks would send. While offline, someone leaves and someone arrives, so reconnecting shows
 * the list catching up.
 */
export function useSimulatedTable(start: WhoIsHereLetIn) {
  const [table, setTable] = useState<Table>(() => ({
    arrived: peopleHeldBy(start).length,
    room: peopleHeldBy(start),
    whoIsHere: start,
  }));
  const offline = table.whoIsHere.status === 'offline';
  // People come and go only while your phone can see them, so a story's buttons can't change who
  // your phone shows any other time.
  const online = table.whoIsHere.status === 'online';
  const next = theTable[table.arrived];

  return {
    whoIsHere: table.whoIsHere,
    offline,
    canJoin: online && next !== undefined,
    canLeave: online && table.room.length > 0,
    join: () =>
      setTable((now) => {
        const person = theTable[now.arrived];
        return person === undefined ? now : moved(now, [...now.room, person], now.arrived + 1);
      }),
    leaveFirst: () => setTable((now) => moved(now, now.room.slice(1))),
    leaveLast: () => setTable((now) => moved(now, now.room.slice(0, -1))),
    goOffline: () =>
      setTable((now) => {
        const dropped = nextAtTheTable(
          now.whoIsHere,
          { kind: 'status', status: 'reconnecting' },
          [],
        );
        const lost = nextAtTheTable(dropped, { kind: 'lostConnection', event: 'lost' }, []);
        // While you're away, the first to arrive leaves, and someone new sits down.
        const newcomer = theTable[now.arrived];
        const room = [...now.room.slice(1), ...(newcomer === undefined ? [] : [newcomer])];
        const arrived = newcomer === undefined ? now.arrived : now.arrived + 1;
        return { arrived, room, whoIsHere: lost };
      }),
    reconnect: () =>
      setTable((now) => {
        const connected = nextAtTheTable(
          now.whoIsHere,
          { kind: 'status', status: 'connected' },
          now.room,
        );
        const restored = nextAtTheTable(
          connected,
          { kind: 'lostConnection', event: 'restored' },
          now.room,
        );
        return { ...now, whoIsHere: restored };
      }),
  };
}
