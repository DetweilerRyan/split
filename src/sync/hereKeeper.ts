import type { Scheduler } from '@/utils/scheduler';

/** How long a phone waits before it says again that it's here. convex/here.ts says when it's gone. */
const SAY_EVERY_MS = 10_000;

export type HereDeps<Person> = {
  /** Tells the server this phone is here, as `person`. Settles once the server has heard. */
  readonly say: (person: Person) => Promise<void>;
  readonly scheduler: Pick<Scheduler, 'after'>;
  readonly onError: (error: unknown) => void;
};

/**
 * Keeps telling the server this phone is in the room, until stopped. It waits for each answer before
 * it says so again: Convex's client holds what's said offline, and would send it all at once.
 */
export function hereKeeper<Person>(first: Person, { say, scheduler, onError }: HereDeps<Person>) {
  let person = first;
  let saying = false;
  let wanted = false;
  let stopped = false;
  let paused = false;
  let cancel: (() => void) | null = null;
  let run: Promise<void> = Promise.resolve();

  /** Says so now, or once the last answer comes. */
  function speak(): void {
    cancel?.();
    wanted = true;
    if (!saying) run = sayAll();
  }

  async function sayAll(): Promise<void> {
    saying = true;
    while (wanted && !stopped) {
      wanted = false;
      try {
        await say(person);
      } catch (error) {
        onError(error);
      }
    }
    saying = false;
    if (!stopped && !paused) cancel = scheduler.after(SAY_EVERY_MS, speak);
  }

  speak();
  return {
    /** Says at once who's here, such as once they've joined. */
    as(next: Person) {
      paused = false;
      person = next;
      speak();
    },
    /** Says so at once, such as when the phone wakes. */
    now() {
      paused = false;
      speak();
    },
    /** Says nothing more until `now` or `as`. Settles once the server has answered what was said. */
    pause(): Promise<void> {
      paused = true;
      cancel?.();
      return run;
    },
    /** Says nothing more. Settles once the server has answered what was already said. */
    stop(): Promise<void> {
      stopped = true;
      cancel?.();
      return run;
    },
  };
}
