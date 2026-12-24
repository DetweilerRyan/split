import { describe, expect, it } from 'vitest';

import type { WhoIsHere } from '@/domain/receipt/roomSnapshot';

import { LOST_AFTER_MS, nextWhoIsHere } from './whoIsHere';

const bea = { id: '1', name: 'Bea' };
const carlo = { id: '2', name: 'Carlo' };
const dana = { id: '3', name: 'Dana' };

const opening: WhoIsHere = { status: 'opening' };
const online: WhoIsHere = { status: 'online', here: [bea, carlo] };
const reconnecting: WhoIsHere = { status: 'reconnecting', here: [bea, carlo] };
const offline: WhoIsHere = { status: 'offline', wereHere: [bea, carlo] };
const full: WhoIsHere = { status: 'full' };

describe('nextWhoIsHere', () => {
  it.each([
    ['opening', opening],
    ['online', online],
    ['reconnecting', reconnecting],
    ['offline', offline],
    ['full', full],
  ])(
    "is online with the others on the server's list once the phone is in the room, from %s",
    (_case, before) => {
      expect(nextWhoIsHere(before, { kind: 'inRoom' }, [carlo, dana])).toStrictEqual({
        status: 'online',
        here: [carlo, dana],
      });
    },
  );

  it('is online with nobody when the phone is alone in the room', () => {
    expect(nextWhoIsHere(online, { kind: 'inRoom' }, [])).toStrictEqual({
      status: 'online',
      here: [],
    });
  });

  it('keeps who was here a moment ago while reconnecting, whatever the list reads now', () => {
    expect(nextWhoIsHere(online, { kind: 'disconnected' }, [dana])).toStrictEqual({
      status: 'reconnecting',
      here: [bea, carlo],
    });
  });

  it('is still reconnecting, with the same people, when the connection drops again', () => {
    expect(nextWhoIsHere(reconnecting, { kind: 'disconnected' }, [dana])).toStrictEqual(
      reconnecting,
    );
  });

  it('stays opening when the connection drops before the room ever opened', () => {
    expect(nextWhoIsHere(opening, { kind: 'disconnected' }, [dana])).toStrictEqual(opening);
  });

  it.each([
    ['offline', offline],
    ['full', full],
  ])('stays %s, unchanged, when the connection drops', (_case, before) => {
    expect(nextWhoIsHere(before, { kind: 'disconnected' }, [dana])).toStrictEqual(before);
  });

  it.each([
    ['online', online],
    ['reconnecting', reconnecting],
  ])('goes offline once the connection is lost, with who was here, from %s', (_case, before) => {
    expect(nextWhoIsHere(before, { kind: 'lost' }, [dana])).toStrictEqual({
      status: 'offline',
      wereHere: [bea, carlo],
    });
  });

  it('goes offline with nobody when the room never opened', () => {
    expect(nextWhoIsHere(opening, { kind: 'lost' }, [dana])).toStrictEqual({
      status: 'offline',
      wereHere: [],
    });
  });

  it.each([
    ['offline', offline],
    ['full', full],
  ])('stays %s, unchanged, when the connection is lost', (_case, before) => {
    expect(nextWhoIsHere(before, { kind: 'lost' }, [dana])).toStrictEqual(before);
  });

  it.each([
    ['opening', opening],
    ['online', online],
    ['reconnecting', reconnecting],
    ['offline', offline],
    ['full', full],
  ])('is full once a full room turns the phone away while %s', (_case, before) => {
    expect(nextWhoIsHere(before, { kind: 'refused' }, [dana])).toStrictEqual(full);
  });
});

describe('LOST_AFTER_MS', () => {
  it('counts a connection as lost after 5 seconds', () => {
    expect(LOST_AFTER_MS).toBe(5_000);
  });
});
