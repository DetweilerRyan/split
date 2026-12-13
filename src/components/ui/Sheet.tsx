import { X } from 'lucide-react';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type ReactNode,
} from 'react';

/** A ref to what can take focus, such as `useRef<HTMLInputElement>(null)`'s. */
type FocusTarget = { readonly current: { readonly focus: () => void } | null };

/**
 * The question asked before the sheet closes, and what asks it: the browser's `confirm`, which
 * the composition root passes, or a fake in a test. `confirm` says whether the person agreed.
 */
export type DiscardWarning = {
  readonly question: string;
  readonly confirm: (question: string) => boolean;
};

/** What the sheet's content is given: a way to close the sheet as its own close button does. */
type SheetControls = { readonly close: () => void };

/** Renders the sheet's content, given a way to close the sheet. */
type RenderContent = (controls: SheetControls) => ReactNode;

type SheetProps = {
  /** The sheet's heading, which also names it. */
  readonly title: string;
  /**
   * When the sheet's changes apply, which decides its visible close: a close button when it has
   * nothing to apply, or "Done" when its changes apply as they're made.
   */
  readonly applies: 'nothing' | 'atOnce';
  /** Called once the sheet has closed, whichever way the person closed it. */
  readonly onClose: () => void;
  /**
   * Where focus goes when the sheet closes, instead of back to what opened it, such as a field the
   * sheet's answer sends the person to.
   */
  readonly focusOnClose?: FocusTarget | undefined;
  /**
   * Asked before the sheet closes, whichever way, a swipe included, while it holds something the
   * person would lose. The sheet stays open, or returns to open, if they say no.
   */
  readonly discardWarning?: DiscardWarning | undefined;
  /**
   * What shows in front of the sheet, in its layer, such as the page's toast. The sheet makes the
   * page behind it inert, so a status the page shows can't be seen or heard while it's open.
   */
  readonly inFront?: ReactNode;
  /** The sheet's content, or a function that renders it given a way to close the sheet. */
  readonly children: ReactNode | RenderContent;
};

/**
 * A modal sheet that rises from the bottom edge, open while it's rendered, and that a swipe down,
 * a tap outside, Escape or its visible close dismisses, all through one path that asks
 * `discardWarning`'s question. Sheet.readme.md beside it says what it guarantees, how to use it,
 * and the rules for callers.
 *
 * How it works: the `<dialog>` covers the screen and scrolls, snapping either to its start, an
 * empty space as tall as the screen where the sheet is out of sight below, or to its end, where the
 * sheet is open. So a swipe down scrolls the sheet away under the finger, with the browser's own
 * momentum and snapping, and the sheet closes once it's out of sight with no finger on it. Every
 * other way to close scrolls it there the same way, smoothly, or at once under reduced motion,
 * which the stylesheet's `sheet` utility sets.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- `.oxlintrc.json` allows React's `ReactNode` by name, which a union with a render function no longer carries; the function is as readonly as the node.
export function Sheet({
  title,
  applies,
  onClose,
  focusOnClose,
  discardWarning,
  inFront,
  children,
}: SheetProps) {
  const ref = useRiseWhileMounted(focusOnClose);
  const closing = useClosing(discardWarning, onClose);
  const titleId = useId();

  function close() {
    closing.leave(ref.current);
  }

  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- A modal dialog's own keys, and a tap outside its sheet, as a browser does for `<dialog closedby>`. The close button is the control for both.
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby={titleId}
      onKeyDown={(event) => onKeyDown(event, (dialog) => closing.leave(dialog))}
      // Another request to close, such as Android's back gesture, scrolls it closed too where the
      // browser lets the page cancel it, and otherwise closes the sheet at once.
      onCancel={(event) => {
        if (!event.cancelable) return;
        event.preventDefault();
        closing.leave(event.currentTarget);
      }}
      onScroll={(event) => closing.scrolled(event.currentTarget)}
      onScrollEnd={(event) => closing.scrollEnded(event.currentTarget)}
      onTouchStart={(event) => closing.touched(event.currentTarget, event.touches.length)}
      onTouchEnd={(event) => closing.touched(event.currentTarget, event.touches.length)}
      onTouchCancel={(event) => closing.touched(event.currentTarget, event.touches.length)}
      // A tap outside the sheet lands on the dialog itself, beside the sheet on a wide screen, or on
      // the space above it. Escape does the same from the keyboard, and the close button for a
      // screen reader.
      onClick={(event) => {
        if (event.target === event.currentTarget) closing.leave(event.currentTarget);
      }}
      // React's development-mode double effect closes the dialog and opens it again, and the
      // browser still fires that `close` afterwards. It's stale once the dialog is open again.
      onClose={(event) => {
        if (event.currentTarget.open) return;
        focusOnClose?.current?.focus();
        closing.closed(event.currentTarget);
      }}
    >
      {/* The space above the sheet, part of the scrim; hidden from a screen reader, as above. */}
      <div aria-hidden="true" className="h-full snap-start" onClick={close} />
      <div className="mx-auto flex max-h-[calc(100dvh-2.5rem)] w-full max-w-lg snap-end flex-col rounded-t-3xl border border-b-0 border-slate-200 bg-white shadow-2xl">
        <div
          aria-hidden="true"
          className="mx-auto mt-2 h-1.5 w-10 shrink-0 rounded-full bg-slate-300"
        />
        <div className="flex shrink-0 items-start justify-between gap-2 pr-2 pl-5">
          <h2 id={titleId} className="pt-3 text-lg font-extrabold">
            {title}
          </h2>
          {applies === 'atOnce' ? (
            <button
              className="min-h-11 min-w-11 shrink-0 rounded-lg px-3 text-sm font-bold text-indigo-700 hover:bg-indigo-50"
              onClick={close}
            >
              Done
            </button>
          ) : (
            <button
              aria-label="Close"
              className="flex size-11 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              onClick={close}
            >
              <X size={18} />
            </button>
          )}
        </div>
        {/* Its content scrolls on its own, so it can take focus to be scrolled from the keyboard,
            even when it holds no control. The title names it for a screen reader. */}
        <section
          data-sheet-content
          aria-labelledby={titleId}
          // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- A scrolling region with no control in it can be scrolled from the keyboard only once it takes focus, which axe's scrollable-region-focusable asks for.
          tabIndex={0}
          className="min-h-0 overflow-y-auto px-5 pt-1 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
        >
          {typeof children === 'function' ? <Content render={children} close={close} /> : children}
        </section>
      </div>
      {inFront}
    </dialog>
  );
}

