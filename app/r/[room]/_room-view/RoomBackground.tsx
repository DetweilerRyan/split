import type { ReactNode } from 'react';

import type { WhoIsHereLetIn } from '@/domain/receipt/roomSnapshot';
import { mergeClasses } from '@/utils/mergeClasses';

import { whoIsHereDisplay } from './_app-bar/whoIsHereDisplay';

type RoomBackgroundProps = {
  readonly whoIsHere: WhoIsHereLetIn;
  /** The page that sits on it: the room's heading and list. */
  readonly children: ReactNode;
  /** Where the caller places it; merged with its own classes. */
  readonly className?: string | undefined;
};

/**
 * The room page's background. While the room is offline, it turns to a dotted texture, so the page
 * itself looks disconnected. It fades in and out over about half a second, and changes instantly
 * with reduced motion. The bar's message says the same in words, so the cue never relies on the
 * texture alone.
 */
export function RoomBackground({ whoIsHere, children, className }: RoomBackgroundProps) {
  const { offline } = whoIsHereDisplay(whoIsHere);
  return (
    <div className={mergeClasses('relative isolate', className)}>
      <div
        aria-hidden="true"
        className={`absolute inset-0 -z-10 transition-opacity duration-450 offline-texture motion-reduce:transition-none ${offline ? 'opacity-100' : 'opacity-0'}`}
      />
      {children}
    </div>
  );
}
