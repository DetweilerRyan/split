import { createContext, type PointerEvent, useContext, useEffect, useRef } from 'react';

/** The room's toast: its message, `''` when there is none, and what holds it up while hovered. */
export type ToastState = {
  readonly message: string;
  /** Holds the message up while the pointer is over it. */
  readonly pause: () => void;
  /** Lets the message clear again, after the time it had left. */
  readonly resume: () => void;
  /** Clears the message at once. */
  readonly dismiss: () => void;
};

function noop() {
  return undefined;
}

/** What the toast reads of a pointer that enters or leaves it. */
type Pointer = Readonly<Pick<PointerEvent, 'pointerType'>>;

export const ToastContext = createContext<ToastState>({
  message: '',
  pause: noop,
  resume: noop,
  dismiss: noop,
});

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
 * It's a notice to the app's tap guard (src/components/ui/tapGuard.readme.md), which lets taps pass
 * through it to what's underneath until it has shown its message for a while. After that, a tap on
 * it dismisses it and does nothing else. It also goes when focus lands on a control it covers, so
 * it never hides what has focus.
 *
 * Only a mouse holds the message up. A tap sends the pointer in but sends it out only when the
 * person taps elsewhere, so it would hold the message indefinitely. A toast that unmounts while
 * it holds the message, such as one in a dialog closed from the keyboard, lets it clear again.
 */
export function Toast({ over }: { readonly over: 'thePage' | 'aSheet' }) {
  const { message, pause, resume, dismiss } = useContext(ToastContext);
  const holding = useRef(false);
  const ref = useGoneWhenFocusBeneath(message !== '', dismiss);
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
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- A tap dismisses it, for a pointer only: from the keyboard or a screen reader it's never in the way, since it goes when focus lands beneath it, and it clears itself.
    <div
      ref={ref}
      data-tap-layer="notice"
      // Right-aligned and as wide as its message, but never closer than 1rem to either edge, so a
      // long message wraps inside a phone's screen. In front of the page's own layers and of a
      // sheet sliding away, which is `z-50`; an open sheet is in the browser's top layer, above it.
      className={`fixed right-4 bottom-4 z-[60] max-w-[calc(100vw-2rem)] ${over === 'thePage' ? '[view-transition-name:toast]' : ''}`}
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- <output> is for the result of a calculation; this is a notice.
      role="status"
      aria-live="polite"
      aria-atomic="true"
      onPointerEnter={hold}
      onPointerLeave={release}
      onClick={dismiss}
    >
      {message !== '' && (
        <p className="rounded-xl bg-slate-900 px-4 py-3 text-sm font-bold text-white shadow-lg">
          {message}
        </p>
      )}
    </div>
  );
}

/**
 * Gives the ref for the toast, and calls `dismiss` when focus lands on something the toast covers
 * while `shown`, so the toast never hides what has focus.
 */
function useGoneWhenFocusBeneath(shown: boolean, dismiss: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const toast = ref.current;
    if (!shown || toast === null) return undefined;
    const page = toast.ownerDocument;
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM event.
    function focused({ target }: FocusEvent) {
      if (target instanceof Element && toast !== null && covers(toast, target)) dismiss();
    }
    page.addEventListener('focusin', focused);
    return () => page.removeEventListener('focusin', focused);
  }, [shown, dismiss]);
  return ref;
}

/** Whether `over`'s box overlaps `under`'s. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- DOM elements.
function covers(over: Element, under: Element) {
  const a = over.getBoundingClientRect();
  const b = under.getBoundingClientRect();
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}
