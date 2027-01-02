import { startTransition, useState, ViewTransition } from 'react';
import { assert, describe, expect, it, type Mock, onTestFinished, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { commands, userEvent } from 'vitest/browser';

import { createScheduler } from '@/utils/scheduler';

import { holdSheetMidSlide } from './Sheet.motion.testing';
import { atScrollWhere, CallerOfSheet, sheetRises } from './Sheet.testing';
import { guardTaps } from './tapGuard.testing';

// The guard on real time, as a person meets it: real slides, real view transitions, a real clock.

/** How long a control must stay still before it takes a tap: #441's 500 ms. */
const HOLD_MS = 500;

/** How much later than its hold a test lets the guard take a tap, for frames and a loaded machine. */
const SLACK_MS = 300;

/** How far a control moves before it counts as moved: #441's 10 px. */
const MOVE_PX = 10;

/** How long before the hold's end `tapUntilOneIsTaken` starts tapping. */
const EARLY_MS = 60;

/** How far into the hold `tapTooSoon` taps: with time left for a loaded machine's lag. */
const TOO_SOON_MS = 300;

/**
 * Resolves after `ms` of real time: the guard's hold, which these tests check a person meets, as
 * the owner asked on #441.
 */
function wait(ms: number) {
  // oxlint-disable-next-line motion/no-wait -- The time itself is under test: the tap guard's 500 ms on a real clock, with real waits, as the owner asked on #441.
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** A page with a button that opens a sheet asking "Is that you?", and `onYes` for its answer. */
function Opener({ onYes }: { readonly onYes: () => void }) {
  const [up, setUp] = useState(false);
  return (
    <>
      <button onClick={() => setUp(true)}>Change who you are</button>
      {up && (
        <CallerOfSheet title="Is that you?" applies="nothing" onClose={vi.fn()} onGone={vi.fn()}>
          <button onClick={onYes}>Yes, I’m Bob</button>
        </CallerOfSheet>
      )}
    </>
  );
}

/** The middle of the part of `element` on the screen. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element.
function middleOf(element: Element) {
  const box = element.getBoundingClientRect();
  const top = Math.max(box.top, 0);
  const bottom = Math.min(box.bottom, window.innerHeight);
  return { x: box.left + box.width / 2, y: (top + bottom) / 2 };
}

/**
 * Presses and lifts at `point`, on what the browser finds there, as a mouse does, and returns what
 * it found. Not `userEvent`, which waits for what it taps to stop moving.
 */
function tapAt(point: { readonly x: number; readonly y: number }) {
  const hit = document.elementFromPoint(point.x, point.y);
  const press = { bubbles: true, cancelable: true, isPrimary: true, pointerType: 'mouse' };
  hit?.dispatchEvent(new PointerEvent('pointerdown', { ...press, ...pointAt(point) }));
  hit?.dispatchEvent(new PointerEvent('pointerup', { ...press, ...pointAt(point) }));
  hit?.dispatchEvent(new MouseEvent('click', { ...press, detail: 1, ...pointAt(point) }));
  return hit;
}

/** The guard on the page's own clock and timers. */
function guarded() {
  return guardTaps(createScheduler(window));
}

/** Whether two of what `lastChangeOf` reads are places less than `MOVE_PX` apart. */
function near(a: boolean | number | undefined, b: boolean | number | undefined) {
  return typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < MOVE_PX;
}

/**
 * The guard on the page's own clock and timers. Each time the guard reads that clock to look at the
 * page, this looks too, so the first reading after a change is when the guard's hold starts. A scroll
 * event's time would need a frame's slack, since the guard can see a scroll before its event comes.
 *
 * This relies on the guard reading its clock when, and only when, it looks at the page, which its
 * interface doesn't promise. The exception is a scroll, left out below. The guard also notes the
 * time of the person's input, which comes before the changes timed here. If that stops being true:
 * - If the guard looks without reading its clock, or looks at a scroll, its hold can start before
 *   this says, and a correct guard fails as too soon. Look at that moment here too.
 * - If it reads its clock anywhere else without looking, this can say a change stopped sooner than
 *   it did, and a short hold passes. Leave that reading out, as at a scroll.
 */
function guardedAndWatched() {
  const scheduler = createScheduler(window);
  let looks: readonly ((now: number) => void)[] = [];
  // The last scroll, heard before the guard hears it. Its `eventPhase` is `NONE` once every
  // listener has run.
  let scroll: Event | null = null;
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM event.
  function scrolled(event: Event) {
    scroll = event;
  }
  const listening = { capture: true, passive: true } as const;
  window.addEventListener('scroll', scrolled, listening);
  onTestFinished(() => window.removeEventListener('scroll', scrolled, listening));
  const { settled } = guardTaps({
    ...scheduler,
    now() {
      const now = scheduler.now();
      // At a scroll, the guard only notes the time: it looks at the page at the next frame.
      const atScroll = scroll !== null && scroll.eventPhase !== Event.NONE;
      if (!atScroll) for (const look of looks) look(now);
      return now;
    },
  });
  return {
    settled,
    /**
     * Follows what `read` gives from now: where something is, in pixels, or whether something holds.
     * Returns what says when the guard first read its clock after `read`'s last change so far:
     * `NaN` before any. After a place is still for a reading, as a rise on a busy machine can be,
     * moving on less than `MOVE_PX` is no change, as it's no move for the guard.
     */
    lastChangeOf: (read: () => boolean | number | undefined) => {
      let was = read();
      let restedAt = was;
      let changing = false;
      let changedAt = Number.NaN;
      looks = [
        ...looks,
        (now) => {
          const is = read();
          if (is === was) {
            restedAt = is;
            changing = false;
          } else if (changing || !near(is, restedAt)) {
            changing = true;
            changedAt = now;
          }
          was = is;
        },
      ];
      return () => changedAt;
    },
  };
}

/** Whether a sheet that's leaving still covers the point `x`, `y`. */
function sheetCovers(x: number, y: number) {
  const panel = document.querySelector('[data-page-layer="cover"]');
  if (panel?.closest('[data-leaving]') === null || panel === null) return false;
  const box = panel.getBoundingClientRect();
  return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
}

/** Whether a sheet, up or leaving, covers any of `element`, as the guard reads a cover. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element.
function sheetCoversAnyOf(element: Element) {
  const cover = document.querySelector('[data-page-layer="cover"]')?.getBoundingClientRect();
  if (cover === undefined) return false;
  const box = element.getBoundingClientRect();
  return cover.top < box.bottom && cover.bottom > box.top;
}

/** The answer in an `Opener`'s sheet, once it's on the page. */
function answerOnPage() {
  return [...document.querySelectorAll('button')].find(
    (button) => button.textContent === 'Yes, I’m Bob',
  );
}

/**
 * Taps the middle of `element` at once, as `tapAt` does, and expects the tap to land on it. First
 * checks that the tap comes within the hold of `since`: a time, on the page's clock, before which
 * the guard can't have seen `element` still, given as what happened then. So a machine too slow to
 * tap in time fails here, naming why, rather than passing or failing by chance at the guard's
 * answer. `userEvent`'s round trip would land the tap later than the test says. `orIf` names
 * another cause of a late tap, when the test has one.
 */
function tapWithinTheHold(
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element.
  element: Element,
  since: { readonly at: number; readonly what: string },
  orIf?: string,
) {
  expect(
    performance.now() - since.at,
    `The tap came too long after ${since.what} for the guard's hold to cover it: ${orIf === undefined ? '' : `${orIf}, or `}the machine was too slow.`,
  ).toBeLessThan(HOLD_MS);
  expect(
    tapAt(middleOf(element)),
    'The tap landed on something else: the browser passed the control by, or something covered it.',
  ).toBe(element);
}

/**
 * Resolves `ms` after `since`, or at once if that has passed. First checks there's a time to count
 * from: a guard that never read its clock after the change gives `NaN`.
 */
function waitInto(since: { readonly at: () => number; readonly what: string }, ms: number) {
  expect(since.at(), `The guard never read its clock after ${since.what}.`).not.toBeNaN();
  return wait(Math.max(0, Math.round(since.at() + ms - performance.now())));
}

/**
 * Taps `element` through `tapWithinTheHold`, about 300 ms after `since`, and expects `onTap` not to
 * hear it. It catches a hold far too short however late `tapUntilOneIsTaken` starts, since a tap too
 * late to show anything fails. `orIf` names another cause of a late tap, when the test has one.
 */
async function tapTooSoon(
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element.
  element: Element,
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a Vitest mock, whose calls it checks.
  onTap: Mock,
  since: { readonly at: () => number; readonly what: string },
  orIf?: string,
) {
  await waitInto(since, TOO_SOON_MS);
  tapWithinTheHold(element, { at: since.at(), what: since.what }, orIf);
  expect(onTap).not.toHaveBeenCalled();
}

/**
 * Taps the middle of `element`, as `tapAt` does, again and again from just before its hold ends
 * until `onTap` hears one. Expects that to be no sooner than the hold after `since`, the first
 * moment the guard can have counted from, as `guardedAndWatched` gives it. Also expects it not much
 * later: the ceiling leaves room for a loaded machine's lag. `orIf` names another way the guard
 * could have held it too long, when the test has one.
 *
 * Tapping, rather than awaiting `whenTakesTaps`, leaves out the two still frames that waits for. It
 * also needs no tap to land at a set time, so lag alone never fails the "no sooner" half. But it
 * hides a short hold: when no tap lands in the hold's last 60 ms, that half passes whatever the hold.
 * So each test also calls `tapTooSoon`.
 */
async function tapUntilOneIsTaken(
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element.
  element: Element,
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a Vitest mock, whose calls it reads.
  onTap: Mock,
  since: { readonly at: () => number; readonly what: string },
  orIf?: string,
) {
  await waitInto(since, HOLD_MS - EARLY_MS);
  let takenAt = Infinity;
  while (takenAt === Infinity && performance.now() < since.at() + HOLD_MS + SLACK_MS) {
    expect(tapAt(middleOf(element))).toBe(element);
    if (onTap.mock.calls.length > 0) takenAt = performance.now();
    // oxlint-disable-next-line no-await-in-loop -- Each tap waits for the one before to have been ignored.
    else await wait(1);
  }
  const held = takenAt - since.at();
  // On a quiet machine, a correct guard takes one 500 to 509 ms after it, in both browsers, as the
  // taps come about 4 ms apart. So there a hold up to about 10 ms short can pass, and one 20 ms short
  // fails. On a busy machine one up to about 200 ms short can pass, as `tapTooSoon` catches the
  // rest. tapGuard.browser.test.tsx catches one 1 ms short whatever the machine, on a fake clock.
  expect(
    takenAt,
    `The guard took a tap ${held.toFixed(1)} ms after ${since.what}, sooner than its hold.`,
  ).toBeGreaterThanOrEqual(since.at() + HOLD_MS);
  expect(
    held,
    `The guard took no tap until far later than its hold after ${since.what}: it held too long, ${orIf === undefined ? '' : `or ${orIf}, `}or the machine was too slow.`,
  ).toBeLessThan(HOLD_MS + SLACK_MS);
  expect(onTap).toHaveBeenCalledOnce();
}

/**
 * Calls `act` once, as soon as a sheet on the page is marked as leaving, before the browser draws
 * any of its slide, until the test ends. Returns what says what `act` gave: `undefined` until then.
 */
function onceASheetLeaves<Result>(act: () => Result) {
  let result: Result | undefined;
  const observer = new MutationObserver(() => {
    if (document.querySelector('[data-leaving]') === null) return;
    observer.disconnect();
    result = act();
  });
  observer.observe(document.body, {
    subtree: true,
    attributes: true,
    attributeFilter: ['data-leaving'],
  });
  onTestFinished(() => observer.disconnect());
  return () => result;
}

/**
 * When the view transition now playing ends, on the page's clock: the latest end of its
 * animations not yet finished, which the guard holds what it moved through. `undefined` until it
 * has such animations, and while any is still to start.
 */
function transitionEnds(): number | undefined {
  const ends = document.getAnimations().flatMap(({ effect, startTime, playState }) => {
    // An earlier transition's finished animations can stay on the page's list.
    if (playState === 'finished' || !(effect instanceof KeyframeEffect)) return [];
    if (effect.pseudoElement?.startsWith('::view-transition') !== true) return [];
    return [
      startTime === null
        ? Number.NaN
        : Number(startTime) + Number(effect.getComputedTiming().endTime),
    ];
  });
  if (ends.length === 0 || ends.some(Number.isNaN)) return undefined;
  return Math.max(...ends);
}

/**
 * Holds the next sheet to open still, three quarters of the way up its rise, where an `Opener`'s
 * answer shows whole, until `letGo`. A busy machine draws few frames of a rise, so the first scroll
 * that shows the answer can come once the sheet has risen. Call it before the action that opens the
 * sheet.
 *
 * It turns every dialog's snapping off at once, as a sheet rising back has it, so no snap moves the
 * sheet on from where it's held. It does that now, with a stylesheet, so nothing on the page changes
 * between the jump and the test's tap: the guard reads the page at each change, and a read after
 * the jump would see the answer where it then rests, still, not moving.
 *
 * As the dialog opens, before the browser draws any of the rise, it jumps the sheet there, which
 * stops the browser's smooth scroll. It keeps the end of any scroll of the sheet short of fully
 * open from the sheet, and from `sheetRises`, which would take it for the end of the rise. WebKit
 * can send the jump's end only after the test has let go.
 */
function holdSheetMidRise() {
  let dialog: HTMLDialogElement | null = null;
  let heldAt = Number.NaN;
  const unsnapped = document.createElement('style');
  unsnapped.textContent = 'dialog { scroll-snap-type: none !important; }';
  document.head.append(unsnapped);

  function seek() {
    const opened = document.querySelector('dialog[open]');
    if (!(opened instanceof HTMLDialogElement)) return;
    marked.disconnect();
    dialog = opened;
    dialog.scrollTo({
      top: Math.round(((dialog.scrollHeight - dialog.clientHeight) * 3) / 4),
      behavior: 'instant',
    });
    heldAt = performance.now();
  }
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM event.
  function ended(event: Event) {
    if (dialog === null || event.target !== dialog) return;
    if (stillRising(dialog)) {
      event.stopPropagation();
      return;
    }
    // Fully open: it snaps again.
    unsnapped.remove();
  }

  const marked = new MutationObserver(seek);
  marked.observe(document, { subtree: true, attributes: true, attributeFilter: ['open'] });
  // On the window, on its way down, so before the sheet and `sheetRises` hear it.
  window.addEventListener('scrollend', ended, true);
  onTestFinished(() => {
    marked.disconnect();
    window.removeEventListener('scrollend', ended, true);
    unsnapped.remove();
  });

  return {
    /** When it jumped the sheet, on the page's clock: `NaN` until then. */
    heldAt: () => heldAt,
    /** Lets the sheet rise the rest of the way, smoothly, snapping again once it's fully open. */
    letGo(): void {
      dialog?.scrollTo({ top: dialog.scrollHeight });
    },
  };
}

/** Whether the sheet holding `element`, or that is `element`, is on its way up, short of fully open. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element.
function stillRising(element: Element) {
  const dialog = element.closest('dialog');
  return dialog !== null && dialog.scrollTop + dialog.clientHeight < dialog.scrollHeight - 1;
}

/** A pointer event's place on screen, at `point`. */
function pointAt(point: { readonly x: number; readonly y: number }) {
  return { clientX: point.x, clientY: point.y };
}

describe('the tap guard as a sheet slides away', () => {
  it('lets nothing the leaving sheet still covers take a tap', async () => {
    const onBread = vi.fn();
    function Page() {
      const [sheetUp, setSheetUp] = useState(true);
      return (
        <div className="flex h-dvh flex-col justify-end">
          <button className="h-16 w-full" onClick={onBread}>
            Claim the bread
          </button>
          {sheetUp && (
            <CallerOfSheet
              title="Who are you on this bill?"
              applies="nothing"
              onClose={vi.fn()}
              onGone={() => setSheetUp(false)}
            >
              {/* Tall, so it covers the bread for most of its slide. */}
              <p className="h-[80dvh]">Pick yourself.</p>
            </CallerOfSheet>
          )}
        </div>
      );
    }
    guarded();
    const screen = await render(<Page />);
    const sheet = screen.getByRole('dialog', { name: 'Who are you on this bill?' });
    const close = sheet.getByRole('button', { name: 'Close' });
    await expect.element(close).toBeInViewport({ ratio: 1 });
    const bread = screen.getByRole('button', { name: 'Claim the bread' }).element();
    const point = middleOf(bread);
    // As the sheet starts to leave, before its slide's first frame, so still over the bread: where
    // the browser sends a tap there, and a press and its click sent to it, as a mouse's are. Not
    // `userEvent`, whose round trip lets the slide end first (#428), as Sheet's tests say, and not
    // at a scroll of the slide, which a busy machine can draw only once it has passed the bread.
    const tapped = onceASheetLeaves(() => ({
      covered: sheetCovers(point.x, point.y),
      hit: tapAt(point),
    }));
    // Escape closes it at once, though its close button is still too new to take a tap.
    await userEvent.keyboard('{Escape}');
    await expect.poll(tapped, { message: 'The sheet never started leaving.' }).toBeDefined();
    const { covered, hit } = tapped() ?? {};
    expect(covered).toBe(true);
    // The sheet is inert as it leaves, so the browser sends the tap to the bread beneath.
    expect(hit).toBe(bread);
    await expect.element(sheet).not.toBeInTheDocument();
    expect(onBread).not.toHaveBeenCalled();
  });
});

describe('the tap guard as a sheet rises', () => {
  it('ignores a tap on a control in a sheet still rising, and takes one 500 ms after it stops', async () => {
    const onYes = vi.fn();
    const screen = await render(<Opener onYes={onYes} />);
    guarded();
    const risen = sheetRises({ scheduler: createScheduler(window) });
    const rise = holdSheetMidRise();
    // At the first scroll of the held rise with the answer wholly on screen, a tap where it is,
    // which must land on it, and whether the sheet was still rising then. The jump comes as the
    // answer first shows, so this can't tell a hold timed from the rise from one timed from the
    // answer showing, or a guard that ignores moves: the other tests in this file catch those.
    const midRise = atScrollWhere(
      () => {
        const box = answerOnPage()?.getBoundingClientRect();
        return box !== undefined && box.top >= 0 && box.bottom <= window.innerHeight;
      },
      () => {
        const answer = answerOnPage();
        assert(answer !== undefined);
        expect(rise.heldAt(), 'Nothing held the sheet part way up: it never jumped.').not.toBeNaN();
        const rising = stillRising(answer);
        tapWithinTheHold(answer, { at: rise.heldAt(), what: 'the sheet was held part way up' });
        return rising;
      },
      {
        waitingFor: 'a scroll of the rising sheet with its answer on screen',
        scheduler: createScheduler(window),
      },
    );
    await userEvent.click(screen.getByRole('button', { name: 'Change who you are' }));
    expect(await midRise, 'The sheet had risen fully before the tap: nothing held it.').toBe(true);
    expect(
      onYes,
      'The guard took a tap on the answer while the sheet still rose.',
    ).not.toHaveBeenCalled();
    rise.letGo();
    await risen;
    const sheet = answerOnPage()?.closest('dialog');
    assert(sheet !== null && sheet !== undefined);
    expect(
      stillRising(sheet),
      'The rise counted as ended while the sheet was still short of open.',
    ).toBe(false);
    await wait(HOLD_MS + 100);
    await userEvent.click(screen.getByRole('button', { name: 'Yes, I’m Bob' }));
    expect(
      onYes,
      'The guard took no tap on the answer 600 ms after the sheet rose.',
    ).toHaveBeenCalledOnce();
  });

  // A finger moves a little as it taps. That pans nothing, so the rise is no scroll of the
  // person's own, which would take its answer once it stopped instead of 500 ms later.
  it('counts the rise as a move though a finger moved just before', async () => {
    const onYes = vi.fn();
    const screen = await render(<Opener onYes={onYes} />);
    const { lastChangeOf } = guardedAndWatched();
    const risen = sheetRises({ scheduler: createScheduler(window) });
    const stoppedAt = lastChangeOf(() => answerOnPage()?.getBoundingClientRect().top);
    document.body.dispatchEvent(new Event('touchmove', { bubbles: true }));
    await userEvent.click(screen.getByRole('button', { name: 'Change who you are' }));
    await risen;
    const yes = screen.getByRole('button', { name: 'Yes, I’m Bob' });
    const since = { at: stoppedAt, what: 'the rise stopped' };
    await tapTooSoon(yes.element(), onYes, since);
    await tapUntilOneIsTaken(yes.element(), onYes, since);
  });

  // The page holds every sheet, but a sheet scrolls apart from it: its rise as the person's scroll
  // of the page carries on is no scroll of theirs.
  it('counts the rise as a move though the person was scrolling the page', async () => {
    const onYes = vi.fn();
    const screen = await render(
      <div className="h-[200dvh]">
        <Opener onYes={onYes} />
      </div>,
    );
    const { lastChangeOf } = guardedAndWatched();
    const opener = screen.getByRole('button', { name: 'Change who you are' }).element();
    const risen = sheetRises({ scheduler: createScheduler(window) });
    const stoppedAt = lastChangeOf(() => answerOnPage()?.getBoundingClientRect().top);
    // Opened from a script, or the keyboard, as the page scrolls: a click with no tap.
    const opened = atScrollWhere(
      () => true,
      () => {
        if (opener instanceof HTMLElement) opener.click();
      },
      { waitingFor: 'a scroll of the page', scheduler: createScheduler(window) },
    );
    await userEvent.wheel(document.body, { delta: { y: 200 } });
    await opened;
    await risen;
    const yes = screen.getByRole('button', { name: 'Yes, I’m Bob' });
    const since = { at: stoppedAt, what: 'the rise stopped' };
    await tapTooSoon(yes.element(), onYes, since);
    await tapUntilOneIsTaken(yes.element(), onYes, since);
  });
});

describe('the tap guard during a view transition', () => {
  /** Rows a view transition slides, slowly enough for a tap to land while it plays. */
  function Rows({ onTap }: { readonly onTap: (name: string) => void }) {
    const [order, setOrder] = useState(['Ana', 'Ben', 'Cy']);
    return (
      <>
        <style>{'::view-transition-group(.slow-move) { animation-duration: 3s; }'}</style>
        <button onClick={() => startTransition(() => setOrder(['Cy', 'Ana', 'Ben']))}>
          Put Cy first
        </button>
        <button onClick={() => onTap('total')}>Copy the total</button>
        <ul>
          {order.map((name) => (
            <ViewTransition key={name} default="none" update="slow-move">
              <li>
                <button className="block h-16 w-48" onClick={() => onTap(name)}>
                  {name}
                </button>
              </li>
            </ViewTransition>
          ))}
        </ul>
      </>
    );
  }

  it('ignores a tap on any control while one plays, even one it doesn’t move', async () => {
    const onTap = vi.fn();
    const screen = await render(<Rows onTap={onTap} />);
    guarded();
    await userEvent.click(screen.getByRole('button', { name: 'Put Cy first' }));
    await expect
      .poll(() => document.activeViewTransition ?? null, {
        message:
          'No view transition was seen playing: none started, or its 3 s had passed before the first look, as the machine was too slow.',
      })
      .not.toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Copy the total' }));
    expect(
      document.activeViewTransition,
      'The tap came after the 3 s view transition had ended: the machine was too slow.',
    ).not.toBeNull();
    expect(onTap).not.toHaveBeenCalled();
    await document.activeViewTransition?.finished;
  });

  it('keeps what it moved waiting 500 ms after it ends', async () => {
    const onTap = vi.fn();
    const screen = await render(<Rows onTap={onTap} />);
    guarded();
    await userEvent.click(screen.getByRole('button', { name: 'Put Cy first' }));
    await expect
      .poll(transitionEnds, {
        message:
          'The view transition had ended before the test could read it: the machine was too slow.',
      })
      .toBeDefined();
    const ended = transitionEnds() ?? Number.NaN;
    await document.activeViewTransition?.finished;
    // The guard holds what moved until its last read while the transition plays, at its last frame.
    const cy = screen.getByRole('button', { name: 'Cy' });
    tapWithinTheHold(cy.element(), { at: ended, what: 'the view transition ended' });
    expect(onTap).not.toHaveBeenCalled();
    await wait(HOLD_MS);
    await userEvent.click(cy);
    expect(onTap).toHaveBeenCalledExactlyOnceWith('Cy');
  });
});

describe('the tap guard with a sheet', () => {
  // The browser's own wheel scroll animates, even under reduced motion, so this is a motion test.
  it('lets the wheel scroll a sheet, and Escape close it, while its controls wait', async () => {
    const onTap = vi.fn();
    const onClose = vi.fn();
    guarded();
    const screen = await render(
      <CallerOfSheet title="Is that you?" applies="nothing" onClose={onClose} onGone={vi.fn()}>
        <button className="h-[150dvh] w-full" onClick={onTap}>
          Yes, I’m Bob
        </button>
      </CallerOfSheet>,
    );
    const sheet = screen.getByRole('dialog', { name: 'Is that you?' });
    const yes = sheet.getByRole('button', { name: 'Yes, I’m Bob' });
    const content = sheet.getByRole('region', { name: 'Is that you?' });
    await expect.element(sheet.getByRole('button', { name: 'Close' })).toBeInViewport();
    await userEvent.click(yes);
    expect(onTap).not.toHaveBeenCalled();
    await userEvent.wheel(content, { delta: { y: 200 } });
    await expect
      .poll(() => content.element().scrollTop, {
        message: 'The wheel never scrolled the sheet: the guard, or the page, stopped it.',
      })
      .toBeGreaterThan(0);
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe('the tap guard as a sheet slides away, on its clock', () => {
  it('keeps what a closing sheet still covers waiting until 500 ms after it’s uncovered', async () => {
    const onBread = vi.fn();
    function Page() {
      const [sheetUp, setSheetUp] = useState(true);
      return (
        <div className="flex h-dvh flex-col justify-end">
          <button className="h-16 w-full" onClick={onBread}>
            Claim the bread
          </button>
          {sheetUp && (
            <CallerOfSheet
              title="Who are you on this bill?"
              applies="nothing"
              onClose={vi.fn()}
              onGone={() => setSheetUp(false)}
            >
              {/* Tall, so it covers the bread for most of its slide. */}
              <p className="h-[80dvh]">Pick yourself.</p>
            </CallerOfSheet>
          )}
        </div>
      );
    }
    const { settled, lastChangeOf } = guardedAndWatched();
    const screen = await render(<Page />);
    const sheet = screen.getByRole('dialog', { name: 'Who are you on this bill?' });
    await expect.element(sheet.getByRole('button', { name: 'Close' })).toBeInViewport({ ratio: 1 });
    await settled();
    const bread = screen.getByRole('button', { name: 'Claim the bread' }).element();
    const uncoveredAt = lastChangeOf(() => sheetCoversAnyOf(bread));
    await userEvent.keyboard('{Escape}');
    await expect.element(sheet).not.toBeInTheDocument();
    const since = { at: uncoveredAt, what: 'the bread was uncovered' };
    await tapTooSoon(bread, onBread, since);
    await tapUntilOneIsTaken(bread, onBread, since);
  });
});

describe('the tap guard with reduced motion', () => {
  it('ignores a tap on a control in a sheet that appeared at once', async () => {
    await commands.emulateReducedMotion(true);
    onTestFinished(() => commands.emulateReducedMotion(false));
    const onTap = vi.fn();
    const { settled } = guarded();
    const rendering = performance.now();
    const screen = await render(
      <CallerOfSheet title="Is that you?" applies="nothing" onClose={vi.fn()} onGone={vi.fn()}>
        <button onClick={onTap}>Yes, I’m Bob</button>
      </CallerOfSheet>,
    );
    await settled();
    const yes = screen.getByRole('button', { name: 'Yes, I’m Bob' });
    tapWithinTheHold(yes.element(), { at: rendering, what: 'the sheet started rendering' });
    expect(onTap).not.toHaveBeenCalled();
    await wait(HOLD_MS);
    await userEvent.click(yes);
    expect(onTap).toHaveBeenCalledOnce();
  });

  it('keeps what a closed sheet uncovered waiting 500 ms', async () => {
    await commands.emulateReducedMotion(true);
    onTestFinished(() => commands.emulateReducedMotion(false));
    const onBread = vi.fn();
    function Page() {
      const [sheetUp, setSheetUp] = useState(true);
      return (
        <div className="flex h-dvh flex-col justify-end">
          <button className="h-16 w-full" onClick={onBread}>
            Claim the bread
          </button>
          {sheetUp && (
            <CallerOfSheet
              title="Who are you on this bill?"
              applies="nothing"
              onClose={vi.fn()}
              onGone={() => setSheetUp(false)}
            >
              <p className="h-[80dvh]">Pick yourself.</p>
            </CallerOfSheet>
          )}
        </div>
      );
    }
    const { settled } = guarded();
    const screen = await render(<Page />);
    const sheet = screen.getByRole('dialog', { name: 'Who are you on this bill?' });
    await settled();
    const closing = performance.now();
    await userEvent.keyboard('{Escape}');
    await expect.element(sheet).not.toBeInTheDocument();
    const bread = screen.getByRole('button', { name: 'Claim the bread' });
    tapWithinTheHold(bread.element(), { at: closing, what: 'Escape was sent' });
    expect(onBread).not.toHaveBeenCalled();
    await wait(HOLD_MS);
    await userEvent.click(bread);
    expect(onBread).toHaveBeenCalledOnce();
  });
});

describe('the tap guard as a sheet slides away, control by control', () => {
  it('lets a control the leaving sheet uncovers sooner take taps sooner, each 500 ms after it’s uncovered', async () => {
    const onRename = vi.fn();
    const onBread = vi.fn();
    function Page() {
      const [sheetUp, setSheetUp] = useState(true);
      return (
        <div className="flex h-dvh flex-col justify-between pt-24">
          <button className="h-16 w-full" onClick={onRename}>
            Rename the receipt
          </button>
          <button className="h-16 w-full" onClick={onBread}>
            Claim the bread
          </button>
          {sheetUp && (
            <CallerOfSheet
              title="Who are you on this bill?"
              applies="nothing"
              onClose={vi.fn()}
              onGone={() => setSheetUp(false)}
            >
              {/* Tall, so it covers both: it uncovers the receipt's name early in its slide, the bread at its end. */}
              <p className="h-[80dvh]">Pick yourself.</p>
            </CallerOfSheet>
          )}
        </div>
      );
    }
    const { settled, lastChangeOf } = guardedAndWatched();
    const screen = await render(<Page />);
    const sheet = screen.getByRole('dialog', { name: 'Who are you on this bill?' });
    await expect.element(sheet.getByRole('button', { name: 'Close' })).toBeInViewport({ ratio: 1 });
    await settled();
    const rename = screen.getByRole('button', { name: 'Rename the receipt' }).element();
    const bread = screen.getByRole('button', { name: 'Claim the bread' }).element();
    const uncovered = {
      rename: lastChangeOf(() => sheetCoversAnyOf(rename)),
      bread: lastChangeOf(() => sheetCoversAnyOf(bread)),
    };
    // Held half way down, past the receipt's name and still over the bread, for as long as the name's
    // 500 ms take: sliding on, it would uncover the bread too soon after for a busy machine to tap
    // the name between the two.
    const slide = holdSheetMidSlide();
    await userEvent.keyboard('{Escape}');
    await slide.held();
    expect(sheetCoversAnyOf(bread)).toBe(true);
    await expect
      .poll(uncovered.rename, {
        message:
          'The held sheet never uncovered the receipt’s name, or the guard never read its clock after.',
      })
      .not.toBeNaN();

    // The receipt's name takes a tap 500 ms after it's uncovered, while the bread, still covered,
    // takes none.
    const named = { at: uncovered.rename, what: 'the receipt’s name was uncovered' };
    await tapTooSoon(rename, onRename, named);
    await tapUntilOneIsTaken(
      rename,
      onRename,
      named,
      'held it as long as the bread, still covered',
    );
    expect(tapAt(middleOf(bread))).toBe(bread);
    expect(onBread).not.toHaveBeenCalled();

    // Then the bread takes one, 500 ms after the sheet slides on and uncovers it.
    slide.letGo();
    await expect
      .poll(uncovered.bread, {
        message:
          'The leaving sheet never uncovered the bread, or the guard never read its clock after.',
      })
      .not.toBeNaN();
    const since = { at: uncovered.bread, what: 'the bread was uncovered' };
    await tapTooSoon(bread, onBread, since);
    await tapUntilOneIsTaken(bread, onBread, since);
  });
});
