import { StrictMode, useRef, useState, type ReactNode } from 'react';
import { assert, describe, expect, it, onTestFinished, vi } from 'vitest';
import { cdp, page, userEvent, type Locator } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { type DiscardWarning, Sheet } from './Sheet';

const title = 'There’s already a Bob on this receipt. Is that you?';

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

/** Taps the middle of `target` with a finger, where it is now, without waiting for it to settle. */
async function tap(target: Locator) {
  const point = middle(target);
  const start = now();
  await touch('touchStart', point, start);
  await touch('touchEnd', undefined, start + 0.05);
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

type PageProps = {
  readonly onClose: () => void;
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
 * closes itself from one of its answers, and the page closes it from the other.
 */
function Page({ onClose, onTapBehind, focus, applies, discardWarning, content }: PageProps) {
  const [open, setOpen] = useState(false);
  const name = useRef<HTMLInputElement>(null);
  return (
    <>
      <button onClick={() => setOpen(true)}>Join</button>
      <input ref={name} aria-label="Your name" />
      <button onClick={() => onTapBehind(open)}>Claim the fries</button>
      {open && (
        <Sheet
          title={title}
          applies={applies}
          focusOnClose={focus === 'name' ? name : undefined}
          discardWarning={discardWarning}
          onClose={() => {
            onClose();
            setOpen(false);
          }}
        >
          {({ close }) => (
            <>
              {content}
              <button onClick={close}>Yes, I’m Bob</button>
              <button onClick={() => setOpen(false)}>No, I’m a different Bob</button>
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
}: Partial<Omit<PageProps, 'onClose' | 'onTapBehind'>> & {
  readonly mode?: 'plain' | 'strict';
} = {}) {
  const onClose = vi.fn();
  const onTapBehind = vi.fn<(sheetShown: boolean) => void>();
  const pageElement = (
    <Page
      onClose={onClose}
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
  return { screen, opener, onClose, onTapBehind, sheet, heading, openTop };
}

/** Expects the sheet still open, its heading still where it was when it opened. */
async function expectStillOpen(heading: Locator, openTop: number | undefined) {
  expect(await untilStill(heading)).toBe(openTop);
}

/** Forty dishes, taller than the screen. */
const dishes = (
  <ul>
    {Array.from({ length: 40 }, (_, index) => (
      <li key={index} className="py-2">
        Dish {index + 1}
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

  it('keeps the page behind it from being reached, by tap or by Tab', async () => {
    const onClick = vi.fn();
    const screen = await render(
      <>
        <button onClick={onClick}>Behind the sheet</button>
        <Sheet title={title} applies="nothing" onClose={vi.fn()}>
          <button>Yes, I’m Bob</button>
        </Sheet>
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
      <Sheet
        title={title}
        applies="nothing"
        onClose={vi.fn()}
        inFront={<output className="fixed right-4 bottom-4">Room link copied.</output>}
      >
        <p>Bob joined 5 minutes ago.</p>
      </Sheet>,
    );
    const status = screen.getByRole('dialog', { name: title }).getByRole('status');
    await expect.element(status).toHaveTextContent('Room link copied.');
    await expect.element(status).toBeVisible();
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
    const { sheet, heading, openTop, onClose } = await openSheet({ content: dishes });
    const first = sheet.getByText('Dish 1', { exact: true });
    await drag(sheet.getByText('Dish 5', { exact: true }), -300);
    await expect.element(first).not.toBeInViewport();
    await userEvent.click(sheet.getByText('Dish 12', { exact: true }));
    await userEvent.keyboard('{Home}');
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

  it('closes on a swipe down, and returns focus to what opened it', async () => {
    const { sheet, heading, opener, onClose } = await openSheet();
    await drag(heading, 300);
    await expect.element(sheet).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalledOnce();
    await expect.element(opener).toHaveFocus();
  });

  it('settles back open after a slow drag down a third of its height', async () => {
    const { sheet, heading, openTop, onClose } = await openSheet();
    const close = sheet.getByRole('button', { name: 'Close' }).element().getBoundingClientRect();
    const height = window.innerHeight - close.top;
    await drag(heading, Math.round(height / 3), 600);
    await expectStillOpen(heading, openTop);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('scrolls content taller than the screen inside itself, keeping its heading in view', async () => {
    const { sheet, heading, openTop } = await openSheet({ content: dishes });
    await expect.element(sheet.getByText('Dish 40')).not.toBeInViewport();
    await drag(sheet.getByText('Dish 5', { exact: true }), -300);
    await expect.element(sheet.getByText('Dish 1', { exact: true })).not.toBeInViewport();
    await expectStillOpen(heading, openTop);
  });

  it('scrolls its content back, rather than closing, when a swipe down starts by scrolling it', async () => {
    const { sheet, heading, openTop, onClose } = await openSheet({ content: dishes });
    const first = sheet.getByText('Dish 1', { exact: true });
    await drag(sheet.getByText('Dish 5', { exact: true }), -150);
    await expect.element(first).not.toBeInViewport({ ratio: 1 });
    // The swipe is far longer than the content has to scroll back. If the rest of it carried on to
    // the sheet, it would close it.
    await drag(sheet.getByText('Dish 8', { exact: true }), 400);
    await expect.element(first).toBeInViewport({ ratio: 1 });
    await expectStillOpen(heading, openTop);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('sends focus where the caller asks when it closes', async () => {
    const { screen, sheet } = await openSheet({ focus: 'name' });
    await userEvent.click(sheet.getByRole('button', { name: 'Close' }));
    await expect.element(sheet).not.toBeInTheDocument();
    await expect.element(screen.getByRole('textbox', { name: 'Your name' })).toHaveFocus();
  });

  it('sends focus where the caller asks when the caller closes it', async () => {
    const { screen, sheet, onClose } = await openSheet({ focus: 'name' });
    await userEvent.click(sheet.getByRole('button', { name: 'No, I’m a different Bob' }));
    await expect.element(sheet).not.toBeInTheDocument();
    await expect.element(screen.getByRole('textbox', { name: 'Your name' })).toHaveFocus();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('returns focus to what opened it when the caller closes it', async () => {
    const { sheet, opener } = await openSheet();
    await userEvent.click(sheet.getByRole('button', { name: 'No, I’m a different Bob' }));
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
        {dishes}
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
    await userEvent.click(screen.getByRole('button', { name: 'Claim the fries' }));
    // The tap landed while the sheet was still on its way out, not after it had gone.
    expect(onTapBehind).toHaveBeenCalledExactlyOnceWith(true);
    await expect.element(sheet).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalledOnce();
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
      <Sheet title={title} applies="nothing" onClose={onClose}>
        <p>Bob joined 5 minutes ago.</p>
      </Sheet>,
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

  it('takes a tap on a control inside it while it’s still rising', async () => {
    const onTap = vi.fn();
    const screen = await render(
      <Sheet title={title} applies="nothing" onClose={vi.fn()}>
        <button onClick={onTap}>Yes, I’m Bob</button>
      </Sheet>,
    );
    const heading = screen.getByRole('heading', { name: title });
    const button = screen.getByRole('button', { name: 'Yes, I’m Bob' });
    // The sheet starts rising from below the screen, so wait until the button is in view, then tap
    // it at once, where it is.
    await expect.element(button).toBeInViewport();
    const tappedAt = heading.element().getBoundingClientRect().top;
    await tap(button);
    const restedAt = await untilStill(heading);
    // The sheet was still moving when the button was tapped.
    expect(tappedAt).not.toBe(restedAt);
    expect(onTap).toHaveBeenCalledOnce();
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

  it('asks once a swipe down takes it out of sight, and rises back open when the person says no', async () => {
    const warning = discardWarning(false);
    const { heading, openTop, onClose } = await openSheet({ discardWarning: warning });
    await drag(heading, 300);
    await expect.poll(() => warning.confirm.mock.calls.length).toBe(1);
    await expectStillOpen(heading, openTop);
    expect(warning.confirm).toHaveBeenCalledExactlyOnceWith('Discard the name you typed?');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes on a swipe down once the person agrees', async () => {
    const warning = discardWarning(true);
    const { sheet, heading, onClose } = await openSheet({ discardWarning: warning });
    await drag(heading, 300);
    await expect.element(sheet).not.toBeInTheDocument();
    expect(warning.confirm).toHaveBeenCalledExactlyOnceWith('Discard the name you typed?');
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('asks nothing when a slow drag lets it settle back open', async () => {
    const warning = discardWarning(false);
    const { sheet, heading, openTop } = await openSheet({ discardWarning: warning });
    const close = sheet.getByRole('button', { name: 'Close' }).element().getBoundingClientRect();
    await drag(heading, Math.round((window.innerHeight - close.top) / 3), 600);
    await expectStillOpen(heading, openTop);
    expect(warning.confirm).not.toHaveBeenCalled();
  });
});
