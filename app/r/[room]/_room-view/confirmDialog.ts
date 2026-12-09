// The browser's confirm dialog. This is the only module that names `window.confirm`, as
// docs/engineering/components.md asks of a browser API, so a test replaces this module.

/** Asks `question` in the browser's confirm dialog, and says whether the person agreed. */
export function askToConfirm(question: string): boolean {
  return window.confirm(question);
}
