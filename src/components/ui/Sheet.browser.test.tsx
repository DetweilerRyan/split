import { assert, describe, expect, it, onTestFinished, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { cdp, page, server, userEvent, type Locator } from 'vitest/browser';

import { fakeScheduler } from '@/utils/scheduler.testing';

import { discardWarning, openSheetPage, rows, sheetTitle as title } from './Sheet.page.testing';
import { CallerOfSheet } from './Sheet.testing';
import { guardTaps } from './tapGuard.testing';

// Under reduced motion, as the browser project runs, the sheet rises, slides away and snaps at
// once, so where it is after a step is where it rests. What only shows while it moves, and what
// the browser's own scrolling animates, a key's, the wheel's or a finger's, is in
// Sheet.motion.browser.test.tsx.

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

/** Moves focus from the sheet's close button to the first control in its content. */
async function tabToContent() {
  // The first Tab reaches the content itself.
  await userEvent.tab();
  await userEvent.tab();
}

/** Where `locator` is now, read at once, with no retry. */
function topOf(locator: Locator) {
  return locator.element().getBoundingClientRect().top;
}

/** Opens the sheet from its button, and waits until it shows fully, risen at once. */
async function openSheet(options: Parameters<typeof openSheetPage>[0] = {}) {
  const opened = await openSheetPage(options);
  await expect.element(opened.close).toBeInViewport({ ratio: 1 });
  return { ...opened, openTop: topOf(opened.heading) };
}

/**
 * Expects the sheet still open, its heading still where it was when it opened. Read at once: under
 * reduced motion, a sheet that moved on its own would already be somewhere else.
 */
function expectStillOpen(heading: Locator, openTop: number) {
  expect(topOf(heading)).toBe(openTop);
}

/** A select with its second option chosen. */
const drinks = (
  <select aria-label="Field" defaultValue="Coffee">
    <option>Tea</option>
    <option>Coffee</option>
  </select>
);

/** A range at the middle of its 0 to 100. */
const percentage = <input type="range" aria-label="Field" defaultValue={50} />;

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
    // The first effect's cleanup closes the dialog, and the browser sends its `close` event a task
    // later, once the second effect has opened it again. Wait for that stale event to land.
    const staleClose = new Promise((resolve) => {
      document.addEventListener('close', resolve, { capture: true, once: true });
    });
    const { heading, openTop, onClose } = await openSheet({ mode: 'strict' });
    await staleClose;
    expectStillOpen(heading, openTop);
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

  it('closes on a tap on the scrim above it, not on a tap inside it', async () => {
    const { sheet, heading, openTop, onClose } = await openSheet();
    await userEvent.click(heading);
    expectStillOpen(heading, openTop);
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

  // What a field does with the keys that would scroll the sheet up is still its own: a case for each
  // that `usersOf` lists, with the content at its top. A letter typed after a key shows where the
  // key left the caret.
  it.each([
    [
      'Arrow Up in a number',
      <input key="field" type="number" aria-label="Field" />,
      '1',
      '{ArrowUp}',
      2,
    ],
    ['Home in a text input', <input key="field" aria-label="Field" />, 'na', '{Home}A', 'Ana'],
    [
      'Page Up in a text area',
      <textarea key="field" aria-label="Field" />,
      'na\nBob',
      '{PageUp}A',
      'Ana\nBob',
    ],
    [
      'Shift+Space in a text area',
      <textarea key="field" aria-label="Field" />,
      'Bob',
      '{Shift>}[Space]{/Shift}',
      'Bob ',
    ],
  ])('leaves %s to the field', async (_, field, typed, presses, value) => {
    const { sheet, onClose } = await openSheet({ content: field });
    const input = sheet.getByLabelText('Field');
    await userEvent.fill(input, typed);
    await userEvent.keyboard(presses);
    await expect.element(input).toHaveValue(value);
    expect(onClose).not.toHaveBeenCalled();
  });

  it.each([
    ['Arrow Up in a select', drinks, '{ArrowUp}', 'Tea'],
    ['Page Up in a select', drinks, '{PageUp}', 'Tea'],
    ['Home in a select', drinks, '{Home}', 'Tea'],
    ['Arrow Up in a range', percentage, '{ArrowUp}', '51'],
    ['Page Up in a range', percentage, '{PageUp}', '60'],
    ['Home in a range', percentage, '{Home}', '0'],
  ])('leaves %s to the field', async (_, field, presses, value) => {
    const { sheet, onClose } = await openSheet({ content: field });
    const input = sheet.getByLabelText('Field');
    await tabToContent();
    await expect.element(input).toHaveFocus();
    await userEvent.keyboard(presses);
    await expect.element(input).toHaveValue(value);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('leaves Page Up in editable content to the field', async () => {
    const { sheet, onClose } = await openSheet({
      content: <div contentEditable suppressContentEditableWarning aria-label="Field" />,
    });
    const note = sheet.getByLabelText('Field');
    await userEvent.fill(note, 'na');
    await userEvent.keyboard('{PageUp}A');
    await expect.element(note).toHaveTextContent('Ana');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('leaves Shift+Space on a checkbox to the field', async () => {
    const { sheet, onClose } = await openSheet({
      content: <input type="checkbox" aria-label="Field" />,
    });
    const checkbox = sheet.getByRole('checkbox', { name: 'Field' });
    await tabToContent();
    await expect.element(checkbox).toHaveFocus();
    await userEvent.keyboard('{Shift>}[Space]{/Shift}');
    await expect.element(checkbox).toBeChecked();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('leaves Shift+Space on a summary to it', async () => {
    const { sheet, onClose } = await openSheet({
      content: (
        <details>
          <summary>How it’s split</summary>
          <p>Evenly</p>
        </details>
      ),
    });
    await tabToContent();
    await userEvent.keyboard('{Shift>}[Space]{/Shift}');
    await expect.element(sheet.getByText('Evenly')).toBeVisible();
    expect(onClose).not.toHaveBeenCalled();
  });

  // Not in WebKit: Playwright's never says a select's list is open.
  it.skipIf(server.browser === 'webkit')('leaves Shift+Space on a select to it', async () => {
    const { sheet, onClose } = await openSheet({ content: drinks });
    const select = sheet.getByLabelText('Field');
    await tabToContent();
    await expect.element(select).toHaveFocus();
    await userEvent.keyboard('{Shift>}[Space]{/Shift}');
    await expect.poll(() => select.element().matches(':open')).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('leaves Arrow Up in a group of radios to the group', async () => {
    const { sheet, onClose } = await openSheet({
      content: (
        <>
          <input type="radio" name="drink" aria-label="Tea" />
          <input type="radio" name="drink" aria-label="Coffee" defaultChecked />
        </>
      ),
    });
    await tabToContent();
    await expect.element(sheet.getByRole('radio', { name: 'Coffee' })).toHaveFocus();
    await userEvent.keyboard('{ArrowUp}');
    await expect.element(sheet.getByRole('radio', { name: 'Tea' })).toBeChecked();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes on Shift+Space on its close button, as a press of the button', async () => {
    const { sheet, close, onClose } = await openSheet();
    await expect.element(close).toHaveFocus();
    await userEvent.keyboard('{Shift>}[Space]{/Shift}');
    await expect.element(sheet).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalledOnce();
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
    // Under reduced motion it snaps there at once, so a retry sees where it rests.
    await page.viewport(414, 360);
    await expect.element(heading).toBeInViewport({ ratio: 1 });
    const contentRegion = sheet.getByRole('region', { name: title });
    await expect
      .poll(() => contentRegion.element().getBoundingClientRect().bottom)
      .toBeLessThanOrEqual(360);
    await expect.element(nickname).toHaveFocus();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('ignores a tap on a control inside it until it has stayed still for 500 ms after rising', async () => {
    const onTap = vi.fn();
    const clock = fakeScheduler();
    const { settled } = guardTaps(clock);
    const screen = await render(
      <CallerOfSheet title={title} applies="nothing" onClose={vi.fn()} onGone={vi.fn()}>
        <button onClick={onTap}>Yes, I’m Bob</button>
      </CallerOfSheet>,
    );
    const yes = screen.getByRole('button', { name: 'Yes, I’m Bob' });
    // A real tap, which waits for the button to stop moving, then lands while the clock, standing
    // still since the sheet rose, says it's too soon.
    await settled();
    await userEvent.click(yes);
    clock.advance(499);
    await userEvent.click(yes);
    expect(onTap).not.toHaveBeenCalled();
    clock.advance(1);
    await userEvent.click(yes);
    expect(onTap).toHaveBeenCalledOnce();
  });
});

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
      expectStillOpen(heading, openTop);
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
});
