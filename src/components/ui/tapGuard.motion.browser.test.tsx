import { startTransition, useState, ViewTransition } from 'react';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { commands, userEvent } from 'vitest/browser';

import { createScheduler } from '@/utils/scheduler';

import { atScrollWhere, CallerOfSheet, sheetRises } from './Sheet.testing';
import { whenTakesTaps } from './tapGuard';
import { guardTaps } from './tapGuard.testing';

// The guard on real time, as a person meets it: real slides, real view transitions, a real clock.

/** How long a control must stay still before it takes a tap: #441's 500 ms. */
const HOLD_MS = 500;

/** How much later than its hold a test lets the guard take a tap, for frames and a loaded machine. */
const SLACK_MS = 300;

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

/** Whether a sheet that's leaving still covers the point `x`, `y`. */
function sheetCovers(x: number, y: number) {
  const panel = document.querySelector('[data-tap-layer="cover"]');
  if (panel?.closest('[data-leaving]') === null || panel === null) return false;
  const box = panel.getBoundingClientRect();
  return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
}

/** Whether a sheet that's leaving still covers any of `element`, as the guard reads a cover. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element.
function sheetCoversAnyOf(element: Element) {
  const panel = document.querySelector('[data-tap-layer="cover"]');
  if (panel?.closest('[data-leaving]') === null || panel === null) return false;
  const box = element.getBoundingClientRect();
  const cover = panel.getBoundingClientRect();
  return cover.top < box.bottom && cover.bottom > box.top;
}

/**
 * Follows a sheet's scrolls from now, as it rises or leaves, until the test ends. Returns what
 * says when the scroll before the last one so far came, on the page's clock: the last one's, if
 * it's the only one, and `-Infinity` before any. The guard can see a control in the sheet move to
 * where a scroll leaves it up to a frame before that scroll's event reaches the page, as it did in
 * both browsers, so it can't have seen the control still any sooner than the scroll before.
 */
function sheetStoppedScrolling() {
  let last = -Infinity;
  let before = -Infinity;
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM event.
  function scrolled({ target }: Event) {
    if (!(target instanceof HTMLDialogElement)) return;
    before = last;
    last = performance.now();
  }
  const listening = { capture: true, passive: true } as const;
  window.addEventListener('scroll', scrolled, listening);
  onTestFinished(() => window.removeEventListener('scroll', scrolled, listening));
  return () => (before === -Infinity ? last : before);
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
  expect(tapAt(middleOf(element))).toBe(element);
}

/**
 * Waits until the guard says `element` takes taps, then taps its middle at once, as `tapAt` does,
 * and expects the tap to land on it. First checks the guard said so no sooner than the hold after
 * `since`, as `tapWithinTheHold` takes it, and not much later: the ceiling leaves room for a frame
 * or two, and a loaded machine's lag. A guard that took taps on it sooner, as if the move before
 * `since` were the person's own, fails the first check whatever the machine's speed. `orIf` names
 * another way the guard could have held it too long, when the test has one.
 */
