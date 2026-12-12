import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { roomIdSchema } from '@/domain/room/roomId';
import { RoomLoadError, createRoomLoads } from './roomLoads';

/** Opens of three rooms, each through one of three loaders, which resolve or fail. */
const opens = fc.array(
  fc.record({
    room: fc.constantFrom('split-a', 'split-b', 'split-c'),
    loader: fc.nat({ max: 2 }),
    fails: fc.boolean(),
  }),
  { maxLength: 30 },
);

describe('createRoomLoads', () => {
  it('gives every open of a room, while it loads and after, its first open’s promise, which alone calls a loader', async () => {
    await fc.assert(
      fc.asyncProperty(opens, async (sequence) => {
        const open = createRoomLoads<string>();
        const calls: string[] = [];
        const first = new Map<
          string,
          { readonly label: string; readonly fails: boolean; readonly pending: Promise<string> }
        >();
        // Every open starts before any load settles, so each overlaps the room's first.
        const pendings = sequence.map(({ room, loader, fails }, index) => {
          const label = `${room} by loader ${loader}, open ${index}`;
          const pending = open(roomIdSchema.parse(room), () => {
            calls.push(label);
            return fails ? Promise.reject(new Error(label)) : Promise.resolve(label);
          });
          if (!first.has(room)) first.set(room, { label, fails, pending });
          // Settled into a value now, so a failed load is handled before its turn below.
          const outcome = pending.then(
            (value) => ({ value }),
            (error: unknown) => ({
              error,
              isRoomLoadError: error instanceof RoomLoadError,
              // A getter over a private field, not an own property, so `toEqual` wouldn't compare it.
              roomId: error instanceof RoomLoadError ? error.roomId : undefined,
            }),
          );
          return { room, pending, outcome };
        });

        for (const { room, pending, outcome } of pendings) {
          const expected = first.get(room);

          expect(pending).toBe(expected?.pending);
          // Awaited by hand: Vitest keeps every `.resolves` and `.rejects`, which a soak's runs
          // pile up until the heap runs out.
          expect(await outcome).toEqual(
            expected?.fails === true
              ? {
                  error: new RoomLoadError(roomIdSchema.parse(room), {
                    cause: new Error(expected.label),
                  }),
                  isRoomLoadError: true,
                  roomId: room,
                }
              : { value: expected?.label },
          );
        }
        // An open after every load has settled still gets the room's first promise.
        for (const [room, { pending }] of first) {
          expect(open(roomIdSchema.parse(room), () => Promise.resolve('late'))).toBe(pending);
        }
        expect(calls).toEqual([...first.values()].map(({ label }) => label));
      }),
    );
  });
});
