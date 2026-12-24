import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { type Person, type WhoIsHere, peopleHeldBy } from '@/domain/receipt/roomSnapshot';

import { type RoomSignal, nextWhoIsHere } from './whoIsHere';

/** Other people as the server's list might read at any moment. */
const others: fc.Arbitrary<readonly Person[]> = fc.array(
  fc.record({ id: fc.nat().map(String), name: fc.string() }),
  { maxLength: 5 },
);

/** Who's here, in every state a room can be in. */
const whoIsHere: fc.Arbitrary<WhoIsHere> = fc.oneof(
  fc.constant({ status: 'opening' } as const),
  others.map((here) => ({ status: 'online', here }) as const),
  others.map((here) => ({ status: 'reconnecting', here }) as const),
  others.map((wereHere) => ({ status: 'offline', wereHere }) as const),
  fc.constant({ status: 'full' } as const),
);

/** What the connection says when it goes down, or has been down a while. */
const down: fc.Arbitrary<RoomSignal> = fc
  .constantFrom('disconnected', 'lost')
  .map((kind) => ({ kind }));

/** Anything the room's connection or its list might say. */
const signal: fc.Arbitrary<RoomSignal> = fc
  .constantFrom('inRoom', 'disconnected', 'lost', 'refused')
  .map((kind) => ({ kind }));

describe('nextWhoIsHere', () => {
  it("is online with exactly the others on the server's list once the phone is in the room, whatever it was", () => {
    fc.assert(
      fc.property(whoIsHere, others, (before, reading) => {
        expect(nextWhoIsHere(before, { kind: 'inRoom' }, reading)).toStrictEqual({
          status: 'online',
          here: reading,
        });
      }),
    );
  });

  it('leaves an offline or full room unchanged while the connection is down', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          others.map((wereHere) => ({ status: 'offline', wereHere }) as const),
          fc.constant({ status: 'full' } as const),
        ),
        down,
        others,
        (before, next, reading) => {
          expect(nextWhoIsHere(before, next, reading)).toBe(before);
        },
      ),
    );
  });

  it('holds the same people, in the same order, however the connection goes down', () => {
    fc.assert(
      fc.property(whoIsHere, down, others, (before, next, reading) => {
        expect(peopleHeldBy(nextWhoIsHere(before, next, reading))).toStrictEqual(
          peopleHeldBy(before),
        );
      }),
    );
  });

  it("reads the server's list only once the phone is in the room", () => {
    fc.assert(
      fc.property(
        whoIsHere,
        fc.constantFrom('disconnected', 'lost', 'refused').map((kind) => ({ kind })),
        others,
        others,
        (before, next, reading, another) => {
          expect(nextWhoIsHere(before, next, reading)).toStrictEqual(
            nextWhoIsHere(before, next, another),
          );
        },
      ),
    );
  });

  it('is full exactly when a full room turned the phone away and it has not been in the room since', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(signal, others), { maxLength: 30 }), (steps) => {
        let now: WhoIsHere = { status: 'opening' };
        let shutOut = false;
        for (const [next, reading] of steps) {
          now = nextWhoIsHere(now, next, reading);
          if (next.kind === 'refused') shutOut = true;
          if (next.kind === 'inRoom') shutOut = false;
          expect(now.status === 'full').toBe(shutOut);
        }
      }),
    );
  });

  it('is offline only after the connection is lost, and until the phone is back in the room or turned away', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(signal, others), { maxLength: 30 }), (steps) => {
        let now: WhoIsHere = { status: 'opening' };
        for (const [next, reading] of steps) {
          const before = now;
          now = nextWhoIsHere(now, next, reading);
          if (before.status !== 'offline' && now.status === 'offline') {
            expect(next.kind).toBe('lost');
          }
          if (before.status === 'offline' && now.status !== 'offline') {
            expect(['inRoom', 'refused']).toContain(next.kind);
          }
        }
      }),
    );
  });
});
