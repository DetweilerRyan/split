import { onTestFinished } from 'vitest';

import { type TapGuard, type TapGuardClock, installTapGuard } from './tapGuard';

/**
 * Guards the test's page, as the app's root does, timed by `clock`, until the test finishes. An
 * ordinary browser test passes a fake scheduler and moves it on by hand, after awaiting the
 * guard's `settled`; a motion test passes a real one.
 */
export function guardTaps(clock: TapGuardClock): TapGuard {
  const guard = installTapGuard(window, clock);
  onTestFinished(guard.stop);
  return guard;
}
