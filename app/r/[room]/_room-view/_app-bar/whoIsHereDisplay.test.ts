import { describe, expect, it } from 'vitest';
import { whoIsHereDisplay } from './whoIsHereDisplay';

const bea = { id: '1', name: 'Bea' };
const carlo = { id: '2', name: 'Carlo' };

describe('whoIsHereDisplay', () => {
  it('shows nobody, and says nothing yet, while the room opens', () => {
    expect(whoIsHereDisplay({ status: 'opening' })).toMatchObject({
      offline: false,
      people: [],
      known: false,
      ringColor: 'border-amber-400',
      status: '',
    });
  });

  it('shows the people here, in a green ring, saying how many, while online', () => {
    expect(whoIsHereDisplay({ status: 'online', here: [bea, carlo] })).toMatchObject({
      offline: false,
      people: [bea, carlo],
      ringColor: 'border-emerald-500',
      status: '3 people here',
    });
  });

  it('keeps the people here, in an amber ring, saying it is reconnecting', () => {
    expect(whoIsHereDisplay({ status: 'reconnecting', here: [bea] })).toMatchObject({
      offline: false,
      people: [bea],
      ringColor: 'border-amber-400',
      status: 'Reconnecting. 2 people were here a moment ago.',
    });
  });

  it('shows who were here, in a grey ring, saying changes wait, while offline', () => {
    expect(whoIsHereDisplay({ status: 'offline', wereHere: [bea, carlo] })).toMatchObject({
      offline: true,
      people: [bea, carlo],
      ringColor: 'border-slate-400',
      status: 'Offline. 3 people were here. Your changes will sync when you reconnect.',
    });
  });

  it('says only you are here while you are alone online', () => {
    expect(whoIsHereDisplay({ status: 'online', here: [] }).status).toBe('Only you here');
  });

  it('leaves the count out while reconnecting alone', () => {
    expect(whoIsHereDisplay({ status: 'reconnecting', here: [] }).status).toBe('Reconnecting');
  });

  it('leaves the count out while offline alone', () => {
    expect(whoIsHereDisplay({ status: 'offline', wereHere: [] }).status).toBe(
      'Offline. Your changes will sync when you reconnect.',
    );
  });
});
