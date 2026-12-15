import { describe, expect, it } from 'vitest';

import type { WhoIsHere } from '@/domain/receipt/roomSnapshot';

import { type LiveblocksStatus, type RoomSignal, nextWhoIsHere } from './whoIsHere';

const bea = { id: '1', name: 'Bea' };
const carlo = { id: '2', name: 'Carlo' };
const dana = { id: '3', name: 'Dana' };

const opening: WhoIsHere = { status: 'opening' };
const online: WhoIsHere = { status: 'online', here: [bea, carlo] };
const offline: WhoIsHere = { status: 'offline', wereHere: [bea, carlo] };
const full: WhoIsHere = { status: 'full' };

/** The error Liveblocks sends when a full room turns a phone away. */
const roomIsFull: RoomSignal = { kind: 'connectionError', code: 4005 };

describe('nextWhoIsHere', () => {
  it.each(['initial', 'connecting'] as const)('is opening while Liveblocks is %s', (status) => {
    expect(nextWhoIsHere(opening, { kind: 'status', status }, [bea])).toStrictEqual(opening);
  });

  it('is online with the others the awareness reads once connected', () => {
    expect(nextWhoIsHere(opening, { kind: 'status', status: 'connected' }, [bea])).toStrictEqual({
      status: 'online',
      here: [bea],
    });
  });

  it('follows the awareness while online', () => {
    expect(nextWhoIsHere(online, { kind: 'awarenessChanged' }, [carlo, dana])).toStrictEqual({
      status: 'online',
      here: [carlo, dana],
    });
  });

  it('keeps who was here while reconnecting, before the connection is lost', () => {
    const reconnecting = nextWhoIsHere(online, { kind: 'status', status: 'reconnecting' }, []);
    expect(reconnecting).toStrictEqual({ status: 'reconnecting', here: [bea, carlo] });
    expect(nextWhoIsHere(reconnecting, { kind: 'awarenessChanged' }, [dana])).toStrictEqual(
      reconnecting,
    );
  });

  it('goes offline once the connection is lost, frozen as it stood, though Liveblocks forgot them', () => {
    const reconnecting: WhoIsHere = { status: 'reconnecting', here: [bea, carlo] };
    expect(
      nextWhoIsHere(reconnecting, { kind: 'lostConnection', event: 'lost' }, []),
    ).toStrictEqual(offline);
  });

  it('stays offline, unchanged, while the awareness changes or Liveblocks keeps retrying', () => {
    expect(nextWhoIsHere(offline, { kind: 'awarenessChanged' }, [dana])).toStrictEqual(offline);
    expect(nextWhoIsHere(offline, { kind: 'status', status: 'connecting' }, [dana])).toStrictEqual(
      offline,
    );
    expect(nextWhoIsHere(offline, { kind: 'status', status: 'reconnecting' }, [])).toStrictEqual(
      offline,
    );
  });

  it('is online again with the list refreshed once the connection is restored', () => {
    expect(
      nextWhoIsHere(offline, { kind: 'lostConnection', event: 'restored' }, [carlo, dana]),
    ).toStrictEqual({ status: 'online', here: [carlo, dana] });
    expect(nextWhoIsHere(offline, { kind: 'status', status: 'connected' }, [])).toStrictEqual({
      status: 'online',
      here: [],
    });
  });

  it.each([
    ['fails', { kind: 'lostConnection', event: 'failed' }],
    ['is disconnected', { kind: 'status', status: 'disconnected' }],
  ] as const)('stays offline with the frozen list when Liveblocks %s', (_case, signal) => {
    expect(nextWhoIsHere(offline, signal, [dana])).toStrictEqual(offline);
  });

  it('goes offline from online when Liveblocks gives up at once, with who was here', () => {
    expect(
      nextWhoIsHere(
        online,
        { kind: 'status', status: 'disconnected' satisfies LiveblocksStatus },
        [],
      ),
    ).toStrictEqual(offline);
  });

  it('goes offline with nobody when the room never opened', () => {
    expect(nextWhoIsHere(opening, { kind: 'lostConnection', event: 'lost' }, [bea])).toStrictEqual({
      status: 'offline',
      wereHere: [],
    });
  });

  it.each([
    ['opening', opening],
    ['online', online],
    ['reconnecting', { status: 'reconnecting', here: [bea] } as const],
    ['offline', offline],
  ] as const)('is full once a full room turns the phone away while %s', (_case, before) => {
    expect(nextWhoIsHere(before, roomIsFull, [dana])).toStrictEqual(full);
  });

  it.each([
    ['disconnected', { kind: 'status', status: 'disconnected' }],
    ['connecting', { kind: 'status', status: 'connecting' }],
    ['reconnecting', { kind: 'status', status: 'reconnecting' }],
    ['lost', { kind: 'lostConnection', event: 'lost' }],
    ['failed', { kind: 'lostConnection', event: 'failed' }],
    ['awareness changing', { kind: 'awarenessChanged' }],
    ['another error', { kind: 'connectionError', code: 4001 }],
  ] as const)('stays full after Liveblocks says %s', (_case, signal) => {
    expect(nextWhoIsHere(full, signal, [dana])).toStrictEqual(full);
  });

  it('is online again once the connection is back after the room was full', () => {
    expect(nextWhoIsHere(full, { kind: 'status', status: 'connected' }, [dana])).toStrictEqual({
      status: 'online',
      here: [dana],
    });
    expect(
      nextWhoIsHere(full, { kind: 'lostConnection', event: 'restored' }, [dana]),
    ).toStrictEqual({ status: 'online', here: [dana] });
  });

  it.each([-1, 4001, 4006, 4999])(
    "changes nothing for a connection error that isn't a full room's, code %i",
    (code) => {
      expect(nextWhoIsHere(online, { kind: 'connectionError', code }, [dana])).toStrictEqual(
        online,
      );
    },
  );
});
