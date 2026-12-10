import { Share2, WifiOff } from 'lucide-react';
import { useState } from 'react';
import type { RoomSnapshot } from '@/domain/receipt/roomSnapshot';
import { getConnectionStatusDisplay } from './connectionStatus';
import {
  type Other,
  type StackEntry,
  restack,
  settledStack,
  stackSpots,
  withoutLeft,
} from './faceStack';

type ShareButtonProps = {
  /** The other people online in the room, in the order they arrived. */
  readonly others: readonly Other[];
  readonly connection: RoomSnapshot['connection'];
  readonly onShare: () => void;
};

/** How far each circle sits from the stack's left edge, by its slot: each overlaps the last by 12px. */
const slotOffsets = ['translate-x-0', 'translate-x-3', 'translate-x-6', 'translate-x-9'] as const;

/**
 * How wide the stack is, by how many circles it ends up with, with the 6px gap before Share's icon.
 * Its width eases as people join and leave, so the name chip beside Share doesn't jump.
 */
const stackWidths = ['w-0', 'w-7.5', 'w-10.5', 'w-13.5', 'w-16.5'] as const;

/** The pale colours a face is drawn in, picked by the person's id so each keeps theirs. */
const faceColours = [
  'bg-indigo-100 text-indigo-800',
  'bg-pink-100 text-pink-800',
  'bg-green-100 text-green-800',
  'bg-amber-100 text-amber-800',
  'bg-sky-100 text-sky-800',
] as const;

function faceColour(key: string) {
  const sum = Array.from(key).reduce((total, char) => total + (char.codePointAt(0) ?? 0), 0);
  return faceColours[sum % faceColours.length];
}

/** How a circle animates: in when it joins, out when it leaves, and not at all once it's there. */
function phaseAnimation(phase: StackEntry['phase']) {
  switch (phase) {
    case 'joining':
      return 'motion-safe:animate-face-in';
    // With reduced motion, it leaves in a millisecond: instant, but still ending its animation,
    // which is what takes it out of the stack.
    case 'leaving':
      return 'animate-face-out motion-reduce:[animation-duration:1ms]';
    case 'shown':
      return '';
  }
}

/** What Share's name says of the people here, counting you. */
function peopleHere(others: number) {
  return others === 0 ? 'only you here' : `${others + 1} people here`;
}

/**
 * Share, showing the other people in the room as overlapping faces ringed in the connection's
 * colour, with a `+N` bubble past three, or the word "Invite" while you're alone. Faces animate in
 * and out as people join and leave. Offline, the faces dim and a badge shows on it. Its accessible
 * name says the connection and how many are here; the faces are hidden from screen readers.
 */
export function ShareButton({ others, connection, onShare }: ShareButtonProps) {
  const { spoken, offline, ringColor } = getConnectionStatusDisplay(connection.status);
  const spots = stackSpots(others);
  // The stack redraws only when the circles it should show change, which the signature tells.
  const signature = spots.map((spot) => `${spot.key}=${spot.label}`).join('\n');
  const [drawnFor, setDrawnFor] = useState(signature);
  const [drawn, setDrawn] = useState(() => settledStack(spots));
  if (drawnFor !== signature) {
    setDrawnFor(signature);
    setDrawn(restack(drawn, spots));
  }

  /** Takes a circle out of the stack once it has finished leaving. */
  function finishLeaving(key: string) {
    setDrawn((stack) => withoutLeft(stack, key));
  }

  const alone = others.length === 0;
  const name = alone
    ? `Share. Invite the table. ${spoken}, ${peopleHere(0)}`
    : `Share. ${spoken}, ${peopleHere(others.length)}`;

  return (
    <button
      type="button"
      aria-label={name}
      className="relative inline-flex h-10 shrink-0 items-center rounded-xl bg-indigo-600 pr-2.5 pl-1.5 text-xs font-extrabold text-white transition-colors hover:bg-indigo-700"
      onClick={onShare}
    >
      <span
        aria-hidden="true"
        className={`relative h-6 shrink-0 transition-[width,opacity] duration-250 motion-reduce:transition-none ${stackWidths[spots.length]} ${offline ? 'opacity-45' : 'opacity-100'}`}
      >
        {drawn.map((entry) => (
          <span
            key={entry.key}
            className={`absolute top-0 left-0 ${slotOffsets[entry.slot]} transition-[translate] duration-250 motion-reduce:transition-none`}
          >
            <span
              data-testid="share-circle"
              data-label={entry.label}
              onAnimationEnd={
                entry.phase === 'leaving' ? () => finishLeaving(entry.key) : undefined
              }
              className={`grid h-6 place-items-center rounded-full border-2 font-extrabold transition-colors duration-450 motion-reduce:transition-none ${ringColor} ${
                entry.kind === 'face'
                  ? `w-6 text-[11px] ${faceColour(entry.key)}`
                  : 'min-w-6 bg-indigo-900 px-0.5 text-[10px] text-white'
              } ${phaseAnimation(entry.phase)}`}
            >
              {/* The letters are generated content, which isn't text: Share's name says who's
                  here, so a checker shouldn't expect it to repeat them. The bubble's is keyed,
                  so a new number pops in rather than jumping. */}
              <span
                key={entry.label}
                data-label={entry.label}
                className={`before:content-[attr(data-label)] ${entry.kind === 'more' ? 'motion-safe:animate-pop' : ''}`}
              />
            </span>
          </span>
        ))}
      </span>
      <Share2 size={16} aria-hidden="true" />
      {alone && <span className="ml-1.5">Invite</span>}
      <span
        aria-hidden="true"
        className={`absolute -top-1.75 -right-1.75 grid size-5 place-items-center rounded-full border-2 border-white bg-slate-600 transition-opacity duration-450 motion-reduce:transition-none ${offline ? 'opacity-100' : 'opacity-0'}`}
      >
        <WifiOff size={11} strokeWidth={3} />
      </span>
    </button>
  );
}
