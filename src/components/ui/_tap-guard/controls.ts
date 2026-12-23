// The names the tap guard's parts share (../tapGuard.readme.md): what counts as a control, and the
// attribute it writes on the page.

/** What counts as a control: what a tap activates. */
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
  '[role="radio"]',
  '[role="switch"]',
  '[role="tab"]',
  '[role="menuitem"]',
  '[role="option"]',
].join(', ');

/** The attribute on a control a press is being ignored on, from touch-down until the press ends. */
export const HELD = 'data-tap-held';

/**
 * The control a tap on `target` would act on: its nearest control, or else its nearest dialog,
 * since a tap on a dialog's backdrop, or on what it holds that isn't a control, reaches the dialog.
 */
export function controlOf(target: EventTarget | null): Element | null {
  if (!(target instanceof Element)) return null;
  return target.closest(CONTROL) ?? target.closest('dialog');
}
