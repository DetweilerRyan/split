import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { Toast } from './Toast';

type ModalDialogProps = {
  /** The id of the heading that names the dialog. */
  readonly labelledBy: string;
  /** Classes added to the `modal-card` ones. */
  readonly className?: string;
  /** Called when the person closes the dialog with Escape or by tapping outside it. */
  readonly onClose: () => void;
  readonly children: ReactNode;
};

/**
 * A modal `<dialog>`, open while it's rendered. The browser keeps focus inside it and makes the
 * page behind it inert; `closedby="any"` closes it on Escape or a tap outside, through the polyfill
 * that `src/polyfills/dialogClosedBy.ts` loads where the browser lacks it. Whichever way it closes,
 * focus returns to where it was when the dialog opened.
 */
export function ModalDialog({ labelledBy, className = '', onClose, children }: ModalDialogProps) {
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
      className={`modal-card ${className}`}
      aria-labelledby={labelledBy}
      closedby="any"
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
