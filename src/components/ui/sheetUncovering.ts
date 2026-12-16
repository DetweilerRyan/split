// SPIKE (#442), not for merge: rule 5's four options for what a closing sheet uncovers, over a
// base `Readiness` such as tapReadiness.ts's. Each line is marked with the options that need it, so
// the cost of each can be counted.

import { type Clock, CONTROL, type Readiness } from './tapGuard';

/**
 * What a control a closing sheet uncovers waits for:
 * - `perControl` (a): 500 ms from when its spot is uncovered, if it appeared, moved 10 px or more,
 *   or another phone changed what it shows, while covered; otherwise nothing.
 * - `roomChanged` (b): 500 ms from when its spot is uncovered, if another phone changed the room
 *   while the sheet was up; otherwise nothing.
 * - `alwaysWait` (c): 500 ms from when its spot is uncovered.
 * - `instant` (d): nothing.
 *
 * Under every option a control still under the leaving sheet waits until it's uncovered: the sheet
 * is inert as it slides away, so a tap there reaches a control the person can't see.
 */
export type Uncovering = 'perControl' | 'roomChanged' | 'alwaysWait' | 'instant';

/** Listens for changes to the room's document from another phone; returns what stops listening. */
export type RemoteChanges = (listener: () => void) => () => void;

/** What a control looked like as the sheet covered it. [a] */
type Snapshot = { readonly box: DOMRect; readonly signature: string };

/** One sheet, from when it shows until it's gone. */
type Covering = {
  readonly dialog: HTMLDialogElement;
  readonly snapshot: ReadonlyMap<Element, Snapshot>; // [a]
  remoteChanged: boolean; // [a, b]
  leftAt: number | null;
  goneAt: number | null;
  readonly uncoveredAt: WeakMap<Element, number>;
};

export function sheetUncovering(
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the page it watches.
  page: Document,
  clock: Clock,
  base: Readiness,
  option: Uncovering,
  remoteChanges: RemoteChanges,
  { holdMs = 500, minMovePx = 10 }: { readonly holdMs?: number; readonly minMovePx?: number } = {},
): Readiness {
  let covering: Covering | null = null;

  function pageControls(dialog: HTMLDialogElement): readonly Element[] {
    return [...page.querySelectorAll(CONTROL)].filter((control) => !dialog.contains(control));
  }

  function check() {
    const shown = page.querySelector<HTMLDialogElement>('dialog[open], dialog[data-leaving]');
    const now = clock.now();
    if (shown !== null && covering?.dialog !== shown) {
      covering = {
        dialog: shown,
        // [a] Each control's box and what it shows, as the sheet covers it.
        snapshot:
          option === 'perControl'
            ? new Map(
                pageControls(shown).map((control) => [
                  control,
                  { box: control.getBoundingClientRect(), signature: signatureOf(control) },
                ]),
              )
            : new Map(),
        remoteChanged: false,
        leftAt: null,
        goneAt: null,
        uncoveredAt: new WeakMap(),
      };
    }
    if (covering === null) return;
    if (covering.leftAt === null && (shown === null || shown.hasAttribute('data-leaving'))) {
      covering.leftAt = now;
    }
    if (covering.leftAt !== null) markUncovered(covering, now);
    if (shown === null && covering.goneAt === null) {
      covering.goneAt = now;
      // Gone: what was still under it is uncovered now.
      for (const control of pageControls(covering.dialog)) {
        if (!covering.uncoveredAt.has(control)) covering.uncoveredAt.set(control, now);
      }
    }
  }

  /** Notes, at `now`, each page control the leaving sheet's panel no longer covers. */
  function markUncovered(sheet: Covering, now: number) {
    const panel = sheet.dialog.querySelector('[data-sheet-panel]')?.getBoundingClientRect();
    for (const control of pageControls(sheet.dialog)) {
      if (sheet.uncoveredAt.has(control)) continue;
      if (panel === undefined || !overlaps(control.getBoundingClientRect(), panel)) {
        sheet.uncoveredAt.set(control, now);
      }
    }
  }

  /** Whether `control` waits once uncovered, by `option`. */
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element.
  function waits(sheet: Covering, control: Element): boolean {
    switch (option) {
      case 'instant':
        return false;
      case 'alwaysWait':
        return true;
      case 'roomChanged': // [b]
        return sheet.remoteChanged;
      case 'perControl': {
        // [a]
        const before = sheet.snapshot.get(control);
        if (before === undefined) return true;
        const box = control.getBoundingClientRect();
        if (Math.max(Math.abs(box.x - before.box.x), Math.abs(box.y - before.box.y)) >= minMovePx) {
          return true;
        }
        return sheet.remoteChanged && signatureOf(control) !== before.signature;
      }
    }
  }

  const observer = new MutationObserver(check);
  observer.observe(page.documentElement, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['open', 'data-leaving'],
  });
  // The leaving sheet uncovers the page as it scrolls away.
  page.addEventListener('scroll', check, { capture: true, passive: true });
  // [a, b] Another phone's change, while a sheet covers the page.
  const stopRemote = remoteChanges(() => {
    if (covering !== null && covering.goneAt === null) covering.remoteChanged = true;
  });
  check();

  return {
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element.
    readyAt(control) {
      const own = base.readyAt(control);
      check();
      const sheet = covering;
      if (sheet === null || sheet.leftAt === null || sheet.dialog.contains(control)) return own;
      const at = sheet.uncoveredAt.get(control);
      // Arrived after the sheet went: it was never covered.
      if (at === undefined) return sheet.goneAt === null ? Infinity : own;
      return waits(sheet, control) ? Math.max(own, at + holdMs) : own;
    },
    stop() {
      observer.disconnect();
      page.removeEventListener('scroll', check, { capture: true });
      stopRemote();
      base.stop();
    },
  };
}

// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- DOM rects.
function overlaps(a: DOMRect, b: DOMRect): boolean {
  return a.bottom > b.top && a.top < b.bottom && a.right > b.left && a.left < b.right;
}

/** What a control shows: its text and its state. [a] */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element.
function signatureOf(control: Element): string {
  const value = control instanceof HTMLInputElement ? control.value : '';
  return [
    control.textContent,
    control.getAttribute('aria-pressed'),
    control.getAttribute('aria-checked'),
    control.hasAttribute('disabled'),
    value,
  ].join('|');
}
