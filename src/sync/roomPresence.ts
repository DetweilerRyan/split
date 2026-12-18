import type { ParticipantId } from '@/domain/receipt/roomSnapshot';
import type { Scheduler } from '@/utils/scheduler';

import type { ConvexRoom, Here } from './convexRoomServer';
import { hereKeeper } from './hereKeeper';
import { type PhonePage, followPhone } from './phoneSignals';

/** How long after a check a touch asks for none, in milliseconds, so tapping doesn't flood the server. */
const CHECKED_FOR_MS = 2_000;
/**
 * How long a hidden page keeps saying it's here. Past it the phone goes quiet, and the server takes
 * it off: a tab left open would otherwise call the server 720 times an hour for good.
 */
const HIDDEN_FOR_MS = 2 * 60_000;
/** How long `stop` waits for the answer to what was last said before it leaves anyway. */
const LAST_ANSWER_MS = 1_000;

export type RoomPresenceDeps = {
  readonly server: Pick<
    ConvexRoom,
    'sayHere' | 'leave' | 'isConnected' | 'isConnecting' | 'hurry' | 'drop'
  >;
  readonly page: PhonePage;
  readonly scheduler: Scheduler;
  /** Told each time the server can't be told. The phone tries again by itself. */
  readonly onError: (error: unknown) => void;
};

/**
 * Keeps `phone` on the room's list as `person`, or as nobody yet with null, until stopped. It also
 * keeps the connection alive: each thing the phone says about itself checks it, or replaces it.
 * roomPresence.readme.md says how the parts fit.
 */
export function joinRoomPresence(
  { phone, person }: { readonly phone: string; readonly person: ParticipantId | null },
  { server, page, scheduler, onError }: RoomPresenceDeps,
) {
  let checkedAt = -Infinity;
  let cancelQuiet: (() => void) | null = null;
  const keeper = hereKeeper(person, {
    say: (now: ParticipantId | null) => server.sayHere(phone, now),
    scheduler,
    onError,
  });

  function check() {
    cancelQuiet?.();
    checkedAt = scheduler.now();
    keeper.now();
  }
  function leave() {
    server.leave(phone).catch(onError);
  }

  const stopFollowing = followPhone(page, {
    onOnline() {
      server.hurry();
      server.drop();
      check();
    },
    // The old connection may still work, so only a check that goes unanswered drops it.
    onNetworkChange() {
      server.hurry();
      check();
    },
    onWake() {
      server.hurry();
      // One that's still opening is left to: a page shown again may wake twice.
      if (!server.isConnected() && !server.isConnecting()) server.drop();
      check();
    },
    onHide() {
      cancelQuiet?.();
      cancelQuiet = scheduler.after(HIDDEN_FOR_MS, () => keeper.pause());
    },
    onStir() {
      if (scheduler.now() - checkedAt >= CHECKED_FOR_MS) check();
    },
    onLeave: leave,
  });

  return {
    /** Says who the phone's person is, such as once they've joined. */
    as: (next: ParticipantId | null) => keeper.as(next),
    /**
     * Takes the phone off the list, and stops. It leaves once the server has answered what the
     * phone last said, which would otherwise put it back, or after a second without that answer:
     * one asked on a connection since closed never comes.
     */
    stop() {
      stopFollowing();
      cancelQuiet?.();
      const { promise: waited, resolve } = Promise.withResolvers<undefined>();
      const cancel = scheduler.after(LAST_ANSWER_MS, () => resolve(undefined));
      void Promise.race([keeper.stop(), waited]).then(() => {
        cancel();
        leave();
      });
    },
  };
}

/**
 * Who's on the room's list as a phone sees it: each person once, however many phones they have, and
 * how many phones nobody has joined on. Null until the list holds the phone itself. Until then it
 * may hold phones that left long ago: the first thing a phone says also takes those off.
 */
export function peopleOn(
  here: readonly Here[],
): { readonly people: readonly string[]; readonly unnamed: number } | null {
  if (!here.some(({ mine }) => mine)) return null;
  const named = here.flatMap(({ person }) => (person === null ? [] : [person]));
  return { people: [...new Set(named)], unnamed: here.length - named.length };
}
