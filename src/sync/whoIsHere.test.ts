import { describe, expect, it } from 'vitest';
import type { WhoIsHere } from '@/domain/receipt/roomSnapshot';
import { type LiveblocksStatus, nextWhoIsHere } from './whoIsHere';

const bea = { id: '1', name: 'Bea' };
const carlo = { id: '2', name: 'Carlo' };
const dana = { id: '3', name: 'Dana' };

const opening: WhoIsHere = { status: 'opening' };
const online: WhoIsHere = { status: 'online', here: [bea, carlo] };
const offline: WhoIsHere = { status: 'offline', wereHere: [bea, carlo] };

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
});
