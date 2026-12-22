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
   * Whether the sheet is up. It rises when it mounts. Set to `false`, it slides out of sight, and
   * the page behind takes taps and focus at once; set back to `true` before it's gone, it rises
   * again from where it is.
   */
  readonly open: boolean;
  /**
   * When the sheet's changes apply, which decides its visible close: a close button when it has
   * nothing to apply, or "Done" when its changes apply as they're made.
   */
  readonly applies: 'nothing' | 'atOnce';
  /**
   * Called when the person closes the sheet, whichever way, once they agree to `discardWarning`'s
   * question. Set `open` to `false` then.
   */
  readonly onClose: () => void;
  /** Called once the sheet has slid out of sight after `open` became `false`. Unmount it then. */
  readonly onGone: () => void;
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
   * What shows in front of the sheet, in its layer, such as the page's status, while it's open. The
   * sheet makes the page behind it inert, so a status the page shows can't be seen or heard while
   * it's open. Once it's leaving, the page is live again and shows its own.
   */
  readonly inFront?: ReactNode;
  /** The sheet's content, or a function that renders it given a way to close the sheet. */
  readonly children: ReactNode | RenderContent;
};

/**
 * A modal sheet that rises from the bottom edge and slides back down, which the caller opens and
 * closes through `open`. A swipe down, a tap outside, Escape or its visible close asks to close it,
 * all through one path that asks `discardWarning`'s question, then calls `onClose`.
 * Sheet.readme.md beside it says what it guarantees, how to use it, and the rules for callers.
 *
 * How it works: the `<dialog>` covers the screen and scrolls, snapping either to its start, an
 * empty space as tall as the screen where the sheet is out of sight below, or to its end, where the
 * sheet is open. So a swipe down scrolls the sheet away under the finger, with the browser's own
 * momentum and snapping, and the sheet leaves once it's out of sight with no finger on it. Leaving
 * scrolls it there the same way, smoothly, or at once under reduced motion, which the stylesheet's
 * `sheet` utility sets.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- `.oxlintrc.json` allows React's `ReactNode` by name, which a union with a render function no longer carries; the function is as readonly as the node.
export function Sheet({
  title,
  open,
  applies,
  onClose,
  onGone,
  focusOnClose,
  discardWarning,
  inFront,
  children,
}: SheetProps) {
  const ref = useRiseWhileMounted(focusOnClose);
  const closing = useClosing(discardWarning, onClose, onGone, focusOnClose);
  const titleId = useId();
  useLayoutEffect(() => {
    if (ref.current !== null) closing.follow(ref.current, open);
  });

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
      onKeyUp={(event) => keysLetGo(event.currentTarget)}
      // A key let go after focus has left the sheet, as it closes or the window loses focus, goes
      // elsewhere, so focus leaving counts as letting go.
      onBlur={(event) => keysLetGo(event.currentTarget)}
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
      onClose={(event) => closing.closed(event.currentTarget)}
    >
      {/* The space above the sheet, part of the scrim; hidden from a screen reader, as above. */}
      <div aria-hidden="true" className="h-full snap-start" onClick={close} />
      {/* The sheet itself, which the tap guard counts as covering the page under it, so nothing it
          still covers takes a tap as it slides away (src/components/ui/tapGuard.readme.md). */}
      <div
        data-tap-layer="cover"
        className="mx-auto flex max-h-[calc(100dvh-2.5rem)] w-full max-w-lg snap-end flex-col rounded-t-3xl border border-b-0 border-slate-200 bg-white shadow-2xl"
      >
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
          // Room at the bottom for a notice in front of it, such as a toast, to scroll out from under.
          className="min-h-0 scroll-pb-notice-room overflow-y-auto px-5 pt-1 pb-[max(var(--spacing-notice-room),env(safe-area-inset-bottom))]"
        >
          {typeof children === 'function' ? <Content render={children} close={close} /> : children}
        </section>
      </div>
      {open && inFront}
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
 * into view, and closes it if it's still open when it unmounts, sending focus to `focusOnClose` if
 * there is one.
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
    // A sheet already closed, sliding away, sent focus on when it closed, so focus moves only once.
    return () => {
      if (!dialog.open) return;
      dialog.close();
      // oxlint-disable-next-line react-hooks/exhaustive-deps -- The target as the sheet goes is the one wanted, so this reads the latest on purpose.
      latestFocusOnClose.current?.current?.focus();
    };
  }, []);
  return ref;
}

