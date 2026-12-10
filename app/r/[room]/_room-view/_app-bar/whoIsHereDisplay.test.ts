import { describe, expect, it } from 'vitest';
import { whoIsHereDisplay } from './whoIsHereDisplay';

const bea = { id: '1', name: 'Bea' };
const carlo = { id: '2', name: 'Carlo' };

describe('whoIsHereDisplay', () => {
  it('shows nobody, and says it is connecting, while the room opens', () => {
    expect(whoIsHereDisplay({ status: 'opening' })).toMatchObject({
      label: 'Connecting',
      offline: false,
      people: [],
      known: false,
      ringColor: 'border-amber-400',
      shareName: 'Share. Connecting',
    });
  });

  it('shows the people here, in a green ring, while online', () => {
    expect(whoIsHereDisplay({ status: 'online', here: [bea, carlo] })).toMatchObject({
      label: 'Connected',
      offline: false,
      people: [bea, carlo],
      ringColor: 'border-emerald-500',
      shareName: 'Share. Connected, 3 people here',
    });
  });

  it('keeps the people here, in an amber ring, while reconnecting', () => {
    expect(whoIsHereDisplay({ status: 'reconnecting', here: [bea] })).toMatchObject({
      label: 'Reconnecting',
      offline: false,
      people: [bea],
      ringColor: 'border-amber-400',
      shareName: 'Share. Reconnecting, 2 people here',
    });
  });

  it('shows who were here, in a grey ring, while offline', () => {
    expect(whoIsHereDisplay({ status: 'offline', wereHere: [bea, carlo] })).toMatchObject({
      label: 'Offline',
      offline: true,
      people: [bea, carlo],
      ringColor: 'border-slate-400',
      shareName: 'Share. Offline, 3 people were here',
    });
  });

  it('asks you to invite the table while you are alone', () => {
    expect(whoIsHereDisplay({ status: 'online', here: [] }).shareName).toBe(
      'Share. Invite the table. Connected, only you here',
    );
    expect(whoIsHereDisplay({ status: 'offline', wereHere: [] }).shareName).toBe(
      'Share. Invite the table. Offline, only you were here',
    );
  });
});
