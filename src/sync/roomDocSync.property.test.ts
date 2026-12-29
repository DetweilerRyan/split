import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import { fakeScheduler } from '@/utils/scheduler.testing';

import { syncRoomDoc } from './roomDocSync';
import { fakeRoomDocServer, peopleIn } from './roomDocSync.testing';

/** Lets every push already started finish. */
async function settled(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * What happens next: a phone sets or deletes a name, the network drops or comes back, or every
 * push under way gets its answer. Without that last, edits pile up on a push in flight.
 */
type Step =
  | {
      readonly kind: 'edit';
      readonly phone: number;
      readonly key: string;
      readonly name: string | null;
    }
  | { readonly kind: 'offline' }
  | { readonly kind: 'online' }
  | { readonly kind: 'settle' };

const step: fc.Arbitrary<Step> = fc.oneof(
  {
    arbitrary: fc.record({
      kind: fc.constant('edit'),
      phone: fc.nat({ max: 2 }),
      // Few keys, so phones often write and delete the same one without hearing each other.
      key: fc.constantFrom('a', 'b', 'c'),
      name: fc.oneof(
        { arbitrary: fc.constantFrom('Ana', 'Bob', 'Cy'), weight: 3 },
        { arbitrary: fc.constant(null), weight: 1 },
      ),
    }),
    weight: 6,
  },
  { arbitrary: fc.constant({ kind: 'offline' } as const), weight: 1 },
  { arbitrary: fc.constant({ kind: 'online' } as const), weight: 1 },
  { arbitrary: fc.constant({ kind: 'settle' } as const), weight: 2 },
);

describe('phones syncing one room', () => {
  it('all hold what the server holds once the network is back, whatever they did and in whatever order', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(step, { maxLength: 20 }), async (steps) => {
        const { server, room, net, online } = fakeRoomDocServer();
        const phones = [1, 2, 3].map((clientID) => {
          const doc = new Y.Doc();
          // Yjs picks an id at random, and the same input should make the same documents each run.
          doc.clientID = clientID;
          const sync = syncRoomDoc(
            doc,
            server,
            { serverDoc: () => {}, refused: () => {}, failed: () => {} },
            fakeScheduler(),
          );
          return { doc, sync };
        });

        for (const next of steps) {
          if (next.kind === 'offline') net.offline = true;
          else if (next.kind === 'online') online();
          else if (next.kind === 'settle') await settled();
          else if (next.name === null) phones[next.phone]!.doc.getMap('people').delete(next.key);
          else phones[next.phone]!.doc.getMap('people').set(next.key, next.name);
        }
        online();
        await settled();
        await settled();

        for (const { doc, sync } of phones) {
          expect(peopleIn(doc)).toStrictEqual(peopleIn(room));
          expect(sync.idle()).toBe(true);
        }
      }),
    );
  });
});
