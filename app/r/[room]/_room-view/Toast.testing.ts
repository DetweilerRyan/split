// What the toast's browser and motion tests share.

/**
 * What a person sees on top at the middle of `message`: the toast, or the sheet `dialog`. A
 * leaving sheet is inert, which a browser's hit test passes through, so the check lifts that for
 * one synchronous read, before the browser paints again.
 */
export function topmostAt(
  message: { readonly getBoundingClientRect: () => DOMRect },
  dialog: {
    readonly hasAttribute: (name: string) => boolean;
    readonly toggleAttribute: (name: string, force: boolean) => boolean;
  },
) {
  const box = message.getBoundingClientRect();
  const inert = dialog.hasAttribute('inert');
  dialog.toggleAttribute('inert', false);
  const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
  dialog.toggleAttribute('inert', inert);
  if (top === message) return 'the toast';
  return top?.closest('dialog') === dialog ? 'the sheet' : 'something else';
}
