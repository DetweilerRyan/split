import { X } from 'lucide-react';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { Toast } from './Toast';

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
   * When the sheet's changes apply, which decides its visible close, as
   * docs/user-experience/feedback-and-states.md says: a close button when it has nothing to apply,
   * or "Done" when its changes apply as they're made.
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
  /** The sheet's content, or a function that renders it given a way to close the sheet. */
  readonly children: ReactNode | RenderContent;
};

/**
 * A modal sheet that rises from the bottom edge, open while it's rendered.
 *
 * It's built on the page's own scrolling, as docs/user-experience/layout-and-motion.md asks. The
 * `<dialog>` covers the screen and scrolls, snapping either to its start, an empty space as tall as
 * the screen where the sheet is out of sight below, or to its end, where the sheet is open. So a
 * swipe down scrolls the sheet away under the finger, with the browser's own momentum and snapping,
 * and the sheet closes once it's out of sight with no finger on it. A swipe that starts by
 * scrolling the sheet's content scrolls only that content, since the browser keeps a gesture on the
 * scroller it started on.
 *
 * Its close button or "Done", Escape, a tap outside the sheet, and its content's `close` scroll it
 * closed the same way, smoothly, or at once under reduced motion, which `app/index.css` sets. Every
 * way it closes, a swipe included, first asks `discardWarning`'s question, if there is one. The
 * browser keeps focus inside it and makes the page behind it inert. Focus moves to the sheet's
 * first control when it opens, and returns to what opened it when it closes, unless `focusOnClose`
 * says where it goes.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- `.oxlintrc.json` allows React's `ReactNode` by name, which a union with a render function no longer carries; the function is as readonly as the node.
export function Sheet({
  title,
  applies,
  onClose,
  focusOnClose,
  discardWarning,
  children,
}: SheetProps) {
  const ref = useRiseWhileMounted(focusOnClose);
  const closing = useClosing(discardWarning);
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
        onClose();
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
      <Toast />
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
 * Closes the sheet the one way every close takes. `leave` asks `discardWarning`'s question, if
 * there is one, and scrolls the sheet out of sight if the person agrees. The sheet then closes once
 * it's out of sight with no finger on it: when a scroll reaches there, or a finger that dragged it
 * there lifts. A swipe that leaves it there asks the question then, and scrolls it back open if the
 * person keeps what it holds. A browser's own momentum or smooth scroll ends there, since it's the
 * scroll's edge. It reads scrolling rather than `scrollend`, which Safari lacks before 26.2.
 *
 * Only once the sheet has risen: opening's own jump out of sight, before it rises, isn't a close.
 */
function useClosing(discardWarning: DiscardWarning | undefined) {
  const risen = useRef(false);
  const fingerDown = useRef(false);
  // The person kept what the sheet holds, and it's on its way back up from out of sight.
  const returning = useRef(false);
  const mayClose = useAgreeToClose(discardWarning);

  function closeIfOutOfSight(dialog: SheetScroller) {
    if (!risen.current || fingerDown.current || returning.current || !atTop(dialog)) return;
    if (mayClose()) {
      dialog.close();
    } else {
      returning.current = true;
      dialog.scrollTo({ top: dialog.scrollHeight });
    }
  }

  return {
    leave(dialog: SheetScroller | null) {
      if (dialog !== null && mayClose()) scrollClosed(dialog);
    },
    scrolled(dialog: SheetScroller) {
      if (!atTop(dialog)) {
        risen.current = true;
        returning.current = false;
      }
      closeIfOutOfSight(dialog);
    },
    touched(dialog: SheetScroller, fingers: number) {
      fingerDown.current = fingers > 0;
      closeIfOutOfSight(dialog);
    },
  };
}

/**
 * Gives a function that says whether the sheet may close: always, with no `discardWarning`, and
 * otherwise once the person agrees to its question. Once they have, it doesn't ask again, so the
 * sheet asks only once on its way out.
 */
function useAgreeToClose(discardWarning: DiscardWarning | undefined) {
  const agreed = useRef(false);
  return () => {
    if (agreed.current || discardWarning === undefined) return true;
    agreed.current = discardWarning.confirm(discardWarning.question);
    return agreed.current;
  };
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
  readonly scrollTo: (options: { readonly top: number }) => void;
  readonly close: () => void;
};

/**
 * Scrolls the sheet out of sight, smoothly or at once as `app/index.css` says, and reaching there
 * closes it. A sheet already out of sight has nowhere to scroll, so it closes now.
 */
function scrollClosed(dialog: SheetScroller) {
  if (atTop(dialog)) dialog.close();
  else dialog.scrollTo({ top: 0 });
}

/** Whether a scroller is at its top. For the dialog, that's with the sheet out of sight. */
function atTop(scroller: { readonly scrollTop: number }) {
  return scroller.scrollTop < 1;
}
