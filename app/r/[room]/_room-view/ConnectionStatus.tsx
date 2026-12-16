import { useState } from 'react';

import type { WhoIsHereLetIn } from '@/domain/receipt/roomSnapshot';

import { OFFLINE_MESSAGE, whoIsHereDisplay } from './_app-bar/whoIsHereDisplay';
import { useSettledStatus } from './useSettledStatus';

type ConnectionStatusProps = {
  readonly whoIsHere: WhoIsHereLetIn;
  /** What times the wait before the room's status is announced. Pass the same one every render. */
  readonly scheduler: {
    /**
     * Calls `done` after `ms` milliseconds, a whole number from 0 to `MAX_DELAY_MS`. Returns a
     * function that cancels it, if it hasn't run.
     */
    readonly after: (ms: number, done: () => void) => () => void;
  };
  /** How long, in milliseconds, the room's status must stay the same before it's announced. */
  readonly statusSettlesMs: number;
  /**
   * Whether the strip also says "Reconnecting." once reconnecting has lasted `statusSettlesMs`, for
   * a bar with no faces and no Share to show it, as the room's other pages have.
   */
  readonly showsReconnecting?: boolean;
};

/** What the strip says while reconnecting, as the joining screen says it. */
const RECONNECTING_MESSAGE = 'Reconnecting.';

/**
 * The room's connection, as the foot of a bar shows it: while the room is offline, a strip that
 * says changes will sync later, and where `showsReconnecting` asks, one that says it's reconnecting, and for a screen reader, the room's status, such as how many people
 * are here or that it's reconnecting, once it has settled after a change. The room's bar and the
 * bar of each of its other pages (#404) show it the same way.
 */
export function ConnectionStatus({
  whoIsHere,
  scheduler,
  statusSettlesMs,
  showsReconnecting = false,
}: ConnectionStatusProps) {
  const { offline, status } = whoIsHereDisplay(whoIsHere);
  const announced = useSettledStatus(status, scheduler, statusSettlesMs);
  const reconnecting =
    useSettledStatus(
      showsReconnecting && whoIsHere.status === 'reconnecting' ? RECONNECTING_MESSAGE : '',
      scheduler,
      statusSettlesMs,
    ) !== '';
  const shown = offline || reconnecting;
  // What the strip said last, kept as it folds away, so its words don't change as it goes.
  const [said, setSaid] = useState(OFFLINE_MESSAGE);
  const saying = offline ? OFFLINE_MESSAGE : RECONNECTING_MESSAGE;
  if (shown && saying !== said) setSaid(saying);
  return (
    <>
      {/*
        The strip you see stays drawn as it folds away on reconnecting, so it's hidden from screen
        readers. They hear the room's status instead, in a region that's always there, so each
        status is heard as it replaces the last: how many are here, reconnecting, or offline.
      */}
      {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- <output> is for the result of a calculation; this is the connection's state. */}
      <p role="status" aria-atomic="true" className="sr-only">
        {announced}
      </p>
      <div
        aria-hidden
        data-testid="offline-strip"
        className={`grid transition-[grid-template-rows,opacity] duration-450 motion-reduce:transition-none ${shown ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}
      >
        <div className="overflow-hidden">
          <p className="border-t border-slate-200 bg-slate-50">
            <span className="page-column block py-2 text-xs font-semibold text-slate-700">
              {said}
            </span>
          </p>
        </div>
      </div>
    </>
  );
}