/** Renders content given as a function, with the way to close the sheet. */
function Content({
  render,
  close,
}: {
  readonly render: RenderContent;
  readonly close: () => void;
}) {
  return render({ close });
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

/**
 * Closes the sheet the one way every close takes, and calls `onClose` once it has.
 *
 * `leave` asks `discardWarning`'s question, if there is one. If the person agrees, the sheet stops
 * being modal at once, so the page behind takes taps and focus returns, and it slides out of sight
 * as a picture nothing can touch. `onClose` follows once it's out of sight, or once its scroll ends.
 *
 * A swipe moves the sheet itself, so it closes once it's out of sight with no finger on it: when a
 * scroll reaches there, or a finger that dragged it there lifts. The question is asked then, and the
 * sheet scrolls back open if the person keeps what it holds. A browser's own momentum ends there,
 * since it's the scroll's edge, which matters where Safari lacks `scrollend`, before 26.2.
 *
 * Not on its way up, before it's fully open or a finger takes it: opening's own jump out of sight
 * isn't a close, and nor is a snap back there as the content's layout changes mid-rise. The sheet
 * carries on rising instead.
 */
function useClosing(discardWarning: DiscardWarning | undefined, onClose: () => void) {
  const finish = useOnce(onClose);
  function mayClose() {
    return agreesToClose(discardWarning);
  }
  const swipe = useSwipe(mayClose, finish);

  return {
    leave(dialog: SheetScroller | null) {
      if (dialog === null || leaving(dialog) || !mayClose()) return;
      if (atTop(dialog)) dialog.close();
      else slideAway(dialog);
    },
    scrolled: swipe.scrolled,
    touched: swipe.touched,
    scrollEnded(dialog: SheetScroller) {
      if (leaving(dialog)) finish();
    },
    closed(dialog: SheetScroller) {
      if (!leaving(dialog)) finish();
    },
  };
}

/**
 * Follows the sheet's scrolling and the fingers on it. Out of sight, a sheet on its way out
 * finishes closing; one on its way up carries on rising; and one a swipe left there asks
 * `mayClose`, then closes, or rises back open if the person keeps what it holds.
 */
function useSwipe(mayClose: () => boolean, finish: () => void) {
  // The sheet is on its way up, as it opens or after the person keeps what it holds, until it's
  // fully open or a finger takes it.
  const rising = useRef(true);
  const fingerDown = useRef(false);

  function closeIfOutOfSight(dialog: SheetScroller) {
    if (!atTop(dialog)) return;
    if (leaving(dialog)) {
      finish();
      return;
    }
    if (fingerDown.current) return;
    if (rising.current || !mayClose()) {
      rising.current = true;
      dialog.scrollTo({ top: dialog.scrollHeight });
    } else {
      dialog.close();
    }
  }

  return {
    scrolled: (dialog: SheetScroller) => {
      if (fullyOpen(dialog)) rising.current = false;
      closeIfOutOfSight(dialog);
    },
    touched: (dialog: SheetScroller, fingers: number) => {
      fingerDown.current = fingers > 0;
      if (fingerDown.current) rising.current = false;
      closeIfOutOfSight(dialog);
    },
  };
}

/** Gives a function that calls `action` the first time it's called, and does nothing after. */
function useOnce(action: () => void) {
  const done = useRef(false);
  return () => {
    if (done.current) return;
    done.current = true;
    action();
  };
}

/** Whether the person lets the sheet close: always, with no `discardWarning`, or if they agree. */
function agreesToClose(discardWarning: DiscardWarning | undefined) {
  return discardWarning === undefined || discardWarning.confirm(discardWarning.question);
}

/**
 * Ends the sheet's modal state and slides it out of sight. `inert` lets taps through to the page
 * and keeps focus out; the stylesheet's `sheet` utility keeps an inert sheet showing, fixed in
 * front of the page, with no snapping, so nothing can stop it on its way out, such as the page
 * growing as a phone's keyboard goes. Closing the dialog returns focus to what opened it.
 */
function slideAway(dialog: SheetScroller) {
  dialog.toggleAttribute('inert', true);
  dialog.close();
  dialog.scrollTo({ top: 0 });
}

/** Whether the sheet is on its way out, after `slideAway`. */
function leaving(dialog: SheetScroller) {
  return dialog.hasAttribute('inert');
}

/**
 * Escape leaves the sheet through `leave`, rather than letting the browser hide it at once. A key
 * that would scroll the dialog itself up, such as Arrow Up on the close button, does nothing, so it
 * can't scroll the sheet away by accident; inside content that can scroll up, it scrolls that.
 */
function onKeyDown(
  event: KeyboardEvent<HTMLDialogElement>,
  leave: (dialog: SheetScroller) => void,
) {
  if (event.defaultPrevented || event.nativeEvent.isComposing) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    leave(event.currentTarget);
  } else if (scrollsUp(event) && scrollsDialog(event.target)) {
    event.preventDefault();
  }
}

