import { useState, type ComponentProps } from 'react';

import type { Scheduler } from '@/utils/scheduler';

import { Sheet } from './Sheet';

type SheetProps = ComponentProps<typeof Sheet>;

/** What a caller of a sheet tells it. */
type Spies = { readonly onClose: () => void; readonly onGone: () => void };

/**
 * Holds a sheet's state as `Sheet` asks a caller to: up when it first renders, leaving once the
 * person closes it, and gone once it's out of sight. Pass the result's `open`, `onClose` and
 * `onGone` to the sheet, and render it only while `shown`. `spies` see both calls.
 */
export function useSheetCaller(spies: Spies) {
  const [state, setState] = useState<'open' | 'leaving' | 'gone'>('open');
  return {
    shown: state !== 'gone',
    open: state === 'open',
    onClose: () => {
      spies.onClose();
      setState('leaving');
    },
    onGone: () => {
      spies.onGone();
      setState('gone');
    },
  };
}

/** A sheet held by `useSheetCaller`: up when it renders, and gone once the person closes it. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- `Sheet`'s own props, which carry a render function, as `Sheet`'s own suppression says.
export function CallerOfSheet(props: Omit<SheetProps, 'open'>) {
  const caller = useSheetCaller(props);
  if (!caller.shown) return null;
  return <Sheet {...props} open={caller.open} onClose={caller.onClose} onGone={caller.onGone} />;
}

/**
 * Resolves once a sheet has risen into view, at the end of the scroll that brings it up, or rejects
 * when it hasn't within `withinMs` on `scheduler`, the clock the test passes: a real one in a motion
 * test, or a fake the test moves on. Call it before rendering the sheet, so the end can't come
 * first. A tap during the rise can land on what has moved under the finger by the time it lifts, as
 * it did in WebKit under load. `scrollend` doesn't bubble, so it's heard on its way down to the
 * sheet. Only a sheet's own scroll counts, its `<dialog>`'s: the end of a scroll of the page, as
 * after the wheel, or of anything else on it, isn't a sheet's rise.
 */
export function sheetRises({
  scheduler,
  withinMs = 3000,
}: {
  readonly scheduler: Scheduler;
  readonly withinMs?: number;
}): Promise<void> {
  return new Promise((resolve, reject) => {
    function stop() {
      cancel();
      document.removeEventListener('scrollend', risen, { capture: true });
    }
    function risen({ target }: Readonly<Event>) {
      if (!(target instanceof HTMLDialogElement)) return;
      stop();
      resolve();
    }
    const cancel = scheduler.after(withinMs, () => {
      stop();
      reject(new Error(`The sheet didn't finish rising within ${withinMs} ms.`));
    });
    // oxlint-disable-next-line motion/no-real-time -- the end of the scroll that brings a sheet up, which comes at once under reduced motion as at the end of a real rise; Sheet.testing.browser.test.tsx checks it under reduced motion.
    document.addEventListener('scrollend', risen, { capture: true });
  });
}

/**
 * Runs `act` at the first scroll, from now, after which `ready` holds, such as a sheet's heading
 * having slid past a point on its way out, and resolves with what `act` gives. Rejects, naming
 * `waitingFor`, when no such scroll comes within `withinMs` on `scheduler`, the clock the test
 * passes, and with what `act` throws if it throws. It stops listening either way.
 *
 * Use it to act at a point in a sheet's slide, not to wait for one: a `userEvent` action after a
 * wait is a round trip to Playwright, which the slide, about 250 ms in WebKit, can outlast under
 * load. This listens on the window as the scroll comes down to the sheet, so `act` runs before the
 * sheet hears that scroll, and so before it can be gone, even when that scroll is its last.
 *
 * `ready` and `act` run inside the `scroll` listener, so they may lay the page out there. Testing
 * conventions allow that only in a test that doesn't rely on scroll anchoring afterwards (#416).
 */
export function atScrollWhere<Result>(
  ready: () => boolean,
  act: () => Result,
  {
    waitingFor,
    scheduler,
    withinMs = 3000,
  }: { readonly waitingFor: string; readonly scheduler: Scheduler; readonly withinMs?: number },
): Promise<Result> {
  return new Promise((resolve, reject) => {
    function stop() {
      cancel();
      window.removeEventListener('scroll', scrolled, true);
    }
    function scrolled() {
      if (!ready()) return;
      stop();
      try {
        resolve(act());
      } catch (error) {
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    }
    const cancel = scheduler.after(withinMs, () => {
      stop();
      reject(new Error(`No scroll came within ${withinMs} ms: ${waitingFor}.`));
    });
    window.addEventListener('scroll', scrolled, true);
  });
}
