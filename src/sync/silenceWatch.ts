import type { Scheduler } from '@/utils/scheduler';

/** The shortest and longest an answer may take before the connection counts as dead. */
const SHORTEST_WAIT_MS = 3_000;
const LONGEST_WAIT_MS = 30_000;
/** How many of the last answers set the wait: twice as long as the slowest of them took. */
const ANSWERS_KEPT = 4;
/** How far a wait may fall short of or pass what it's set to, so phones don't all retry at once. */
const SPREAD = 0.2;

export type SilenceDeps = {
  readonly scheduler: Scheduler;
  /** A random number from 0 up to 1, such as `Math.random` gives. */
  readonly random: () => number;
  /** Whether silence is expected for now, as while the phone waits for a pass. */
  readonly isHeld: () => boolean;
  /** Called each time the server has said nothing for too long. */
  readonly onSilence: () => void;
};

/**
 * Notices a connection that has gone dead without saying so, as when a phone moves from Wi-Fi to
 * mobile data. Give it each request sent, and tell it of anything the server sends: it calls
 * `onSilence` when a request waits and nothing comes in time.
 *
 * A slow connection isn't a dead one. The wait is at least twice what the slowest of the last few
 * answers took, and doubles after each silence, so a link that takes seconds to answer is left be.
 * An answer's time is counted from the last silence or hurry, when that came after the request: the
 * time a request spent on a dead connection says nothing of the one that replaced it.
 */
export function silenceWatch({ scheduler, random, isHeld, onSilence }: SilenceDeps) {
  let waiting = 0;
  let waitMs = SHORTEST_WAIT_MS;
  let answerTimes: readonly number[] = [];
  /** When the connection last started over, as far as this can tell. */
  let startedOverAt = -Infinity;
  let cancel: (() => void) | null = null;
  let stopped = false;

  function clamp(ms: number): number {
    return Math.min(Math.max(ms, SHORTEST_WAIT_MS), LONGEST_WAIT_MS);
  }

  function onTime(): void {
    if (!isHeld()) {
      waitMs = clamp(waitMs * 2);
      startedOverAt = scheduler.now();
      onSilence();
    }
    start();
  }

  /** Waits afresh, when a request is waiting. */
  function start(): void {
    cancel?.();
    cancel = null;
    if (waiting === 0 || stopped) return;
    cancel = scheduler.after(Math.round(waitMs * (1 - SPREAD + 2 * SPREAD * random())), onTime);
  }

  function answered(sentAt: number): void {
    waiting -= 1;
    const took = scheduler.now() - Math.max(sentAt, startedOverAt);
    answerTimes = [...answerTimes, took].slice(-ANSWERS_KEPT);
    waitMs = clamp(2 * Math.max(...answerTimes));
    start();
  }

  return {
    /** `request`, watched until it settles. */
    during<T>(request: Promise<T>): Promise<T> {
      const sentAt = scheduler.now();
      waiting += 1;
      if (cancel === null) start();
      return request.finally(() => answered(sentAt));
    },
    /** The server sent something, so the connection is alive, whatever is still unanswered. */
    heard(): void {
      start();
    },
    /**
     * Forgets how slow answers were, such as once the phone has changed networks. Never call it for
     * something a person can repeat, such as a tap: each call starts the wait over.
     */
    hurry(): void {
      startedOverAt = scheduler.now();
      answerTimes = [];
      waitMs = SHORTEST_WAIT_MS;
      start();
    },
    stop(): void {
      stopped = true;
      cancel?.();
    },
  };
}
