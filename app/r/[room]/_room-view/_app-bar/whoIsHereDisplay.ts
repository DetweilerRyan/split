import type { Person, WhoIsHere } from '@/domain/receipt/roomSnapshot';

/**
 * How the room shows who's here: the faces' ring colour, the people whose faces Share shows,
 * whether the room shows itself offline, and Share's accessible name. Offline, the faces are
 * those who were here when the room went offline.
 */
export function whoIsHereDisplay(whoIsHere: WhoIsHere) {
  switch (whoIsHere.status) {
    case 'opening':
      return {
        offline: false,
        people: [],
        known: false,
        ringColor: 'border-amber-400',
        shareName: 'Share. Connecting',
      };
    case 'online':
      return {
        offline: false,
        people: whoIsHere.here,
        known: true,
        ringColor: 'border-emerald-500',
        shareName: shareName('Connected', whoIsHere.here, 'here'),
      };
    case 'reconnecting':
      return {
        offline: false,
        people: whoIsHere.here,
        known: true,
        ringColor: 'border-amber-400',
        shareName: shareName('Reconnecting', whoIsHere.here, 'here'),
      };
    case 'offline':
      return {
        offline: true,
        people: whoIsHere.wereHere,
        known: true,
        ringColor: 'border-slate-400',
        shareName: shareName('Offline', whoIsHere.wereHere, 'were here'),
      };
  }
}

/**
 * Share's accessible name: the connection, then how many people, you among them, are or were here.
 * Alone, it also says "Invite the table", the word Share shows.
 */
function shareName(connection: string, others: readonly Person[], verb: 'here' | 'were here') {
  if (others.length === 0) return `Share. Invite the table. ${connection}, only you ${verb}`;
  return `Share. ${connection}, ${others.length + 1} people ${verb}`;
}
