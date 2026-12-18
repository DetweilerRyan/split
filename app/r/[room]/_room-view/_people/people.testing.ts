import type { WhoIsHereLetIn } from '@/domain/receipt/roomSnapshot';
import { participantNamed } from '@/sync/receiptStore.testing';
import type { Scheduler } from '@/utils/scheduler';

import type { PageConnection } from './PageBar';

/** People with long names, and two Bobs, in the order they were added, for stories and tests. */
export const bartholomew = participantNamed('Bartholomew Fitzgerald-Ramírez', 0);
export const bob = participantNamed('Bob', 1);
export const secondBob = participantNamed('Bob', 2, 2);
export const anneMarie = participantNamed('Anne-Marie de la Cruz', 3);
export const chiara = participantNamed('Chiara Lombardi-Esposito', 4);

/** Five people on the bill. Anne-Marie is the one on this phone in the stories. */
export const fivePeople = [bartholomew, bob, secondBob, anneMarie, chiara];

/** Nine people on the bill: the five, then four more. */
export const ninePeople = [
  ...fivePeople,
  participantNamed('Dmitri Volkov', 5),
  participantNamed('Eun-ji Park', 6),
  participantNamed('Fatima Al-Sayed', 7),
  participantNamed('Greg', 8),
];

/** The small phone's viewport, 320px wide, for a story's `globals`. */
export const smallPhone = { viewport: { value: 'smallPhone', isRotated: false } };

/** Where a room's People page would be, for a story's links. */
export const PEOPLE_HREF = '/r/AAAAAAAAAAAAAAAAAAAAAAA/people';

/** Where a person's own page would be, under `PEOPLE_HREF`. */
export function personHref(id: string) {
  return `${PEOPLE_HREF}/${encodeURIComponent(id)}`;
}

/** Online, with Bob here too. */
export const onlineWithBob: WhoIsHereLetIn = {
  status: 'online',
  here: [{ id: 'peer-1', name: bob.name, participantId: bob.id }],
};

/** Offline, having had Bob here. */
export const offline: WhoIsHereLetIn = {
  status: 'offline',
  wereHere: [{ id: 'peer-1', name: bob.name, participantId: bob.id }],
};

/** Reconnecting, after the connection dropped with Bob here. */
export const reconnecting: WhoIsHereLetIn = {
  status: 'reconnecting',
  here: [{ id: 'peer-1', name: bob.name, participantId: bob.id }],
};

/**
 * The room's connection as a page's bar shows it, `whoIsHere`, by default online with Bob here
 * too. Its status changes are timed on `scheduler`, the caller's own: a fake that stands still
 * announces none until the caller moves it on.
 */
export function connectionFor(
  scheduler: Scheduler,
  whoIsHere: WhoIsHereLetIn = onlineWithBob,
): PageConnection {
  return { whoIsHere, scheduler, statusSettlesMs: 2000 };
}
