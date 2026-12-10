import { describe, expect, it } from 'vitest';
import { getConnectionStatusDisplay } from './connectionStatus';

describe('connection status display', () => {
  it.each([
    [
      'connecting',
      'Connecting',
      'Connecting',
      false,
      'bg-amber-400',
      'text-slate-500',
      'border-amber-400',
    ],
    [
      'connected',
      'Connected',
      'Connected',
      false,
      'bg-emerald-500',
      'text-emerald-700',
      'border-emerald-500',
    ],
    [
      'reconnecting',
      'Reconnecting',
      'Reconnecting',
      false,
      'bg-amber-400',
      'text-slate-500',
      'border-amber-400',
    ],
    [
      'disconnected',
      'Offline',
      'Offline, changes will sync later',
      true,
      'bg-rose-500',
      'text-slate-500',
      'border-slate-400',
    ],
  ] as const)(
    'maps %s to its display state',
    (status, label, spoken, offline, indicatorColor, textColor, ringColor) => {
      expect(getConnectionStatusDisplay(status)).toEqual({
        label,
        spoken,
        offline,
        indicatorColor,
        textColor,
        ringColor,
      });
    },
  );
});
