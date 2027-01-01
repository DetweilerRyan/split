import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import type { Scheduler } from '@/utils/scheduler';
import { fakeScheduler } from '@/utils/scheduler.testing';

import { type RoomDocServer, type SyncRoomDocConfig, syncRoomDoc } from './roomDocSync';
import { fakeRoomDocServer, peopleIn } from './roomDocSync.testing';

/** Lets every push already started finish. */
async function settled(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

const waits: SyncRoomDocConfig = { retryAfterMs: [100, 250], thenEveryMs: 2000 };

/**
 * What happens next:
 * - a phone sets or deletes a name;
 * - the network drops or comes back;
 * - the server refuses the next push it's sent, or fails it;
 * - time passes, so a wait before a failed push goes again may end;
 * - every push under way gets its answer. Without that last, edits pile up on a push in flight.
 */
type Step =
  | {
      readonly kind: 'edit';
      readonly phone: 0 | 1 | 2;
      readonly key: string;
      readonly name: string | null;
    }
  | { readonly kind: 'offline' }
  | { readonly kind: 'online' }
  | { readonly kind: 'refuse' }
  | { readonly kind: 'fail' }
  | { readonly kind: 'wait'; readonly ms: number }
  | { readonly kind: 'settle' };

const step: fc.Arbitrary<Step> = fc.oneof(
  {
    arbitrary: fc.record({
      kind: fc.constant('edit'),
      phone: fc.constantFrom(0, 1, 2),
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
  { arbitrary: fc.constant({ kind: 'refuse' } as const), weight: 1 },
  { arbitrary: fc.constant({ kind: 'fail' } as const), weight: 1 },
  {
    // A millisecond short of the first wait, each wait, and the longest.
    arbitrary: fc.record({ kind: fc.constant('wait'), ms: fc.constantFrom(99, 100, 250, 2000) }),
    weight: 2,
  },
  { arbitrary: fc.constant({ kind: 'settle' } as const), weight: 2 },
);

/**
 * A phone syncing with `server`, and what a test sees of it from outside: the edits it makes, and
 * what the server answers each push it sends.
 */
function phoneOn(server: RoomDocServer, scheduler: Pick<Scheduler, 'after'>, clientID: number) {
  const doc = new Y.Doc();
  // Yjs picks an id at random, and the same input should make the same documents each run.
  doc.clientID = clientID;
  const seen = {
    refusals: 0,
    failures: 0,
    editedSincePush: false,
    // Whether the server refused this phone's last push, with no edit made since it was sent.
    resting: false,
    pushesWhileResting: 0,
  };
  const told = { refusals: 0, failures: 0 };

  const sync = syncRoomDoc(
    doc,
    waits,
    {
      server: {
        watch: server.watch,
        push: async (update) => {
          if (seen.resting) seen.pushesWhileResting += 1;
          seen.editedSincePush = false;
          return server.push(update).then(
            (answer) => {
              if (answer.kind === 'refused') {
                seen.refusals += 1;
                seen.resting = !seen.editedSincePush;
              }
              return answer;
            },
            (error: unknown) => {
              seen.failures += 1;
              throw error;
            },
          );
        },
      },
      scheduler,
    },
    {
      serverDoc: () => {},
      refused: () => {
        told.refusals += 1;
      },
      failed: () => {
        told.failures += 1;
      },
    },
  );

  /** Sets `key` to `name`, or deletes it for null. */
  function edit(key: string, name: string | null): void {
    const people = doc.getMap('people');
    // Deleting a name that isn't there changes nothing, so it's no edit.
    if (name === null && !people.has(key)) return;
    seen.editedSincePush = true;
    seen.resting = false;
    if (name === null) people.delete(key);
    else people.set(key, name);
  }

  return { doc, sync, seen, told, edit };
}

describe('phones syncing one room', () => {
  it('all hold what the server holds once it takes pushes again and the waits have run, whatever happened and in whatever order', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(step, { maxLength: 30 }), async (steps) => {
        const { server, room, net, online } = fakeRoomDocServer();
        const scheduler = fakeScheduler();
        const phones = [
          phoneOn(server, scheduler, 1),
          phoneOn(server, scheduler, 2),
          phoneOn(server, scheduler, 3),
        ] as const;

        for (const next of steps) {
          if (next.kind === 'offline') net.offline = true;
          else if (next.kind === 'online') online();
          else if (next.kind === 'refuse') net.refusals += 1;
          else if (next.kind === 'fail') net.failures += 1;
          else if (next.kind === 'wait') scheduler.advance(next.ms);
          else if (next.kind === 'settle') await settled();
          else phones[next.phone].edit(next.key, next.name);
        }
        // The server takes pushes again, the network is back, and every wait runs out.
        net.refusals = 0;
        net.failures = 0;
        online();
        await settled();
        scheduler.advance(waits.thenEveryMs);
        await settled();

        for (const { sync, seen, told } of phones) {
          // A refused push rests until its phone's next edit, and nothing else sends it again.
          expect(seen.pushesWhileResting).toBe(0);
          // Every other push has gone, a failed one among them.
          expect(sync.idle()).toBe(!seen.resting);
          expect(told).toStrictEqual({ refusals: seen.refusals, failures: seen.failures });
        }
        expect(scheduler.pending()).toBe(0);

        // Each resting phone's next edit takes what it held with it.
        for (const [index, { seen, edit }] of phones.entries()) {
          if (seen.resting) edit(`next ${index}`, 'Di');
        }
        await settled();

        for (const { doc, sync } of phones) {
          expect(peopleIn(doc)).toStrictEqual(peopleIn(room));
          expect(sync.idle()).toBe(true);
        }
      }),
    );
  });
});
