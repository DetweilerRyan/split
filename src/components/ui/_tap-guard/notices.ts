// Notices, for the tap guard (../tapGuard.readme.md): layers that appear without the person's
// action, such as a toast. Each lets taps through to what's under it until it has shown the same
// thing for a while, and a new message starts that again. ../tapGuard.meta.md says why.

import { NOTICE } from '@/components/ui/page-layer/pageLayer';

/** Runs a function after a while, and tells the time: the room's scheduler, or a test's fake. */
export type Timer = {
  readonly now: () => number;
  readonly after: (ms: number, done: () => void) => () => void;
};

/** A notice letting taps through: until when, and what ends that early. */
type Passing = { readonly until: number; readonly end: () => void };

/**
 * Lets taps pass through each notice on `page` for `passMs` from when it appears or what it shows
 * changes, timed by `timer`. It does so before the browser handles the next input: a mutation
 * observer's callback runs in the same task as the change.
 */
export function followNotices(
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the page it watches, a DOM document.
  page: Document,
  timer: Timer,
  passMs: number,
) {
  const passing = new Map<HTMLElement, Passing>();

  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element, whose style it sets.
  function passTaps(notice: HTMLElement) {
    passing.get(notice)?.end();
    notice.style.pointerEvents = 'none';
    const cancel = timer.after(passMs, () => takeTaps(notice));
    passing.set(notice, {
      until: timer.now() + passMs,
      end() {
        cancel();
        takeTaps(notice);
      },
    });
  }

  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element, whose style it sets.
  function takeTaps(notice: HTMLElement) {
    notice.style.removeProperty('pointer-events');
    passing.delete(notice);
  }

  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- DOM mutation records.
  function changed(records: readonly MutationRecord[]) {
    const notices = new Set(records.flatMap(noticesChanged));
    for (const notice of notices) passTaps(notice);
  }

  const observer = new MutationObserver(changed);
  observer.observe(page.documentElement, { subtree: true, childList: true, characterData: true });
  for (const notice of noticesIn(page.documentElement)) passTaps(notice);

  return {
    /** Until when the notice holding `element`, if any, lets taps through: `-Infinity` if none. */
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element.
    passesUntil(element: Element): number {
      const notice = element.closest(NOTICE);
      return notice instanceof HTMLElement ? (passing.get(notice)?.until ?? -Infinity) : -Infinity;
    },
    stop() {
      observer.disconnect();
      for (const { end } of passing.values()) end();
    },
  };
}

/** The notices a change to the page touched: one it was made in, and each it added. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM mutation record.
function noticesChanged(record: MutationRecord): readonly HTMLElement[] {
  const parent = record.target instanceof Element ? record.target : record.target.parentElement;
  const around = parent?.closest(NOTICE);
  const added = [...record.addedNodes].filter((node) => node instanceof Element).flatMap(noticesIn);
  return around instanceof HTMLElement ? [around, ...added] : added;
}

/** The notices in `root`, itself included. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element.
function noticesIn(root: Element): readonly HTMLElement[] {
  const within = [...root.querySelectorAll(NOTICE)];
  const all = root.matches(NOTICE) ? [root, ...within] : within;
  return all.filter((element) => element instanceof HTMLElement);
}
