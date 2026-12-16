// SPIKE (#442), not for merge: a capture-phase guard that decides at touch-down whether the
// control under the finger takes the tap. It asks a `Readiness` when the control may take one; the
// strategies that answer are in tapReadiness*.ts and sheetUncovering.ts beside it.

import type { Scheduler } from '@/utils/scheduler';

/** What tells the time: the room's scheduler's monotonic clock, or a fake one a test advances. */
export type Clock = Pick<Scheduler, 'now'>;

/** When a control may take a tap: from `readyAt(control)` on the clock, `Infinity` while it moves. */
export type Readiness = {
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element.
  readonly readyAt: (control: Element) => number;
  readonly stop: () => void;
};

/**
 * What counts as a control: what a tap activates. The sheet's scrim marks itself
 * `data-tap-target`, since a tap on it counts as a tap on a control (#441, rule 3).
 */
export const CONTROL = [
  'button',
  'a[href]',
  'input',
  'select',
  'textarea',
  'label',
  'summary',
  '[role="button"]',
  '[role="link"]',
  '[role="checkbox"]',
  '[role="switch"]',
  '[role="tab"]',
  '[role="menuitem"]',
  '[role="option"]',
  '[data-tap-target]',
].join(', ');

/** The control a tap on `target` would activate: the nearest control, or a dialog's own scrim. */
export function controlOf(target: EventTarget | null): Element | null {
  if (!(target instanceof Element)) return null;
  // A tap on the dialog itself, beside or above its sheet, is a tap on the scrim.
  if (target instanceof HTMLDialogElement) return target;
  return target.closest(CONTROL);
}

/**
 * Ignores a tap, with a finger, pen or mouse, on a control that isn't ready yet, as `readiness`
 * says at touch-down. It decides at `pointerdown`, in the capture phase on the window, before
 * React's root listener:
 *
 * - **A tap it ignores:** `pointerdown`'s default is prevented, so no compatibility mouse events,
 *   focus or text selection follow; then the `click` that ends that press is stopped before React or
 *   the browser's own activation sees it. `pointerdown` itself still reaches every listener, so
 *   what follows fingers (the sheet's swipe, a list's gaps) still hears it.
 * - **Steering:** a scroll or swipe that starts on the control isn't touched: preventing
 *   `pointerdown` doesn't stop touch scrolling. Keys aren't touched.
 * - **Keyboard and assistive technology:** their `click` has `detail` 0, as has `element.click()`,
 *   so it acts at once (#441, rule 8).
 *
 * Returns what removes it.
 */
export function installTapGuard(
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the window it listens on.
  win: Window,
  readiness: Readiness,
  clock: Clock,
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element.
  onIgnored: (control: Element) => void = () => undefined,
): () => void {
  // Whether the press now down, or last lifted, was ignored, so its `click` is stopped too.
  let ignoring = false;

  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM event.
  function pressed(event: PointerEvent) {
    ignoring = false;
    if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
    const control = controlOf(event.target);
    if (control === null || clock.now() >= readiness.readyAt(control)) return;
    ignoring = true;
    event.preventDefault();
    onIgnored(control);
  }

  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM event.
  function clicked(event: MouseEvent) {
    if (!ignoring || event.detail === 0) return;
    ignoring = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  win.addEventListener('pointerdown', pressed, { capture: true });
  win.addEventListener('click', clicked, { capture: true });
  return () => {
    win.removeEventListener('pointerdown', pressed, { capture: true });
    win.removeEventListener('click', clicked, { capture: true });
  };
}
