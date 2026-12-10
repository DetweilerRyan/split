import type { RoomSnapshot } from '@/domain/receipt/roomSnapshot';

/**
 * How the room shows its connection: its label, the colours of its dot, text and the ring round
 * the faces in Share, what Share's name says of it, and whether the room shows itself offline.
 */
export function getConnectionStatusDisplay(status: RoomSnapshot['connection']['status']) {
  switch (status) {
    case 'connected':
      return {
        label: 'Connected',
        spoken: 'Connected',
        offline: false,
        indicatorColor: 'bg-emerald-500',
        textColor: 'text-emerald-700',
        ringColor: 'border-emerald-500',
      };
    case 'disconnected':
      return {
        label: 'Offline',
        spoken: 'Offline, changes will sync later',
        offline: true,
        indicatorColor: 'bg-rose-500',
        textColor: 'text-slate-500',
        ringColor: 'border-slate-400',
      };
    case 'reconnecting':
      return {
        label: 'Reconnecting',
        spoken: 'Reconnecting',
        offline: false,
        indicatorColor: 'bg-amber-400',
        textColor: 'text-slate-500',
        ringColor: 'border-amber-400',
      };
    case 'connecting':
      return {
        label: 'Connecting',
        spoken: 'Connecting',
        offline: false,
        indicatorColor: 'bg-amber-400',
        textColor: 'text-slate-500',
        ringColor: 'border-amber-400',
      };
  }
}