function scrollsUp({ key }: { readonly key: string }) {
  return key === 'ArrowUp' || key === 'PageUp' || key === 'Home';
}

/**
 * Whether a key's scroll reaches the dialog itself: it's pressed outside the sheet's content, or in
 * content already at its top. A field takes those keys to move its caret, so it scrolls nothing.
 */
function scrollsDialog(target: EventTarget) {
  if (!(target instanceof Element)) return false;
  if (target.closest('input, textarea, select, [contenteditable]') !== null) return false;
  const content = target.closest('[data-sheet-content]');
  return content === null || atTop(content);
}

/** What the sheet uses of its dialog to move it. */
type SheetScroller = {
  readonly scrollTop: number;
  readonly scrollHeight: number;
  readonly clientHeight: number;
  readonly scrollTo: (options: { readonly top: number }) => void;
  readonly close: () => void;
  readonly toggleAttribute: (name: string, force: boolean) => boolean;
  readonly hasAttribute: (name: string) => boolean;
};

/** Whether the sheet is fully open: the dialog scrolled to its end. */
function fullyOpen(dialog: SheetScroller) {
  return dialog.scrollTop + dialog.clientHeight >= dialog.scrollHeight - 1;
}

/** Whether a scroller is at its top. For the dialog, that's with the sheet out of sight. */
function atTop(scroller: { readonly scrollTop: number }) {
  return scroller.scrollTop < 1;
}
