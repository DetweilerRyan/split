import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { roomIdSchema } from '@/domain/room/roomId';
import { createRoomLoads } from './roomLoads';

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
  it('settles every open of a room as that room’s first open, which alone calls a loader', async () => {
    await fc.assert(
      fc.asyncProperty(opens, async (sequence) => {
        const open = createRoomLoads<string>();
        const calls: string[] = [];
        const first = new Map<string, { readonly label: string; readonly fails: boolean }>();
        for (const [index, { room, loader, fails }] of sequence.entries()) {
          const label = `${room} by loader ${loader}, open ${index}`;
          if (!first.has(room)) first.set(room, { label, fails });
          const pending = open(roomIdSchema.parse(room), () => {
            calls.push(label);
            return fails ? Promise.reject(new Error(label)) : Promise.resolve(label);
          });
          const expected = first.get(room);

          await (expected?.fails === true
            ? expect(pending).rejects.toEqual(
                new Error('Could not open this receipt room.', {
                  cause: new Error(expected.label),
                }),
              )
            : expect(pending).resolves.toBe(expected?.label));
        }

        expect(calls).toEqual([...first.values()].map(({ label }) => label));
      }),
    );
  });
});
