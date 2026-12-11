import { X } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { Toast } from './Toast';

/** A ref to what can take focus, such as `useRef<HTMLInputElement>(null)`'s. */
type FocusTarget = { readonly current: { readonly focus: () => void } | null };

type SheetProps = {
  /** The sheet's heading, which also names it. */
  readonly title: string;
  /** Called once the sheet has closed, whichever way the person closed it. */
  readonly onClose: () => void;
  /**
   * Where focus goes when the sheet closes, instead of back to what opened it, such as a field the
   * sheet's answer sends the person to.
   */
  readonly focusOnClose?: FocusTarget | undefined;
  readonly children: ReactNode;
};

/**
 * A modal sheet that rises from the bottom edge, open while it's rendered.
 *
 * It's built on the page's own scrolling, as docs/user-experience/layout-and-motion.md asks. The
 * `<dialog>` covers the screen and scrolls, snapping either to its start, an empty space as tall as
 * the screen where the sheet is out of sight below, or to its end, where the sheet is open. So a
 * swipe down scrolls the sheet away under the finger, with the browser's own momentum and snapping,
 * and the sheet closes once it has come to rest out of sight. A swipe that starts by scrolling the
 * sheet's content scrolls only that content, since the browser keeps a gesture on the scroller it
 * started on.
 *
 * The close button, Escape and a tap on the scrim scroll it closed the same way, smoothly, or at
 * once under reduced motion, which `app/index.css` sets. The browser keeps focus inside it and makes
 * the page behind it inert. Focus moves to the sheet's first control when it opens, and returns to
 * what opened it when it closes, unless `focusOnClose` says where it goes.
 */
export function Sheet({ title, onClose, focusOnClose, children }: SheetProps) {
  const ref = useRiseWhileMounted(focusOnClose);
  const titleId = useId();

  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby={titleId}
      // Escape scrolls the sheet closed rather than letting the browser hide it at once.
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        scrollClosed(event.currentTarget);
      }}
      // Another request to close, such as Android's back gesture, does the same where the browser
      // lets the page cancel it, and otherwise closes the sheet at once.
      onCancel={(event) => {
        if (!event.cancelable) return;
        event.preventDefault();
        scrollClosed(event.currentTarget);
      }}
      onScrollEnd={(event) => {
        if (isClosed(event.currentTarget)) event.currentTarget.close();
      }}
      // React's development-mode double effect closes the dialog and opens it again, and the
      // browser still fires that `close` afterwards. It's stale once the dialog is open again.
      onClose={(event) => {
        if (event.currentTarget.open) return;
        focusOnClose?.current?.focus();
        onClose();
      }}
    >
      {/* The scrim: the space above the sheet, where a tap closes it. Escape does the same from
          the keyboard, and the close button for a screen reader, so it's hidden from both. */}
      <div
        aria-hidden="true"
        className="h-full snap-start"
        onClick={() => scrollClosed(ref.current)}
      />
      <div className="mx-auto flex max-h-[calc(100dvh-2.5rem)] w-full max-w-lg snap-end flex-col rounded-t-3xl border border-b-0 border-slate-200 bg-white shadow-2xl">
        <div
          aria-hidden="true"
          className="mx-auto mt-2 h-1.5 w-10 shrink-0 rounded-full bg-slate-300"
        />
        <div className="flex shrink-0 items-start justify-between gap-2 pr-2 pl-5">
          <h2 id={titleId} className="pt-3 text-lg font-extrabold">
            {title}
          </h2>
          <button
            aria-label="Close"
            className="flex size-11 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
            onClick={() => scrollClosed(ref.current)}
          >
            <X size={18} />
          </button>
        </div>
        {/* Its content scrolls on its own, so it can take focus to be scrolled from the keyboard,
            even when it holds no control. */}
        <div
          // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- A scrolling region with no control in it can be scrolled from the keyboard only once it takes focus, which axe's scrollable-region-focusable asks for.
          tabIndex={0}
          className="min-h-0 overflow-y-auto px-5 pt-1 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
        >
          {children}
        </div>
      </div>
      <Toast />
    </dialog>
  );
}

/**
 * Gives the ref for the sheet's dialog. Opens the dialog when it mounts and scrolls the sheet up
 * into view, and closes it when it unmounts, sending focus to `focusOnClose` if there is one.
 */
function useRiseWhileMounted(focusOnClose: FocusTarget | undefined) {
  const ref = useRef<HTMLDialogElement>(null);
  // The latest `focusOnClose`, so unmounting reads it, while a new one doesn't reopen the sheet.
  const latestFocusOnClose = useRef(focusOnClose);
  useEffect(() => {
    latestFocusOnClose.current = focusOnClose;
  });

  // A layout effect's cleanup runs before React removes the sheet from the page. `close()` then
  // returns focus to the opener, which it doesn't do for a dialog already removed.
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (dialog === null) return undefined;
    dialog.showModal();
    // Opening focuses the sheet's first control, and scrolls it into view at once. So the sheet
    // starts again from out of sight, then rises.
    dialog.scrollTo({ top: 0, behavior: 'instant' });
    dialog.scrollTo({ top: dialog.scrollHeight });
    return () => {
      dialog.close();
      // oxlint-disable-next-line react-hooks/exhaustive-deps -- The target as the sheet goes is the one wanted, so this reads the latest on purpose.
      latestFocusOnClose.current?.current?.focus();
    };
  }, []);
  return ref;
}

/** What `scrollClosed` uses of the sheet's dialog. */
type SheetScroller = {
  readonly scrollTop: number;
  readonly scrollTo: (options: { readonly top: number }) => void;
  readonly close: () => void;
};

/**
 * Scrolls the sheet out of sight, smoothly or at once as `app/index.css` says, and its scroll's end
 * closes it. A sheet already out of sight has no scroll to end, so it closes now.
 */
function scrollClosed(dialog: SheetScroller | null) {
  if (dialog === null) return;
  if (isClosed(dialog)) dialog.close();
  else dialog.scrollTo({ top: 0 });
}

/** Whether the sheet has scrolled out of sight, to the empty space at the dialog's start. */
function isClosed(dialog: { readonly scrollTop: number }) {
  return dialog.scrollTop < 1;
}
