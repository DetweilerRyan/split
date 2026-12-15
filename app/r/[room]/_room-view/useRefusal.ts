import { useEffect, useRef, useState } from 'react';

import type { Scheduler } from '@/utils/scheduler';

/**
 * Why the last name tried was refused, as the field says it beside itself, and `refuse`, which
 * clears it and says the new reason, if there is one, after `gapMs`. The gap lets a screen reader
 * hear the same refusal again when Join is pressed again: the live region must see the message go
 * and come back, not stay the same. The component names no browser global, so it waits on the
 * room's scheduler rather than the next animation frame. Pass the same scheduler on every render.
 */
export function useRefusal(scheduler: Pick<Scheduler, 'after'>, gapMs: number) {
  const [refused, setRefused] = useState<string | null>(null);
  // What cancels a refusal waiting to be said.
  const cancelRefusal = useRef<(() => void) | undefined>(undefined);

  useEffect(() => () => cancelRefusal.current?.(), []);

  /** Clears the refusal, and says `why` after the gap, if the name is refused. */
  function refuse(why: string | null) {
    cancelRefusal.current?.();
    cancelRefusal.current = undefined;
    setRefused(null);
    if (why === null) return;
    cancelRefusal.current = scheduler.after(gapMs, () => {
      cancelRefusal.current = undefined;
      setRefused(why);
    });
  }

  return { refused, refuse };
}
