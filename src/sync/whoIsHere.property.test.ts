import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Person, WhoIsHere } from '@/domain/receipt/roomSnapshot';
import { type RoomSignal, nextWhoIsHere } from './whoIsHere';

/** Other people as the awareness might read them at any moment. */
const others = fc.array(fc.record({ id: fc.nat().map(String), name: fc.string() }), {
  maxLength: 5,
});

/** Anything Liveblocks might say, in any order, as each status, event and awareness change. */
const signal: fc.Arbitrary<RoomSignal> = fc.oneof(
  fc
    .constantFrom('initial', 'connecting', 'connected', 'reconnecting', 'disconnected')
    .map((status) => ({ kind: 'status', status }) as const),
  fc
    .constantFrom('lost', 'restored', 'failed')
    .map((event) => ({ kind: 'lostConnection', event }) as const),
  fc.constant({ kind: 'awarenessChanged' } as const),
);

/** Whether `signal` brings the connection back, the only thing that ends being offline. */
function reconnects(next: RoomSignal) {
  return (
    (next.kind === 'status' && next.status === 'connected') ||
    (next.kind === 'lostConnection' && next.event === 'restored')
  );
}

describe('nextWhoIsHere', () => {
  it('never changes who were here while offline, until the connection is back', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(signal, others), { maxLength: 30 }), (steps) => {
        let whoIsHere: WhoIsHere = { status: 'opening' };
        for (const [next, reading] of steps) {
          const before = whoIsHere;
          whoIsHere = nextWhoIsHere(whoIsHere, next, reading);
          if (before.status === 'offline' && !reconnects(next)) {
            expect(whoIsHere).toStrictEqual(before);
          }
        }
      }),
    );
  });

  it('follows the awareness only while online, and always once the connection is back', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(signal, others), { maxLength: 30 }), (steps) => {
        let whoIsHere: WhoIsHere = { status: 'opening' };
        for (const [next, reading] of steps) {
          const wasOnline = whoIsHere.status === 'online';
          const before: readonly Person[] | null =
            whoIsHere.status === 'reconnecting' ? whoIsHere.here : null;
          whoIsHere = nextWhoIsHere(whoIsHere, next, reading);
          if (wasOnline && next.kind === 'awarenessChanged') {
            expect(whoIsHere).toStrictEqual({ status: 'online', here: reading });
          }
          if (reconnects(next)) {
            expect(whoIsHere).toStrictEqual({ status: 'online', here: reading });
          }
          if (whoIsHere.status === 'reconnecting' && before !== null) {
            expect(whoIsHere.here).toBe(before);
          }
        }
      }),
    );
  });
});
