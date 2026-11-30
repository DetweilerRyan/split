import { createContext, useContext } from 'react';

/** The room's toast: its message, `''` when there is none, and what holds it up while hovered. */
export type ToastState = {
  readonly message: string;
  /** Holds the message up while the pointer is over it. */
  readonly pause: () => void;
  /** Lets the message clear again, after the time it had left. */
  readonly resume: () => void;
};

function stays() {
  return undefined;
}

export const ToastContext = createContext<ToastState>({ message: '', pause: stays, resume: stays });

/**
 * Shows the room's toast message. An open modal dialog makes the rest of the page inert and covers
 * it with its backdrop, so `ModalDialog` renders one inside itself, and the room renders its own
 * only while no dialog is open.
 *
 * The status region is always there, empty while there's no message, so a screen reader is
 * listening before a message arrives, and reads all of each one.
 */
export function Toast() {
  const { message, pause, resume } = useContext(ToastContext);
  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Hovering only holds the message up; it activates nothing, so the region stays a status.
    <div
      className="fixed bottom-4 right-4"
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- <output> is for the result of a calculation; this is a notice.
      role="status"
      aria-live="polite"
      aria-atomic="true"
      onMouseEnter={pause}
      onMouseLeave={resume}
    >
      {message !== '' && (
        <p className="rounded-xl bg-slate-900 px-4 py-3 text-sm font-bold text-white shadow-lg">
          {message}
        </p>
      )}
    </div>
  );
}
