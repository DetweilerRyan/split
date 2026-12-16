import { StrictMode, useRef, useState, type ReactNode } from 'react';
import { assert, describe, expect, it, onTestFinished, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { cdp, page, server, userEvent, type Locator } from 'vitest/browser';

import { type DiscardWarning, Sheet } from './Sheet';
import { atScrollWhere, CallerOfSheet } from './Sheet.testing';

const title = 'There’s already an account named Bob. Is that you?';

/** Sends one touch event through the browser's own input, at `timestamp` seconds since the epoch. */
async function touch(
  type: 'touchStart' | 'touchMove' | 'touchEnd',
  point: { readonly x: number; readonly y: number } | undefined,
  timestamp: number,
) {
  await cdp().send('Input.dispatchTouchEvent', {
    type,
    touchPoints: point === undefined ? [] : [point],
    timestamp,
  });
}

/** Now, in seconds since the epoch, as CDP takes a touch's time. */
function now() {
  return (performance.timeOrigin + performance.now()) / 1000;
}

/** The middle of what `locator` finds, where it is now. */
function middle(locator: Locator) {
  const box = locator.element().getBoundingClientRect();
  return { x: Math.round(box.left + box.width / 2), y: Math.round(box.top + box.height / 2) };
}

/**
 * Whether an element shows on screen now, read at once, with no retry: laid out, and with its top
 * above the screen's bottom edge.
 */
function onScreen(element: { readonly getBoundingClientRect: () => DOMRect }) {
  const box = element.getBoundingClientRect();
  return box.height > 0 && box.top < window.innerHeight;
}

/** How many dialogs the browser's accessibility tree holds, as a screen reader would find them. */
async function dialogsInAccessibilityTree() {
  // The test runs in a frame of the browser's page, so read every frame's tree.
  const { frameTree } = await cdp().send('Page.getFrameTree');
  type FrameTree = {
    readonly frame: { readonly id: string };
    readonly childFrames?: readonly FrameTree[] | undefined;
  };
  function ids(tree: FrameTree): readonly string[] {
    return [tree.frame.id, ...(tree.childFrames ?? []).flatMap(ids)];
  }
  const frameIds = ids(frameTree);
  const trees = await Promise.all(
    frameIds.map((frameId) => cdp().send('Accessibility.getFullAXTree', { frameId })),
  );
  return trees
    .flatMap(({ nodes }) => nodes)
    .filter((node) => !node.ignored && node.role?.value === 'dialog').length;
}

/**
 * Touches the middle of `from`, drags the finger down the screen by `distance` pixels, or up it
 * for a negative one, over `milliseconds`, and lifts it. The browser's own scrolling handles the
 * touches, as it would a person's. Each touch carries its time, so the browser reads the drag's
 * speed from them, not from when the busy test machine gets round to sending them.
 */
async function drag(from: Locator, distance: number, milliseconds = 100) {
  const { x, y } = middle(from);
  const steps = 10;
  const start = now();
  function at(step: number) {
    return start + (milliseconds * step) / steps / 1000;
  }
  await touch('touchStart', { x, y }, at(0));
  for (let step = 1; step <= steps; step += 1) {
    await touch('touchMove', { x, y: y + Math.round((distance * step) / steps) }, at(step));
  }
  // Lifted where it stopped, a moment later, so the drag ends at rest rather than mid-flick.
  await touch('touchEnd', undefined, at(steps + 1));
}

/**
 * Waits until `locator` has stopped moving: in the same place at three reads in a row, 200 ms
 * apart, and gives its top. Unlike Playwright's own wait for a still element, it doesn't scroll the
 * element into view, which would stop the sheet mid-rise.
 */
async function untilStill(locator: Locator) {
  const tops: number[] = [];
  await expect
    .poll(
      () => {
        tops.push(locator.element().getBoundingClientRect().top);
        const [a, b, c] = tops.slice(-3);
        return tops.length >= 3 && a === b && b === c;
      },
      { interval: 200, timeout: 5000 },
    )
    .toBe(true);
  return tops.at(-1);
}

/**
 * Resolves at the next `scrollend` of `scroller`, such as the sheet's content once a key has
 * scrolled it. Call it before the action that scrolls, so the end can't come first.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- elements are DOM nodes, which a readonly type can't describe.
function scrollEndsOf(scroller: Element): Promise<void> {
  return new Promise((resolve) => {
    scroller.addEventListener('scrollend', () => resolve(), { once: true });
  });
}

/** What can say where it is on screen, such as an element. */
type Placed = { readonly getBoundingClientRect: () => DOMRect };

/** The sheet's heading and its close button, which tell where it is. */
type SheetParts = { readonly heading: Placed; readonly close: Placed };

/**
 * Closes the sheet, and taps its opener in the page, at once, at the first scroll after which
 * `slid` holds as the sheet slides away. Gives the tops of its heading and close button once it
 * has come back, before it moves on.
 */
async function riseBackMidSlide(
  {
    sheet,
    heading,
    opener,
  }: { readonly sheet: Locator; readonly heading: Locator; readonly opener: Locator },
  slid: (parts: SheetParts) => boolean,
) {
  const openerElement = opener.element();
  assert(openerElement instanceof HTMLElement);
  const close = sheet.getByRole('button', { name: 'Close' });
  const parts = { heading: heading.element(), close: close.element() };
  const tapped = atScrollWhere(
    () => slid(parts),
    () => {
      // Not `userEvent`, which can't tap at a given scroll: testing conventions ask for it, but
      // its round trip lets the slide end first under load (#414's review).
      openerElement.click();
      // React brings the sheet back in a microtask the tap queued, so read once that has run.
      return new Promise<{ readonly heading: number; readonly close: number }>((resolve) => {
        queueMicrotask(() =>
          resolve({
            heading: parts.heading.getBoundingClientRect().top,
            close: parts.close.getBoundingClientRect().top,
          }),
        );
      });
    },
    { waitingFor: 'a scroll of the sheet sliding away to the point the test taps at' },
  );
  await userEvent.click(close);
  return tapped;
}

/** Whether the heading has slid more than 20 px down from where it was open, at `openTop`. */
function slidPast(openTop: number | undefined) {
  return ({ heading }: Pick<SheetParts, 'heading'>) =>
    heading.getBoundingClientRect().top > (openTop ?? 0) + 20;
}

/** Whether the close button has slid out of sight, below the screen's bottom edge. */
function closeOutOfSight({ close }: Pick<SheetParts, 'close'>) {
  return close.getBoundingClientRect().top >= window.innerHeight;
}

type PageProps = {
  readonly onClose: () => void;
  readonly onGone: () => void;
  /** Called on a tap on the page's own button, with whether the sheet was still rendered. */
  readonly onTapBehind: (sheetShown: boolean) => void;
  /** Where focus goes when the sheet closes: the name field, or by default what opened it. */
  readonly focus: 'name' | 'opener';
  readonly applies: 'nothing' | 'atOnce';
  readonly discardWarning: DiscardWarning | undefined;
  readonly content: ReactNode;
};

/**
 * A page that opens the sheet from a button, beside a field the sheet may send focus to. The sheet
 * closes itself from one of its answers, and the page unmounts it at once from the other.
 */
function Page({
  onClose,
  onGone,
  onTapBehind,
  focus,
  applies,
  discardWarning,
  content,
}: PageProps) {
  const [sheet, setSheet] = useState<'none' | 'open' | 'leaving'>('none');
  const name = useRef<HTMLInputElement>(null);
  return (
    <>
      <button onClick={() => setSheet('open')}>Join</button>
      <input ref={name} aria-label="Your name" />
      <button onClick={() => onTapBehind(sheet !== 'none')}>Save draft</button>
      {/* Like a tap on something that isn't a control, it leaves focus where it is. */}
      <button onMouseDown={(event) => event.preventDefault()} onClick={() => setSheet('none')}>
        Drop the sheet
      </button>
      {sheet !== 'none' && (
        <Sheet
          title={title}
          open={sheet === 'open'}
          applies={applies}
          focusOnClose={focus === 'name' ? name : undefined}
          discardWarning={discardWarning}
          onClose={() => {
            onClose();
            setSheet('leaving');
          }}
          onGone={() => {
            onGone();
            setSheet('none');
          }}
        >
          {({ close }) => (
            <>
              {content}
              <button onClick={close}>Yes, I’m Bob</button>
              <button onClick={() => setSheet('none')}>No, I’m someone else</button>
            </>
          )}
        </Sheet>
      )}
    </>
  );
}

/** Opens the sheet from its button, and waits until it has risen fully into view. */
async function openSheet({
  focus = 'opener',
  applies = 'nothing',
  discardWarning,
  content = <p>Bob joined 5 minutes ago.</p>,
  mode = 'plain',
}: Partial<Omit<PageProps, 'onClose' | 'onGone' | 'onTapBehind'>> & {
  readonly mode?: 'plain' | 'strict';
} = {}) {
  const onClose = vi.fn();
  const onGone = vi.fn();
  const onTapBehind = vi.fn<(sheetShown: boolean) => void>();
  const pageElement = (
    <Page
      onClose={onClose}
      onGone={onGone}
      onTapBehind={onTapBehind}
      focus={focus}
      applies={applies}
      discardWarning={discardWarning}
      content={content}
    />
  );
  const screen = await render(
    mode === 'strict' ? <StrictMode>{pageElement}</StrictMode> : pageElement,
  );
  const opener = screen.getByRole('button', { name: 'Join' });
  await userEvent.click(opener);
  const sheet = screen.getByRole('dialog', { name: title });
  const heading = sheet.getByRole('heading', { name: title });
  const openTop = await untilStill(heading);
  const close = sheet.getByRole('button', { name: applies === 'atOnce' ? 'Done' : 'Close' });
  await expect.element(close).toBeInViewport({ ratio: 1 });
  return { screen, opener, onClose, onGone, onTapBehind, sheet, heading, openTop };
}

/** Expects the sheet still open, its heading still where it was when it opened. */
async function expectStillOpen(heading: Locator, openTop: number | undefined) {
  expect(await untilStill(heading)).toBe(openTop);
}

/** Forty rows, taller than the screen. */
const rows = (
  <ul>
    {Array.from({ length: 40 }, (_, index) => (
      <li key={index} className="py-2">
        Row {index + 1}
      </li>
    ))}
  </ul>
);

describe('Sheet', () => {
  it('opens named by its title, risen fully into view, with focus on its first control', async () => {
    const { sheet, heading } = await openSheet();
    await expect.element(heading).toBeInViewport({ ratio: 1 });
    await expect.element(sheet.getByRole('button', { name: 'Close' })).toHaveFocus();
  });

  // Not in WebKit: it reads the browser's accessibility tree through `cdp()`, which only Chromium
  // has.
  it.skipIf(server.browser === 'webkit')(
    'is the one dialog a screen reader finds, once open',
    async () => {
      const { heading } = await openSheet();
      await expect.element(heading).toBeInViewport({ ratio: 1 });
      expect(await dialogsInAccessibilityTree()).toBe(1);
    },
  );

  it('keeps the page behind it from being reached, by tap or by Tab', async () => {
    const onClick = vi.fn();
    const screen = await render(
      <>
        <button onClick={onClick}>Behind the sheet</button>
        <CallerOfSheet title={title} applies="nothing" onClose={vi.fn()} onGone={vi.fn()}>
          <button>Yes, I’m Bob</button>
        </CallerOfSheet>
      </>,
    );
    const behind = screen.getByRole('button', { name: 'Behind the sheet' });
    await expect.element(screen.getByRole('dialog', { name: title })).toBeVisible();
    for (let press = 0; press < 5; press += 1) {
      await userEvent.tab();
      await expect.element(behind).not.toHaveFocus();
    }
    // `force` clicks where the button is without waiting for it to be clickable, so the sheet's
    // scrim takes the click instead, and closes the sheet.
    await userEvent.click(behind, { force: true });
    expect(onClick).not.toHaveBeenCalled();
  });

  it('stays open through React’s development-mode double effect', async () => {
    const { heading, openTop, onClose } = await openSheet({ mode: 'strict' });
    await expectStillOpen(heading, openTop);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('shows what it’s given in front of itself, in its layer, where it can be seen and heard', async () => {
    const screen = await render(
      <CallerOfSheet
        title={title}
        applies="nothing"
        onClose={vi.fn()}
        onGone={vi.fn()}
        inFront={<output className="fixed right-4 bottom-4">Link copied.</output>}
      >
        <p>Bob joined 5 minutes ago.</p>
      </CallerOfSheet>,
    );
    const sheet = screen.getByRole('dialog', { name: title });
    const status = sheet.getByRole('status');
    await expect.element(status).toHaveTextContent('Link copied.');
    await expect.element(status).toBeVisible();
    // Once it's leaving, the page is live again and shows its own, so the sheet stops showing it.
    await userEvent.click(sheet.getByRole('button', { name: 'Close' }));
    expect(screen.getByText('Link copied.').query()).toBeNull();
  });

  it('closes with its close button, and returns focus to what opened it', async () => {
    const { sheet, opener, onClose } = await openSheet();
    await userEvent.click(sheet.getByRole('button', { name: 'Close' }));
    await expect.element(sheet).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalledOnce();
    await expect.element(opener).toHaveFocus();
  });

  it('closes on Escape, and returns focus to what opened it', async () => {
    const { sheet, opener, onClose } = await openSheet();
    await userEvent.keyboard('{Escape}');
    await expect.element(sheet).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalledOnce();
    await expect.element(opener).toHaveFocus();
  });

  it('scrolls closed on another request to close, such as Android’s back gesture', async () => {
    const { sheet, opener, onClose } = await openSheet();
    const dialog = sheet.element();
    assert(dialog instanceof HTMLDialogElement);
    // `requestClose` asks as the back gesture does, through the dialog's `cancel`.
    const closeButton = sheet.getByRole('button', { name: 'Close' }).element();
    dialog.requestClose();
    // Read at once, with no retry: a sheet the browser closed itself would already be hidden.
    expect(onScreen(closeButton)).toBe(true);
    await expect.element(sheet).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalledOnce();
    await expect.element(opener).toHaveFocus();
  });

  it('stays open on Arrow Up, Page Up and Home from its close button', async () => {
    const { sheet, heading, openTop, onClose } = await openSheet();
    await expect.element(sheet.getByRole('button', { name: 'Close' })).toHaveFocus();
    await userEvent.keyboard('{ArrowUp}{PageUp}{Home}');
    await expectStillOpen(heading, openTop);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('scrolls its content to the top on Home, and stays open on the next press', async () => {
    const { sheet, heading, openTop, onClose } = await openSheet({ content: rows });
    const first = sheet.getByText('Row 1', { exact: true });
    // The scroll down isn't what this checks, so the wheel gives it, in both browsers.
    await userEvent.wheel(sheet.getByText('Row 5', { exact: true }), { delta: { y: 300 } });
    await expect.element(first).not.toBeInViewport();
    await userEvent.click(sheet.getByText('Row 12', { exact: true }));
    // Row 1 shows whole a few pixels before the content reaches its top, and the next press must
    // find it there, at rest (#428).
    const scrolledUp = scrollEndsOf(sheet.getByRole('region', { name: title }).element());
    await userEvent.keyboard('{Home}');
    await scrolledUp;
    await expect.element(first).toBeInViewport({ ratio: 1 });
    await userEvent.keyboard('{Home}{ArrowUp}');
    await expectStillOpen(heading, openTop);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes on a tap on the scrim above it, not on a tap inside it', async () => {
    const { sheet, heading, openTop, onClose } = await openSheet();
    await userEvent.click(heading);
    await expectStillOpen(heading, openTop);
    expect(onClose).not.toHaveBeenCalled();
    // The scrim is the dialog's own top; `force` taps it without waiting for it to be clickable.
    await userEvent.click(sheet, { position: { x: 8, y: 8 }, force: true });
    await expect.element(sheet).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('closes on a tap on the scrim beside it, on a screen wider than the sheet', async () => {
    await page.viewport(900, 600);
    onTestFinished(() => page.viewport(414, 896));
    const { sheet, heading, onClose } = await openSheet();
    const { top } = heading.element().getBoundingClientRect();
    // Level with the heading, at the screen's left edge, beside the sheet.
    await userEvent.click(sheet, { position: { x: 8, y: Math.round(top) }, force: true });
    await expect.element(sheet).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalledOnce();
  });

  // Not in WebKit: it drags a finger through `cdp()`, which only Chromium has, and Playwright's
  // WebKit can only tap.
  it.skipIf(server.browser === 'webkit')(
    'closes on a swipe down, and returns focus to what opened it',
    async () => {
      const { sheet, heading, opener, onClose } = await openSheet();
      await drag(heading, 300);
      await expect.element(sheet).not.toBeInTheDocument();
      expect(onClose).toHaveBeenCalledOnce();
      await expect.element(opener).toHaveFocus();
    },
  );

  // Not in WebKit: it drags a finger through `cdp()`, which only Chromium has, and Playwright's
  // WebKit can only tap.
  it.skipIf(server.browser === 'webkit')(
    'settles back open after a slow drag down a third of its height',
    async () => {
      const { sheet, heading, openTop, onClose } = await openSheet();
      const close = sheet.getByRole('button', { name: 'Close' }).element().getBoundingClientRect();
      const height = window.innerHeight - close.top;
      await drag(heading, Math.round(height / 3), 600);
      await expectStillOpen(heading, openTop);
      expect(onClose).not.toHaveBeenCalled();
    },
  );

  // Not in WebKit: it drags a finger through `cdp()`, which only Chromium has, and Playwright's
  // WebKit can only tap. The wheel's version below runs in both.
  it.skipIf(server.browser === 'webkit')(
    'scrolls content taller than the screen inside itself at a finger, keeping its heading in view',
    async () => {
      const { sheet, heading, openTop } = await openSheet({ content: rows });
      await expect.element(sheet.getByText('Row 40')).not.toBeInViewport();
      await drag(sheet.getByText('Row 5', { exact: true }), -300);
      await expect.element(sheet.getByText('Row 1', { exact: true })).not.toBeInViewport();
      await expectStillOpen(heading, openTop);
    },
  );

  it('scrolls content taller than the screen inside itself at the wheel, keeping its heading in view', async () => {
    const { sheet, heading, openTop } = await openSheet({ content: rows });
    await expect.element(sheet.getByText('Row 40')).not.toBeInViewport();
    await userEvent.wheel(sheet.getByText('Row 5', { exact: true }), { delta: { y: 300 } });
    await expect.element(sheet.getByText('Row 1', { exact: true })).not.toBeInViewport();
    await expectStillOpen(heading, openTop);
  });

  // Not in WebKit: it drags a finger through `cdp()`, which only Chromium has, and Playwright's
  // WebKit can only tap.
  it.skipIf(server.browser === 'webkit')(
    'scrolls its content back, rather than closing, when a swipe down starts by scrolling it',
    async () => {
      const { sheet, heading, openTop, onClose } = await openSheet({ content: rows });
      const first = sheet.getByText('Row 1', { exact: true });
      await drag(sheet.getByText('Row 5', { exact: true }), -150);
      await expect.element(first).not.toBeInViewport({ ratio: 1 });
      // The swipe is far longer than the content has to scroll back. If the rest of it carried on to
      // the sheet, it would close it.
      await drag(sheet.getByText('Row 8', { exact: true }), 400);
      await expect.element(first).toBeInViewport({ ratio: 1 });
      await expectStillOpen(heading, openTop);
      expect(onClose).not.toHaveBeenCalled();
    },
  );

  it('sends focus where the caller asks when it closes', async () => {
    const { screen, sheet } = await openSheet({ focus: 'name' });
    await userEvent.click(sheet.getByRole('button', { name: 'Close' }));
    await expect.element(sheet).not.toBeInTheDocument();
    await expect.element(screen.getByRole('textbox', { name: 'Your name' })).toHaveFocus();
  });

  it('sends focus where the caller asks when the caller closes it', async () => {
    const { screen, sheet, onClose } = await openSheet({ focus: 'name' });
    await userEvent.click(sheet.getByRole('button', { name: 'No, I’m someone else' }));
    await expect.element(sheet).not.toBeInTheDocument();
    await expect.element(screen.getByRole('textbox', { name: 'Your name' })).toHaveFocus();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('returns focus to what opened it when the caller closes it', async () => {
    const { sheet, opener } = await openSheet();
    await userEvent.click(sheet.getByRole('button', { name: 'No, I’m someone else' }));
    await expect.element(sheet).not.toBeInTheDocument();
    await expect.element(opener).toHaveFocus();
  });

  it('closes with Done in place of its close button when its changes apply at once', async () => {
    const { sheet, opener, onClose } = await openSheet({ applies: 'atOnce' });
    const done = sheet.getByRole('button', { name: 'Done' });
    await expect.element(done).toHaveFocus();
    await expect.element(sheet.getByRole('button', { name: 'Close' })).not.toBeInTheDocument();
    await userEvent.click(done);
    await expect.element(sheet).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalledOnce();
    await expect.element(opener).toHaveFocus();
  });

  it('closes the way its close button does when its content closes it', async () => {
    const { sheet, opener, onClose } = await openSheet();
    await userEvent.click(sheet.getByRole('button', { name: 'Yes, I’m Bob' }));
    await expect.element(sheet).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalledOnce();
    await expect.element(opener).toHaveFocus();
  });

  it('stays open, ending above the keyboard, when the keyboard shortens the screen', async () => {
    onTestFinished(() => page.viewport(414, 896));
    const content = (
      <>
        {rows}
        <input aria-label="Bob’s nickname" />
      </>
    );
    const { sheet, heading, onClose } = await openSheet({ content });
    const nickname = sheet.getByRole('textbox', { name: 'Bob’s nickname' });
    await userEvent.click(nickname);
    // A phone's keyboard, where the browser shrinks the page for it, as the app asks. The browser
    // then scrolls the focused field into sight within the sheet's content, which must end above it.
    await page.viewport(414, 360);
    await untilStill(heading);
    await expect.element(heading).toBeInViewport({ ratio: 1 });
    const contentRegion = sheet.getByRole('region', { name: title });
    expect(contentRegion.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(360);
    await expect.element(nickname).toHaveFocus();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('lets the page behind take a tap while it slides away', async () => {
    const { screen, sheet, onClose, onTapBehind } = await openSheet();
    await userEvent.click(sheet.getByRole('button', { name: 'Close' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    // The tap landed while the sheet was still on its way out, not after it had gone.
    expect(onTapBehind).toHaveBeenCalledExactlyOnceWith(true);
    await expect.element(sheet).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('hands the page back as soon as it starts to slide away', async () => {
    const { screen, sheet, heading, opener, openTop, onGone } = await openSheet({ content: rows });
    const headingElement = heading.element();
    await userEvent.click(sheet.getByRole('button', { name: 'Close' }));
    await expect
      .poll(() => headingElement.getBoundingClientRect().top)
      .toBeGreaterThan((openTop ?? 0) + 20);
    // Each read at once, with no retry, while the sheet is still on screen.
    expect(document.activeElement).toBe(opener.element());
    await userEvent.tab();
    expect(document.activeElement).toBe(
      screen.getByRole('textbox', { name: 'Your name' }).element(),
    );
    expect(onScreen(headingElement)).toBe(true);
    expect(onGone).not.toHaveBeenCalled();
  });

  // Not in WebKit: it reads the browser's accessibility tree through `cdp()`, which only Chromium
  // has.
  it.skipIf(server.browser === 'webkit')(
    'leaves the accessibility tree as soon as it starts to slide away',
    async () => {
      const { sheet, heading, openTop } = await openSheet({ content: rows });
      const headingElement = heading.element();
      await userEvent.click(sheet.getByRole('button', { name: 'Close' }));
      await expect
        .poll(() => headingElement.getBoundingClientRect().top)
        .toBeGreaterThan((openTop ?? 0) + 20);
      // Read at once, with no retry, while the sheet is still on screen.
      expect(await dialogsInAccessibilityTree()).toBe(0);
      expect(onScreen(headingElement)).toBe(true);
    },
  );

  it('moves focus only once when its caller drops it mid-slide', async () => {
    const { screen, sheet, heading, openTop, onGone } = await openSheet({ focus: 'name' });
    const name = screen.getByRole('textbox', { name: 'Your name' }).element();
    const drop = screen.getByRole('button', { name: 'Drop the sheet' }).element();
    assert(name instanceof HTMLElement && drop instanceof HTMLElement);
    const parts = { heading: heading.element() };
    // Once closing has sent focus to the field, and the sheet is part way down.
    const dropped = atScrollWhere(
      () => document.activeElement === name && slidPast(openTop)(parts),
      () => {
        // The person taps somewhere that isn't a control, which leaves nothing focused, then the
        // page drops the sheet on its way out. Focusing the field again would open a phone's
        // keyboard.
        name.blur();
        // Not `userEvent`, which can't tap at a given scroll: testing conventions ask for it, but
        // its round trip lets the slide end first under load (#428).
        drop.click();
      },
      { waitingFor: 'a scroll past 20 px down, with focus on the field' },
    );
    await userEvent.click(sheet.getByRole('button', { name: 'Close' }));
    await dropped;
    await expect.element(sheet).not.toBeInTheDocument();
    expect(onGone).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(document.body);
  });

  it('rises again from where it is when its opener is tapped as it slides away', async () => {
    const opened = await openSheet({ content: rows });
    const { sheet, heading, openTop, onGone } = opened;
    const cameBack = await riseBackMidSlide(opened, slidPast(openTop));
    // It carries on from part way down, rather than jumping open.
    expect(cameBack.heading).toBeGreaterThan((openTop ?? 0) + 5);
    await expectStillOpen(heading, openTop);
    expect(onGone).not.toHaveBeenCalled();
    await expect.element(sheet.getByRole('button', { name: 'Close' })).toHaveFocus();
  });

  it('rises again from out of sight when its opener is tapped once its close has slid out of sight', async () => {
    const opened = await openSheet({ content: rows });
    const { sheet, heading, openTop, onGone } = opened;
    const cameBack = await riseBackMidSlide(opened, closeOutOfSight);
    // It carries on from out of sight, rather than jumping its close into view as it takes focus.
    expect(cameBack.close).toBeGreaterThanOrEqual(window.innerHeight);
    await expectStillOpen(heading, openTop);
    expect(onGone).not.toHaveBeenCalled();
    await expect.element(sheet.getByRole('button', { name: 'Close' })).toHaveFocus();
  });

  it('keeps the page behind it from being reached by Tab again once it rises back', async () => {
    const opened = await openSheet({ content: rows });
    const { screen, heading, opener, openTop } = opened;
    await riseBackMidSlide(opened, slidPast(openTop));
    await expectStillOpen(heading, openTop);
    const behind = [
      opener,
      screen.getByRole('textbox', { name: 'Your name' }),
      screen.getByRole('button', { name: 'Save draft' }),
      screen.getByRole('button', { name: 'Drop the sheet' }),
    ].map((locator) => locator.element());
    // Back from its first control, as well as on from its last: the page comes before it.
    for (const keys of ['{Shift>}{Tab}{/Shift}', '{Tab}']) {
      for (let press = 0; press < 5; press += 1) {
        await userEvent.keyboard(keys);
        expect(behind).not.toContain(document.activeElement);
      }
    }
  });

  it('finishes closing when the page grows while it slides away, as a phone’s keyboard goes', async () => {
    onTestFinished(() => page.viewport(414, 896));
    await page.viewport(414, 500);
    const { sheet, onClose } = await openSheet();
    await userEvent.click(sheet.getByRole('button', { name: 'Close' }));
    await page.viewport(414, 896);
    await expect.element(sheet).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('rises again, rather than closing, when something sends it back out of sight mid-rise', async () => {
    const onClose = vi.fn();
    const screen = await render(
      <CallerOfSheet title={title} applies="nothing" onClose={onClose} onGone={vi.fn()}>
        <p>Bob joined 5 minutes ago.</p>
      </CallerOfSheet>,
    );
    const sheet = screen.getByRole('dialog', { name: title });
    const dialog = sheet.element();
    // Once it has started to rise, jump it back out of sight, as a snap does when the content's
    // layout changes mid-scroll.
    await expect.poll(() => dialog.scrollTop).toBeGreaterThan(0);
    dialog.scrollTo({ top: 0, behavior: 'instant' });
    await expect.element(sheet.getByRole('button', { name: 'Close' })).toBeInViewport({ ratio: 1 });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('lets a tap reach a control inside it while it’s still rising', async () => {
    const onTap = vi.fn();
    const button = page.getByRole('button', { name: 'Yes, I’m Bob' });
    // At the first scroll that shows 20 px of the button, while the sheet still rises: what a tap
    // at the middle of what shows would land on, and whether a click there reaches the button. A
    // tap sent then, through `userEvent` or `cdp()`, is a round trip the rise can outlast under
    // load (#428), and nothing can hold a scroll still. A tall button leaves most of the rise for
    // that scroll to come in.
    const midRise = atScrollWhere(
      () => {
        const shown = button.query();
        return shown !== null && shown.getBoundingClientRect().top < window.innerHeight - 20;
      },
      () => {
        const shown = button.element();
        const box = shown.getBoundingClientRect();
        const dialog = shown.closest('dialog');
        assert(dialog !== null);
        const hit = document.elementFromPoint(
          box.left + box.width / 2,
          (box.top + Math.min(box.bottom, window.innerHeight)) / 2,
        );
        const rising = dialog.scrollTop + dialog.clientHeight < dialog.scrollHeight - 1;
        // Not `userEvent`, which can't tap at a given scroll: testing conventions ask for it, but
        // its round trip lets the rise end first under load (#428).
        if (hit instanceof HTMLElement) hit.click();
        return { reaches: hit === shown, rising, taps: onTap.mock.calls.length };
      },
      { waitingFor: 'a scroll that shows 20 px of the button' },
    );
    await render(
      <CallerOfSheet title={title} applies="nothing" onClose={vi.fn()} onGone={vi.fn()}>
        <button className="h-96 w-full" onClick={onTap}>
          Yes, I’m Bob
        </button>
      </CallerOfSheet>,
    );
    expect(await midRise).toStrictEqual({ reaches: true, rising: true, taps: 1 });
  });
});

/** A discard warning whose question the person answers with `answer`, every time. */
function discardWarning(answer: boolean) {
  return {
    question: 'Discard the name you typed?',
    confirm: vi.fn<(question: string) => boolean>(() => answer),
  };
}

/** Each way a person closes the sheet, other than a swipe, which the tests below take in turn. */
const waysToClose: readonly (readonly [string, (sheet: Locator) => Promise<void> | void])[] = [
  ['its close button', (sheet) => userEvent.click(sheet.getByRole('button', { name: 'Close' }))],
  ['Escape', () => userEvent.keyboard('{Escape}')],
  [
    'a tap on the scrim',
    (sheet) => userEvent.click(sheet, { position: { x: 8, y: 8 }, force: true }),
  ],
  ['its content', (sheet) => userEvent.click(sheet.getByRole('button', { name: 'Yes, I’m Bob' }))],
  [
    'another request to close',
    (sheet) => {
      const dialog = sheet.element();
      assert(dialog instanceof HTMLDialogElement);
      dialog.requestClose();
    },
  ],
];

describe('Sheet holding something the person would lose', () => {
  it.each(waysToClose)(
    'asks before %s closes it, and stays open when the person says no',
    async (_, close) => {
      const warning = discardWarning(false);
      const { sheet, heading, openTop, onClose } = await openSheet({ discardWarning: warning });
      await close(sheet);
      expect(warning.confirm).toHaveBeenCalledExactlyOnceWith('Discard the name you typed?');
      await expectStillOpen(heading, openTop);
      expect(onClose).not.toHaveBeenCalled();
    },
  );

  it.each(waysToClose)('closes from %s once the person agrees', async (_, close) => {
    const warning = discardWarning(true);
    const { sheet, opener, onClose } = await openSheet({ discardWarning: warning });
    await close(sheet);
    await expect.element(sheet).not.toBeInTheDocument();
    expect(warning.confirm).toHaveBeenCalledExactlyOnceWith('Discard the name you typed?');
    expect(onClose).toHaveBeenCalledOnce();
    await expect.element(opener).toHaveFocus();
  });

  // Not in WebKit: it drags a finger through `cdp()`, which only Chromium has, and Playwright's
  // WebKit can only tap.
  it.skipIf(server.browser === 'webkit')(
    'asks once a swipe down takes it out of sight, and rises back open when the person says no',
    async () => {
      const warning = discardWarning(false);
      const { heading, openTop, onClose } = await openSheet({ discardWarning: warning });
      await drag(heading, 300);
      await expect.poll(() => warning.confirm.mock.calls.length).toBe(1);
      await expectStillOpen(heading, openTop);
      expect(warning.confirm).toHaveBeenCalledExactlyOnceWith('Discard the name you typed?');
      expect(onClose).not.toHaveBeenCalled();
    },
  );

  // Not in WebKit: it drags a finger through `cdp()`, which only Chromium has, and Playwright's
  // WebKit can only tap.
  it.skipIf(server.browser === 'webkit')(
    'closes on a swipe down once the person agrees',
    async () => {
      const warning = discardWarning(true);
      const { sheet, heading, onClose } = await openSheet({ discardWarning: warning });
      await drag(heading, 300);
      await expect.element(sheet).not.toBeInTheDocument();
      expect(warning.confirm).toHaveBeenCalledExactlyOnceWith('Discard the name you typed?');
      expect(onClose).toHaveBeenCalledOnce();
    },
  );

  // Not in WebKit: it drags a finger through `cdp()`, which only Chromium has, and Playwright's
  // WebKit can only tap.
  it.skipIf(server.browser === 'webkit')(
    'asks nothing when a slow drag lets it settle back open',
    async () => {
      const warning = discardWarning(false);
      const { sheet, heading, openTop } = await openSheet({ discardWarning: warning });
      const close = sheet.getByRole('button', { name: 'Close' }).element().getBoundingClientRect();
      await drag(heading, Math.round((window.innerHeight - close.top) / 3), 600);
      await expectStillOpen(heading, openTop);
      expect(warning.confirm).not.toHaveBeenCalled();
    },
  );
});
