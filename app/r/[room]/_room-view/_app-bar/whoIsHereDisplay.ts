import { type Person, type WhoIsHereLetIn, peopleHeldBy } from '@/domain/receipt/roomSnapshot';

/** What the room says, under its bar and to a screen reader, while it's offline. */
export const OFFLINE_MESSAGE = 'Offline. Your changes will sync when you reconnect.';

/**
 * How the room shows who's here: the faces' ring colour, the people whose faces Share shows,
 * whether the room shows itself offline, whether the faces are frozen as they were when this phone
 * lost touch, and the status a screen reader hears. Reconnecting or offline, the faces are frozen:
 * those who were here a moment ago, or when the room went offline.
 */
export function whoIsHereDisplay(whoIsHere: WhoIsHereLetIn) {
  const people = peopleHeldBy(whoIsHere);
  switch (whoIsHere.status) {
    case 'opening':
      return {
        offline: false,
        frozen: false,
        people,
        known: false,
        ringColor: 'border-amber-400',
        // It can't tell yet who's here, so it says nothing until it can.
        status: '',
      };
    case 'online':
      return {
        offline: false,
        frozen: false,
        people,
        known: true,
        ringColor: 'border-emerald-500',
        status: howManyHere(people),
      };
    case 'reconnecting':
      return {
        offline: false,
        frozen: true,
        people,
        known: true,
        ringColor: 'border-amber-400',
        status: 'Reconnecting',
      };
    case 'offline':
      return {
        offline: true,
        frozen: true,
        people,
        known: true,
        ringColor: 'border-slate-400',
        status: OFFLINE_MESSAGE,
      };
  }
}

/** How many people, you among them, are here: "Only you here", or "3 people here". */
function howManyHere(others: readonly Person[]) {
  return others.length === 0 ? 'Only you here' : `${others.length + 1} people here`;
}