/**
 * Closes the sheet the one way every close takes. `leave` asks `discardWarning`'s question, if
 * there is one, and calls `onClose` if the person agrees, so the caller sets `open` to `false`.
 * `follow` then slides the sheet away, or brings it back if `open` turns `true` again first, and
 * `onGone` follows once it's out of sight, or once its scroll ends.
 *
 * A swipe moves the sheet itself, so it leaves once it's out of sight with no finger on it: when a
 * scroll reaches there, or a finger that dragged it there lifts. It asks through `leave` then, and
 * the sheet scrolls back open if the person keeps what it holds. A browser's own momentum ends
 * there, since it's the scroll's edge, which matters where Safari lacks `scrollend`, before 26.2.
 *
 * Not on its way up, before it's fully open or a finger takes it: opening's own jump out of sight
 * isn't a close, and nor is a snap back there as the content's layout changes mid-rise. The sheet
 * carries on rising instead.
 */
function useClosing(
  discardWarning: DiscardWarning | undefined,
  onClose: () => void,
  onGone: () => void,
  focusOnClose: FocusTarget | undefined,
) {
  // The person has closed the sheet, and it hasn't come back since.
  const closed = useRef(false);
  const gone = useOnce(onGone);

  function leave(dialog: SheetScroller | null) {
    if (dialog === null || closed.current) return true;
    if (!agreesToClose(discardWarning)) return false;
    closed.current = true;
    onClose();
    return true;
  }

  const swipe = useSwipe(leave, gone.call);

  return {
    leave,
    scrolled: swipe.scrolled,
    touched: swipe.touched,
    scrollEnded(dialog: SheetScroller) {
      if (leaving(dialog)) gone.call();
    },
    follow(dialog: SheetScroller, open: boolean) {
      if (!open && !leaving(dialog)) slideAway(dialog, gone.call, focusOnClose);
      if (open && leaving(dialog)) {
        closed.current = false;
        gone.reset();
        swipe.rise();
        riseBack(dialog);
      }
    },
    // The browser closed the dialog itself, such as for a close request the page can't cancel.
    closed(dialog: SheetScroller) {
      if (closeHandled(dialog)) return;
      sendFocus(focusOnClose);
      closed.current = true;
      onClose();
      gone.call();
    },
  };
}

/**
 * Follows the sheet's scrolling and the fingers on it. Out of sight, a sheet on its way out is
 * gone; one on its way up carries on rising; and one a swipe left there leaves, or rises back open
 * if the person keeps what it holds.
 */
function useSwipe(leave: (dialog: SheetScroller) => boolean, gone: () => void) {
  // The sheet is on its way up, as it opens or after the person keeps what it holds, until it's
  // fully open or a finger takes it.
  const rising = useRef(true);
  const fingerDown = useRef(false);

  // Fully open, or taken by a finger: it snaps again.
  function risen(dialog: SheetScroller) {
    rising.current = false;
    dialog.toggleAttribute(RISING_BACK, false);
  }

  function leaveIfOutOfSight(dialog: SheetScroller) {
    if (!atTop(dialog)) return;
    if (leaving(dialog)) {
      gone();
      return;
    }
    if (fingerDown.current) return;
    if (rising.current || !leave(dialog)) {
      rising.current = true;
      dialog.scrollTo({ top: dialog.scrollHeight });
    }
  }

  return {
    rise: () => {
      rising.current = true;
    },
    scrolled: (dialog: SheetScroller) => {
      if (fullyOpen(dialog)) risen(dialog);
      leaveIfOutOfSight(dialog);
    },
    touched: (dialog: SheetScroller, fingers: number) => {
      fingerDown.current = fingers > 0;
      if (fingerDown.current) risen(dialog);
      leaveIfOutOfSight(dialog);
    },
  };
}

