import { useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { Toast } from './Toast';

/**
 * The question asked before the dialog closes, and what asks it: the browser's `confirm`, which
 * the composition root passes, or a fake in a test. `confirm` says whether the person agreed.
 */
export type DiscardWarning = {
  readonly question: string;
  readonly confirm: (question: string) => boolean;
};

type ModalDialogProps = {
  /** The id of the heading that names the dialog. */
  readonly labelledBy: string;
  /** Called when the person closes the dialog with Escape or by tapping outside it. */
  readonly onClose: () => void;
  /**
   * Asked before Escape or a tap outside closes the dialog, while it holds something the person
   * would lose. The dialog stays open if they say no.
   */
  readonly discardWarning?: DiscardWarning | undefined;
  readonly children: ReactNode;
};

/**
 * A modal `<dialog>`, open while it's rendered. The browser keeps focus inside it and makes the
 * page behind it inert; `closedby="any"` closes it on Escape or a tap outside, through the polyfill
 * that `src/polyfills/dialogClosedBy.ts` loads where the browser lacks it. Whichever way it closes,
 * focus returns to where it was when the dialog opened.
 */
export function ModalDialog({ labelledBy, onClose, discardWarning, children }: ModalDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  // A layout effect's cleanup runs before React removes the dialog from the page. `close()` then
  // returns focus to the opener, which it doesn't do for a dialog already removed.
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className="modal-card"
      aria-labelledby={labelledBy}
      closedby="any"
      // Chrome lets the page cancel `cancel` only once per user activation, and Escape isn't one.
      // So while there's something to lose, Escape asks here, and stops the browser's close.
      onKeyDown={(event) => askOnEscape(event, discardWarning)}
      // A tap outside sends `cancel`, as the `closedby` polyfill does, and the browser lets the
      // page cancel it after the person has interacted with it. An Escape the key handler
      // stopped sends none.
      onCancel={(event) => {
        if (
          discardWarning !== undefined &&
          event.cancelable &&
          !discardWarning.confirm(discardWarning.question)
        ) {
          event.preventDefault();
        }
      }}
      // React's development-mode double effect closes the dialog and opens it again, and the
      // browser still fires that `close` afterwards. It's stale once the dialog is open again.
      onClose={(event) => {
        if (!event.currentTarget.open) onClose();
      }}
    >
      {children}
      <Toast />
    </dialog>
  );
}

/** On Escape, asks the discard warning if there is one, and closes the dialog only if they agree. */
function askOnEscape(
  event: KeyboardEvent<HTMLDialogElement>,
  discardWarning: DiscardWarning | undefined,
) {
  if (discardWarning === undefined || event.key !== 'Escape') return;
  event.preventDefault();
  if (discardWarning.confirm(discardWarning.question)) event.currentTarget.close();
}
