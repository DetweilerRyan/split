import { createContext, type PointerEvent, useContext, useEffect, useRef } from 'react';

/** The room's toast: its message, `''` when there is none, and what holds it up while hovered. */
export type ToastState = {
  readonly message: string;
  /** Holds the message up while the pointer is over it. */
  readonly pause: () => void;
  /** Lets the message clear again, after the time it had left. */
  readonly resume: () => void;
  /** SPIKE (#442): whether a tap dismisses it; until then taps pass through it. */
  readonly takesTaps?: boolean;
  /** SPIKE (#442): clears the message at once. */
  readonly dismiss?: () => void;
};

function noop() {
  return undefined;
}

/** What the toast reads of a pointer that enters or leaves it. */
type Pointer = Readonly<Pick<PointerEvent, 'pointerType'>>;

export const ToastContext = createContext<ToastState>({ message: '', pause: noop, resume: noop });

/**
 * Shows the room's toast message. An open sheet makes the rest of the page inert and covers it with
 * its scrim, so each of the room's sheets shows one in front of itself, through `Sheet`'s `inFront`,
 * and the room renders its own whenever no sheet is up, including while one slides away.
 *
 * The status region is always there, empty while there's no message, so a screen reader is
 * listening before a message arrives, and reads all of each one.
 *
 * The room's own toast, over the page, is named, so a list's view transition draws it above the
 * rows, as app/index.css says. A sheet's isn't: a sheet holds a list's changes back while it shows,
 * and two elements with one name would stop a view transition.
 *
 * Only a mouse holds the message up. A tap sends the pointer in but sends it out only when the
 * person taps elsewhere, so it would hold the message indefinitely. A toast that unmounts while
 * it holds the message, such as one in a dialog closed from the keyboard, lets it clear again.
 */
export function Toast({ over }: { readonly over: 'thePage' | 'aSheet' }) {
  const { message, pause, resume, takesTaps = true, dismiss } = useContext(ToastContext);
  const holding = useRef(false);
  // The latest `resume`, so unmounting calls it, while a re-render with a new one doesn't.
  const latestResume = useRef(resume);
  useEffect(() => {
    latestResume.current = resume;
  });
  useEffect(
    () => () => {
      if (holding.current) latestResume.current();
    },
    [],
  );

  function hold({ pointerType }: Pointer) {
    if (pointerType !== 'mouse') return;
    holding.current = true;
    pause();
  }

  function release({ pointerType }: Pointer) {
    if (pointerType !== 'mouse') return;
    holding.current = false;
    resume();
  }

  return (
    <div
      // Right-aligned and as wide as its message, but never closer than 1rem to either edge, so a
      // long message wraps inside a phone's screen. In front of the page's own layers and of a
      // sheet sliding away, which is `z-50`; an open sheet is in the browser's top layer, above it.
      className={`fixed right-4 bottom-4 z-[60] max-w-[calc(100vw-2rem)] ${over === 'thePage' ? '[view-transition-name:toast]' : ''} ${takesTaps ? '' : 'pointer-events-none'}`}
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- <output> is for the result of a calculation; this is a notice.
      role="status"
      aria-live="polite"
      aria-atomic="true"
      onPointerEnter={hold}
      onPointerLeave={release}
      // SPIKE (#442): once it takes taps, a tap dismisses it and does nothing else.
      // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- spike: a pointer-only dismissal; the toast clears itself for keyboard users.
      onClick={() => dismiss?.()}
    >
      {message !== '' && (
        <p className="rounded-xl bg-slate-900 px-4 py-3 text-sm font-bold text-white shadow-lg">
          {message}
        </p>
      )}
    </div>
  );
}
