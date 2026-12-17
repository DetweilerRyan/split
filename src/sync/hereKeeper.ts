import type { Scheduler } from '@/utils/scheduler';

/** How long a phone waits before it says again that it's here. convex/here.ts says when it's gone. */
const SAY_EVERY_MS = 8_000;
/** How long an answer may take before the connection counts as dead. It doubles while none comes. */
const SILENT_AFTER_MS = 8_000;
const LONGEST_SILENCE_MS = 32_000;

export type HereDeps<Person> = {
  /** Tells the server this phone is here, as `person`. Settles once the server has heard. */
  readonly say: (person: Person) => Promise<void>;
  readonly scheduler: Pick<Scheduler, 'after'>;
  /** Called when an answer is late, to drop a connection that may be dead. */
  readonly onSilence: () => void;
  readonly onError: (error: unknown) => void;
};

/**
 * Keeps telling the server this phone is in the room, until stopped. It waits for each answer before
 * it says so again: Convex's client holds what's said offline, and would send it all at once.
 */
export function hereKeeper<Person>(
  first: Person,
  { say, scheduler, onSilence, onError }: HereDeps<Person>,
) {
  let person = first;
  let saying = false;
  let wanted = false;
  let stopped = false;
  let cancel: (() => void) | null = null;
  let stopWatching: (() => void) | null = null;

  /** Says so now, or once the last answer comes. */
  function speak(): void {
    cancel?.();
    wanted = true;
    if (!saying) void sayAll();
  }

  /** Calls `onSilence` each time an answer is late, until the function it returns is called. */
  function watchSilence(ms = SILENT_AFTER_MS): () => void {
    let end = scheduler.after(ms, () => {
      onSilence();
      end = watchSilence(Math.min(ms * 2, LONGEST_SILENCE_MS));
    });
    return () => end();
  }

  async function sayAll(): Promise<void> {
    saying = true;
    while (wanted && !stopped) {
      wanted = false;
      stopWatching = watchSilence();
      try {
        await say(person);
      } catch (error) {
        onError(error);
      }
      stopWatching();
    }
    saying = false;
    if (!stopped) cancel = scheduler.after(SAY_EVERY_MS, speak);
  }

  speak();
  return {
    /** Says at once who's here, such as once they've joined. */
    as(next: Person) {
      person = next;
      speak();
    },
    /** Says so at once, such as when the phone wakes. */
    now() {
      speak();
    },
    stop() {
      stopped = true;
      stopWatching?.();
      cancel?.();
    },
  };
}