async function tapOnceItTakesTaps(
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element.
  element: Element,
  since: { readonly at: number; readonly what: string },
  orIf?: string,
) {
  await whenTakesTaps(element);
  const held = performance.now() - since.at;
  expect(
    held,
    `The guard took taps sooner than its hold after ${since.what}.`,
  ).toBeGreaterThanOrEqual(HOLD_MS);
  expect(
    held,
    `The guard took taps far later than its hold after ${since.what}: it held too long, ${orIf === undefined ? '' : `or ${orIf}, `}or the machine was too slow.`,
  ).toBeLessThan(HOLD_MS + SLACK_MS);
  expect(tapAt(middleOf(element))).toBe(element);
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
    function yes() {
      return [...document.querySelectorAll('button')].find(
        (button) => button.textContent === 'Yes, I’m Bob',
      );
    }
    // At the first scroll of the rise with the answer wholly on screen, a tap where it is.
    const midRise = atScrollWhere(
      () => {
        const box = yes()?.getBoundingClientRect();
        return box !== undefined && box.top >= 0 && box.bottom <= window.innerHeight;
      },
      () => {
        const answer = yes();
        return answer !== undefined && tapAt(middleOf(answer)) === answer;
      },
      {
        waitingFor: 'a scroll of the rising sheet with its answer on screen',
        scheduler: createScheduler(window),
      },
    );
    await userEvent.click(screen.getByRole('button', { name: 'Change who you are' }));
    expect(await midRise).toBe(true);
    expect(onYes).not.toHaveBeenCalled();
    await risen;
    await wait(HOLD_MS + 100);
    await userEvent.click(screen.getByRole('button', { name: 'Yes, I’m Bob' }));
    expect(onYes).toHaveBeenCalledOnce();
  });

  // A finger moves a little as it taps. That pans nothing, so the rise is no scroll of the
  // person's own, which would take its answer once it stopped instead of 500 ms later.
  it('counts the rise as a move though a finger moved just before', async () => {
    const onYes = vi.fn();
    const screen = await render(<Opener onYes={onYes} />);
    guarded();
    const risen = sheetRises({ scheduler: createScheduler(window) });
    const stoppedAt = sheetStoppedScrolling();
    document.body.dispatchEvent(new Event('touchmove', { bubbles: true }));
    await userEvent.click(screen.getByRole('button', { name: 'Change who you are' }));
    await risen;
    const stopped = stoppedAt();
    const yes = screen.getByRole('button', { name: 'Yes, I’m Bob' });
    // About 300 ms after the rise stopped: too soon.
    await wait(Math.max(0, Math.round(stopped + 300 - performance.now())));
    tapWithinTheHold(yes.element(), { at: stopped, what: 'the rise’s last scroll but one' });
    expect(onYes).not.toHaveBeenCalled();
    await tapOnceItTakesTaps(yes.element(), {
      at: stopped,
      what: 'the rise’s last scroll but one',
    });
    expect(onYes).toHaveBeenCalledOnce();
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
    guarded();
    const opener = screen.getByRole('button', { name: 'Change who you are' }).element();
    const risen = sheetRises({ scheduler: createScheduler(window) });
    const stoppedAt = sheetStoppedScrolling();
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
    const stopped = stoppedAt();
    const yes = screen.getByRole('button', { name: 'Yes, I’m Bob' });
    // About 300 ms after the rise stopped: too soon.
    await wait(Math.max(0, Math.round(stopped + 300 - performance.now())));
    tapWithinTheHold(yes.element(), { at: stopped, what: 'the rise’s last scroll but one' });
    expect(onYes).not.toHaveBeenCalled();
    await tapOnceItTakesTaps(yes.element(), {
      at: stopped,
      what: 'the rise’s last scroll but one',
    });
    expect(onYes).toHaveBeenCalledOnce();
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
    const { settled } = guarded();
    const screen = await render(<Page />);
    const sheet = screen.getByRole('dialog', { name: 'Who are you on this bill?' });
    await expect.element(sheet.getByRole('button', { name: 'Close' })).toBeInViewport({ ratio: 1 });
    await settled();
    const bread = screen.getByRole('button', { name: 'Claim the bread' }).element();
    const point = middleOf(bread);
    // The last scroll of the leaving sheet at which it still covers the bread, on the page's clock.
    // The guard can't see the bread uncovered before then, so its 500 ms start no sooner. It reads
    // in the same scroll that uncovers the bread, at times a moment before this test would.
    let covered = 0;
    const uncovered = atScrollWhere(
      () => {
        if (document.querySelector('[data-leaving]') === null) return false;
        if (!sheetCoversAnyOf(bread)) return true;
        covered = performance.now();
        return false;
      },
      () => performance.now(),
      {
        waitingFor: 'a scroll of the leaving sheet that uncovers the bread',
        scheduler: createScheduler(window),
      },
    );
    await userEvent.keyboard('{Escape}');
    const at = await uncovered;
    await expect.element(sheet).not.toBeInTheDocument();

    // About 300 ms after it was uncovered: too soon. Tapped at once, where the bread is, so the
    // tap lands when the test says; `userEvent`'s round trip would land it later.
    await wait(Math.max(0, Math.round(at + 300 - performance.now())));
    // A machine too slow to tap within the hold fails here, rather than at the tap.
    expect(
      performance.now() - covered,
      "The tap came too long after the last scroll that covered the bread for the guard's hold to cover it, or no scroll was seen to cover it: the machine was too slow.",
    ).toBeLessThan(HOLD_MS);
    expect(tapAt(point)).toBe(bread);
    expect(onBread).not.toHaveBeenCalled();

    // Once the guard says the bread takes taps: no sooner than 500 ms after it was uncovered, and
    // not much later. The ceiling leaves room for a frame or two, and a loaded machine's lag.
    await whenTakesTaps(bread);
    const held = performance.now() - covered;
    expect(
      held,
      'The guard took taps sooner than its hold after the last scroll that covered the bread.',
    ).toBeGreaterThanOrEqual(HOLD_MS);
    expect(
      held,
      'The guard took taps far later than its hold after the last scroll that covered the bread: it held too long, or the machine was too slow.',
    ).toBeLessThan(HOLD_MS + SLACK_MS);
    expect(tapAt(point)).toBe(bread);
    expect(onBread).toHaveBeenCalledOnce();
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
    const { settled } = guarded();
    const screen = await render(<Page />);
    const sheet = screen.getByRole('dialog', { name: 'Who are you on this bill?' });
    await expect.element(sheet.getByRole('button', { name: 'Close' })).toBeInViewport({ ratio: 1 });
    await settled();
    const rename = screen.getByRole('button', { name: 'Rename the receipt' }).element();
    const bread = screen.getByRole('button', { name: 'Claim the bread' }).element();
    // The last scroll of the leaving sheet at which it still covers each, on the page's clock, as
    // "keeps what a closing sheet still covers waiting…" times it: the guard's 500 ms for each
    // start no sooner.
    const covered = { rename: Number.NaN, bread: Number.NaN };
    const uncovered = atScrollWhere(
      () => {
        if (document.querySelector('[data-leaving]') === null) return false;
        const now = performance.now();
        if (sheetCoversAnyOf(rename)) covered.rename = now;
        if (!sheetCoversAnyOf(bread)) return true;
        covered.bread = now;
        return false;
      },
      () => undefined,
      {
        waitingFor: 'a scroll of the leaving sheet that uncovers the bread',
        scheduler: createScheduler(window),
      },
    );
    await userEvent.keyboard('{Escape}');
    await uncovered;
    // A first frame too late to see the sheet still covering a control leaves nothing to time from.
    function slidPast(control: string) {
      return `The leaving sheet had slid past ${control} by its first scroll: the machine was too slow to draw the slide`;
    }
    expect(covered.rename, slidPast('the receipt’s name')).not.toBeNaN();
    expect(covered.bread, slidPast('the bread')).not.toBeNaN();

    // Once the guard says the receipt's name takes taps, 500 ms after the last scroll that covered
    // it and not much later, it takes one. The bread, uncovered later, is tapped in the same moment,
    // within its own 500 ms, and doesn't. A guard that held both alike fails here: no such moment
    // is left.
    await tapOnceItTakesTaps(
      rename,
      { at: covered.rename, what: 'the last scroll that covered the receipt’s name' },
      'held it as long as a control uncovered later',
    );
    tapWithinTheHold(
      bread,
      { at: covered.bread, what: 'the last scroll that covered the bread' },
      'the guard held the receipt’s name as long as the bread',
    );
    expect(onRename).toHaveBeenCalledOnce();
    expect(onBread).not.toHaveBeenCalled();

    // Then the bread takes one, 500 ms after the last scroll that covered it and not much later.
    await tapOnceItTakesTaps(bread, {
      at: covered.bread,
      what: 'the last scroll that covered the bread',
    });
    expect(onBread).toHaveBeenCalledOnce();
  });
});