/** Calls `action` the first time `call` is called, and again only after `reset`. */
function useOnce(action: () => void) {
  const done = useRef(false);
  return {
    call: () => {
      if (done.current) return;
      done.current = true;
      action();
    },
    reset: () => {
      done.current = false;
    },
  };
}

/** Whether the person lets the sheet close: always, with no `discardWarning`, or if they agree. */
function agreesToClose(discardWarning: DiscardWarning | undefined) {
  return discardWarning === undefined || discardWarning.confirm(discardWarning.question);
}

/**
 * Ends the sheet's modal state and slides it out of sight. `inert` lets taps through to the page
 * and keeps focus out, and the app's tap guard ignores a tap on what the panel still covers; the stylesheet's `sheet` utility keeps a leaving sheet showing, fixed in
 * front of the page, with no snapping, so nothing can stop it on its way out, such as the page
 * growing as a phone's keyboard goes. Closing the dialog returns focus to what opened it, and
 * focus goes on to `focusOnClose` at once, since the caller may take the sheet off the page before
 * the dialog's `close` event. A sheet already out of sight, as after a swipe, or one that leaves at
 * once under reduced motion, has nowhere to slide, so it's gone at once.
 */
function slideAway(dialog: SheetScroller, gone: () => void, focusOnClose: FocusTarget | undefined) {
  dialog.toggleAttribute(LEAVING, true);
  dialog.toggleAttribute('inert', true);
  dialog.close();
  sendFocus(focusOnClose);
  dialog.scrollTo({ top: 0 });
  if (atTop(dialog)) gone();
}

/**
 * Brings a sheet on its way out back up from where it is: modal again, which moves focus into it,
 * then rising. It doesn't snap until it's fully open, since a snap would jump it there.
 *
 * Scrolling back to where it was after opening guards against an engine that scrolls the focused
 * control into view on `showModal`, which would jump the sheet part way open. Chromium and
 * Playwright's WebKit don't (checked 2026-12-16, #428); a real iPhone is unverified (#394).
 *
 * WebKit picks what opening focuses by the sheet's styles as last worked out, which still have it
 * inert, so it would focus nothing (#414). Reading its height works them out again first.
 */
function riseBack(dialog: SheetScroller) {
  const from = dialog.scrollTop;
  dialog.toggleAttribute(RISING_BACK, true);
  dialog.toggleAttribute(LEAVING, false);
  dialog.toggleAttribute('inert', false);
  void dialog.clientHeight;
  dialog.showModal();
  dialog.scrollTo({ top: from, behavior: 'instant' });
  dialog.scrollTo({ top: dialog.scrollHeight });
}

/** The attribute a sheet carries while it rises back, which the stylesheet's `sheet` utility reads. */
const RISING_BACK = 'data-rising-back';

/**
 * The attribute a sheet carries on its way out, after `slideAway`, which the stylesheet's `sheet`
 * utility reads. It's not `inert` itself, which is about input, not looks.
 */
const LEAVING = 'data-leaving';

/**
 * Whether a `close` the dialog fired has nothing left to do. React's development-mode double effect
 * closes the dialog and opens it again, and the browser still fires that `close` afterwards, stale
 * once the dialog is open again. A sheet sliding away sent focus on as it closed the dialog.
 */
function closeHandled(dialog: SheetScroller) {
  return dialog.open || leaving(dialog);
}

/** Sends focus to `focusOnClose`, if the caller gave one and it's on the page. */
function sendFocus(focusOnClose: FocusTarget | undefined) {
  focusOnClose?.current?.focus();
}

