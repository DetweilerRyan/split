import { assert, describe, expect, it, onTestFinished, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { cdp, commands, page, server, userEvent, type Locator } from 'vitest/browser';

import { createScheduler } from '@/utils/scheduler';

import {
  drag,
  followSlide,
  holdSheetMidSlide,
  type Placed,
  scrollEndsOf,
  slidPast,
  untilOpen,
  untilStill,
} from './Sheet.motion.testing';
import {
  discardWarning,
  openSheetPage,
  rows,
  rowsAround,
  sheetTitle as title,
} from './Sheet.page.testing';
import { atScrollWhere, CallerOfSheet } from './Sheet.testing';

// Each test that turns reduced motion on turns it off again as it finishes, so it can't reach
// another test.
describe('Sheet with reduced motion', () => {
  it('is fully open as soon as it renders, rather than rising', async () => {
    await commands.emulateReducedMotion(true);
    onTestFinished(() => commands.emulateReducedMotion(false));
    const screen = await render(
      <CallerOfSheet title={title} applies="nothing" onClose={vi.fn()} onGone={vi.fn()}>
        <button>Yes, it’s me</button>
      </CallerOfSheet>,
    );
    const end = screen.getByRole('button', { name: 'Yes, it’s me' }).element();
    // Read at once, with no retry: a sheet that scrolled open smoothly would still be below.
    expect(end.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight);
  });

  it('closes with its close button', async () => {
    await commands.emulateReducedMotion(true);
    onTestFinished(() => commands.emulateReducedMotion(false));
    const onGone = vi.fn();
    const screen = await render(
      <CallerOfSheet title={title} applies="nothing" onClose={vi.fn()} onGone={onGone}>
        <button>Yes, it’s me</button>
      </CallerOfSheet>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    await expect.poll(() => onGone.mock.calls.length).toBe(1);
    await expect.element(screen.getByRole('dialog', { name: title })).not.toBeInTheDocument();
  });
});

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

/** The sheet's heading and its close button, which tell where it is. */
type SheetParts = { readonly heading: Placed; readonly close: Placed };

/**
 * Closes the sheet, and taps its opener in the page, at once, at the first scroll after which
 * `slid` holds as the sheet slides away. With no tap guard running, this checks the component's
 * `open` returning to `true` mid-slide, not a tap a person can make: under the app's guard, that
 * tap waits until the sheet has uncovered the opener for 500 ms (#441), and the keyboard brings it
 * back instead. Gives the tops of its heading and close button once it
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
      return Promise.resolve().then(() => ({
        heading: parts.heading.getBoundingClientRect().top,
        close: parts.close.getBoundingClientRect().top,
      }));
    },
    {
      waitingFor: 'a scroll of the sheet sliding away to the point the test taps at',
      scheduler: createScheduler(window),
    },
  );
  await userEvent.click(close);
  return tapped;
}

/** Whether the close button has slid out of sight, below the screen's bottom edge. */
function closeOutOfSight({ close }: Pick<SheetParts, 'close'>) {
  return close.getBoundingClientRect().top >= window.innerHeight;
}

/**
 * Scrolls the sheet's content, which holds `rows` or `rowsAround`, less than a page down with the
 * wheel, and waits for it to come to rest there.
 */
async function wheelContentDown(sheet: Locator) {
  const atRest = scrollEndsOf(sheet.getByRole('region', { name: title }).element());
  await userEvent.wheel(sheet.getByText('Row 5', { exact: true }), { delta: { y: 300 } });
  await atRest;
  await expect.element(sheet.getByText('Row 1', { exact: true })).not.toBeInViewport();
}

/** Scrolls the content down, and gives it focus with a click on a row, so keys scroll it. */
async function scrollContentDown(sheet: Locator) {
  await wheelContentDown(sheet);
  await userEvent.click(sheet.getByText('Row 12', { exact: true }));
  await expect.element(sheet.getByRole('region', { name: title })).toHaveFocus();
}

/** Moves focus from the sheet's close button to the first control in its content, `field`. */
async function tabToField(field: Locator) {
  // The first Tab reaches the content itself.
  await userEvent.tab();
  await userEvent.tab();
  await expect.element(field).toHaveFocus();
}

/**
 * Expects keys pressed in the sheet's content to have scrolled it to its top, and only it: the
 * sheet still open where it was, never slid down, as `slid` followed it, and not closed.
 */
async function expectOnlyContentScrolledUp(
  {
    sheet,
    heading,
    openTop,
    onClose,
  }: {
    readonly sheet: Locator;
    readonly heading: Locator;
    readonly openTop: number;
    readonly onClose: () => void;
  },
  slid: () => boolean,
) {
  await expect
    .element(sheet.getByText('Row 1', { exact: true }), {
      message:
        'The content never showed its first row whole: the keys stopped short of its top, or scrolled the sheet away.',
    })
    .toBeInViewport({ ratio: 1 });
  await expectStillOpen(heading, openTop);
  expect(slid(), 'The sheet slid down on a key pressed in its content.').toBe(false);
  expect(onClose).not.toHaveBeenCalled();
}

/** Opens the sheet from its button, and waits until it has risen fully into view. */
async function openSheet(options: Parameters<typeof openSheetPage>[0] = {}) {
  const opened = await openSheetPage(options);
  const openTop = await untilOpen(opened.heading);
  await expect.element(opened.close).toBeInViewport({ ratio: 1 });
  return { ...opened, openTop };
}

/** Expects the sheet still open, its heading still where it was when it opened. */
async function expectStillOpen(heading: Locator, openTop: number) {
  expect(await untilStill(heading)).toBe(openTop);
}

/**
 * Whether an element shows on screen now, read at once, with no retry: laid out, and with its top
 * above the screen's bottom edge.
 */
function onScreen(element: { readonly getBoundingClientRect: () => DOMRect }) {
  const box = element.getBoundingClientRect();
  return box.height > 0 && box.top < window.innerHeight;
}

// What only shows while the sheet moves, and what the browser's own scrolling animates, which
// reduced motion doesn't stop: a key's, the wheel's and a finger's, with its snapping after.
describe('Sheet as it moves', () => {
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

  it('stays open on Arrow Up held in its content as the content reaches its top', async () => {
    const opened = await openSheet({ content: rows });
    await scrollContentDown(opened.sheet);
    const slid = followSlide(opened.heading, opened.openTop);
    // At a keyboard's rate, and far more repeats than it takes to scroll the content back, so some
    // come as the content's scroll is about to reach its top (#436).
    await commands.holdKey('ArrowUp', 20);
    await expectOnlyContentScrolledUp(opened, slid);
  });

  it.each([
    ['Home', '{Home}{Home}'],
    ['PageUp', '{PageUp}{PageUp}'],
    ['Shift+Space', '{Shift>}[Space][Space]{/Shift}'],
  ])(
    'stays open on %s pressed twice in its content, the second as the first scrolls it to its top',
    async (_, presses) => {
      const opened = await openSheet({ content: rows });
      await scrollContentDown(opened.sheet);
      const slid = followSlide(opened.heading, opened.openTop);
      // One press takes the content to its top, and the second comes while it's still on its way.
      await userEvent.keyboard(presses);
      await expectOnlyContentScrolledUp(opened, slid);
    },
  );

  it('stays open on Shift+Space in its content at its top', async () => {
    const opened = await openSheet({ content: rows });
    await userEvent.click(opened.sheet.getByText('Row 2', { exact: true }));
    await expect.element(opened.sheet.getByRole('region', { name: title })).toHaveFocus();
    const slid = followSlide(opened.heading, opened.openTop);
    await userEvent.keyboard('{Shift>}[Space]{/Shift}');
    await expectOnlyContentScrolledUp(opened, slid);
  });

  it.each([
    ['Arrow Up in a checkbox', 'checkbox', '{ArrowUp}'],
    ['Page Up in a text input', 'text', '{PageUp}'],
    ['Home in a date', 'date', '{Home}'],
    ['Home in a time', 'time', '{Home}'],
    ['Shift+Space in a range', 'range', '{Shift>}[Space]{/Shift}'],
  ])('stays open on %s, with its content at its top', async (_, type, presses) => {
    const opened = await openSheet({
      content: rowsAround(<input type={type} aria-label="Field" />),
    });
    await tabToField(opened.sheet.getByLabelText('Field'));
    const slid = followSlide(opened.heading, opened.openTop);
    await userEvent.keyboard(presses);
    await expectOnlyContentScrolledUp(opened, slid);
  });

  it('stays open on Arrow Up held on a checkbox as the content reaches its top', async () => {
    const opened = await openSheet({
      content: rowsAround(<input type="checkbox" aria-label="Field" />),
    });
    await wheelContentDown(opened.sheet);
    await tabToField(opened.sheet.getByRole('checkbox', { name: 'Field' }));
    const slid = followSlide(opened.heading, opened.openTop);
    await commands.holdKey('ArrowUp', 20);
    await expectOnlyContentScrolledUp(opened, slid);
  });

  // Not in WebKit: it drags a finger through `cdp()`, which only Chromium has, and Playwright's
  // WebKit can only tap.
  it.skipIf(server.browser === 'webkit')(
    'closes on a swipe down that starts on its content at its top, after a key scrolled it there',
    async () => {
      const { sheet, onClose } = await openSheet({ content: rows });
      await scrollContentDown(sheet);
      const scrolledUp = scrollEndsOf(sheet.getByRole('region', { name: title }).element());
      await userEvent.keyboard('{Home}');
      await scrolledUp;
      await drag(sheet.getByText('Row 5', { exact: true }), 400);
      await expect.element(sheet).not.toBeInTheDocument();
      expect(onClose).toHaveBeenCalledOnce();
    },
  );

  // Not in WebKit: it drags a finger through `cdp()`, which only Chromium has, and Playwright's
  // WebKit can only tap.
  it.skipIf(server.browser === 'webkit')(
    'closes on a swipe down from its content once focus has left it, though the key that scrolled it never comes up',
    async () => {
      const { sheet, onClose } = await openSheet({ content: rows });
      await scrollContentDown(sheet);
      const content = sheet.getByRole('region', { name: title }).element();
      assert(content instanceof HTMLElement);
      onTestFinished(() => userEvent.keyboard('{/Home}'));
      await userEvent.keyboard('{Home>}');
      // Not by its `scrollend`, which Chromium holds back until the key is let go.
      await expect.poll(() => content.scrollTop).toBe(0);
      // As when the window loses focus, after which the page never hears the key let go.
      content.blur();
      await drag(sheet.getByText('Row 5', { exact: true }), 400);
      await expect.element(sheet).not.toBeInTheDocument();
      expect(onClose).toHaveBeenCalledOnce();
    },
  );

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
      const slid = followSlide(heading, openTop);
      await drag(heading, Math.round(height / 3), 600);
      await expectStillOpen(heading, openTop);
      expect(slid(), 'The drag never moved the sheet, so it had nothing to settle from.').toBe(
        true,
      );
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

  it('lets the page behind take a tap while it slides away', async () => {
    const { screen, sheet, onClose, onTapBehind } = await openSheet();
    const slide = holdSheetMidSlide();
    await userEvent.click(sheet.getByRole('button', { name: 'Close' }));
    // Handed back as it started to leave. The tap alone would wait out a late one.
    expect(await slide.held()).toMatchObject({ inert: true, modal: false });
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    // The tap landed while the sheet was still on its way out, not after it had gone.
    expect(onTapBehind).toHaveBeenCalledExactlyOnceWith(true);
    slide.letGo();
    await expect.element(sheet).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('hands the page back as soon as it starts to slide away', async () => {
    const { screen, sheet, heading, opener, onGone } = await openSheet({ content: rows });
    const headingElement = heading.element();
    const slide = holdSheetMidSlide();
    await userEvent.click(sheet.getByRole('button', { name: 'Close' }));
    // Handed back as it started to leave, before it had moved.
    const { inert, modal, focused } = await slide.held();
    expect({ inert, modal }).toStrictEqual({ inert: true, modal: false });
    expect(focused).toBe(opener.element());
    await userEvent.tab();
    // Each read at once, with no retry, while the sheet is still on screen.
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
        .poll(() => headingElement.getBoundingClientRect().top, {
          message:
            'The sheet was never seen more than 20 px down its slide: it never started to leave, or had gone before the first look, as the machine was too slow.',
        })
        .toBeGreaterThan(openTop + 20);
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
      {
        waitingFor: 'a scroll past 20 px down, with focus on the field',
        scheduler: createScheduler(window),
      },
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
    expect(cameBack.heading).toBeGreaterThan(openTop + 5);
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
    await expect
      .poll(() => dialog.scrollTop, { message: 'The sheet never started to rise.' })
      .toBeGreaterThan(0);
    dialog.scrollTo({ top: 0, behavior: 'instant' });
    await expect.element(sheet.getByRole('button', { name: 'Close' })).toBeInViewport({ ratio: 1 });
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('Sheet holding something the person would lose, as it moves', () => {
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
      const slid = followSlide(heading, openTop);
      await drag(heading, Math.round((window.innerHeight - close.top) / 3), 600);
      await expectStillOpen(heading, openTop);
      expect(slid(), 'The drag never moved the sheet, so it had nothing to settle from.').toBe(
        true,
      );
      expect(warning.confirm).not.toHaveBeenCalled();
    },
  );
});