/** Whether the sheet is on its way out, after `slideAway`. */
function leaving(dialog: SheetScroller) {
  return dialog.hasAttribute(LEAVING);
}

/**
 * Escape leaves the sheet through `leave`, rather than letting the browser hide it at once. A key
 * that would scroll the dialog itself up, such as Arrow Up on the close button, or Shift+Space in
 * content at its top, does nothing, so it can't scroll the sheet away by accident; inside content
 * that can scroll up, it scrolls that, and only that.
 *
 * Chromium aims a key's scroll from where the content's running scroll is headed, not from where it
 * is. So once a press is taking the content to its top, the next, held or pressed again, has nothing
 * left to scroll there while the content still reads as below its top, and it scrolled the dialog
 * instead (#436). The content keeps its overscroll in, which the stylesheet's `sheet` utility reads
 * from `KEY_SCROLLING`, from such a press until the key is let go.
 */
function onKeyDown(
  event: KeyboardEvent<HTMLDialogElement>,
  leave: (dialog: SheetScroller) => void,
) {
  if (event.defaultPrevented || event.nativeEvent.isComposing) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    leave(event.currentTarget);
    return;
  }
  if (!scrollsUp(event)) return;
  const scrolled = scrolledUpByKey(event.target, event.key);
  if (scrolled === 'dialog') event.preventDefault();
  else scrolled?.toggleAttribute(KEY_SCROLLING, true);
}

/** Lets a sheet's content pass its overscroll on again, once a key is let go or focus leaves. */
function keysLetGo(dialog: Pick<Element, 'querySelector'>) {
  dialog.querySelector(`[${KEY_SCROLLING}]`)?.toggleAttribute(KEY_SCROLLING, false);
}

/**
 * The attribute a sheet's content carries from a key's press that scrolls it until the key is let
 * go, which the stylesheet's `sheet` utility reads.
 */
const KEY_SCROLLING = 'data-key-scrolling';

function scrollsUp({ key, shiftKey }: { readonly key: string; readonly shiftKey: boolean }) {
  return key === 'ArrowUp' || key === 'PageUp' || key === 'Home' || (key === ' ' && shiftKey);
}

/**
 * What a key that scrolls up, pressed on `target`, scrolls: the dialog itself, when it's pressed
 * outside the sheet's content, or in content already at its top; otherwise the content. A key that
 * what has focus uses itself, as `usersOf` lists, scrolls nothing.
 */
function scrolledUpByKey(target: EventTarget, key: string): 'dialog' | Element | null {
  if (!(target instanceof Element)) return null;
  if (target.closest(usersOf(key)) !== null) return null;
  const content = target.closest('[data-sheet-content]');
  return content === null || atTop(content) ? 'dialog' : content;
}

/**
 * A selector for what uses `key`, one that scrolls up, itself: to move its caret, type, or change
 * its value. A field it leaves out scrolls with the key, so the sheet has to stop it (#509).
 * `:read-write` is text that can be edited, a number and a date included. Sheet.meta.md says how
 * the list was measured, and where a listed field can still let a key scroll.
 */
function usersOf(key: string) {
  switch (key) {
    case 'ArrowUp':
      return ':read-write, select, [type="range"], [type="radio"]';
    case 'PageUp':
      return 'textarea:read-write, [contenteditable]:read-write, select, [type="range"]';
    case 'Home':
      return ':read-write:not([type="date"], [type="time"]), select, [type="range"]';
    default:
      // Space, which also presses a button and opens a summary.
      return ':read-write, input:not([readonly], [type="range"]), select, button, summary';
  }
}

/** What the sheet uses of its dialog to move it. */
type SheetScroller = {
  readonly open: boolean;
  readonly scrollTop: number;
  readonly scrollHeight: number;
  readonly clientHeight: number;
  readonly scrollTo: (options: {
    readonly top: number;
    readonly behavior?: ScrollBehavior;
  }) => void;
  readonly close: () => void;
  readonly showModal: () => void;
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
