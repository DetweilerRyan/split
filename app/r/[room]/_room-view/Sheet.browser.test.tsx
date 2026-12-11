import { useRef, useState, type ReactNode } from 'react';
import { assert, describe, expect, it, vi } from 'vitest';
import { cdp, userEvent, type Locator } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { Sheet } from './Sheet';

const title = 'There’s already a Bob on this receipt. Is that you?';

/**
 * Touches the middle of `from`, drags the finger down the screen by `distance` pixels, or up it
 * for a negative one, over `milliseconds`, and lifts it. The browser's own scrolling handles the
 * touches, as it would a person's. Each touch carries its time, so the browser reads the drag's
 * speed from them, not from when the busy test machine gets round to sending them.
 */
async function drag(from: Locator, distance: number, milliseconds = 100) {
  const box = from.element().getBoundingClientRect();
  const x = Math.round(box.left + box.width / 2);
  const y = Math.round(box.top + box.height / 2);
  const steps = 10;
  // CDP takes a touch's time in seconds since the epoch.
  const start = (performance.timeOrigin + performance.now()) / 1000;
  function at(step: number) {
    return start + (milliseconds * step) / steps / 1000;
  }
  await cdp().send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x, y }],
    timestamp: at(0),
  });
  for (let step = 1; step <= steps; step += 1) {
    await cdp().send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x, y: y + Math.round((distance * step) / steps) }],
      timestamp: at(step),
    });
  }
  // Lifted where it stopped, a moment later, so the drag ends at rest rather than mid-flick.
  await cdp().send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
    timestamp: at(steps + 1),
  });
}

/**
 * Waits until `locator` has stopped moving: in the same place at two reads 200 ms apart. Unlike
 * Playwright's own wait, it doesn't scroll the element into view, which would stop the sheet
 * mid-rise.
 */
async function untilStill(locator: Locator) {
  let last = Number.NaN;
  await expect
    .poll(
      () => {
        const { top } = locator.element().getBoundingClientRect();
        const still = top === last;
        last = top;
        return still;
      },
      { interval: 200 },
    )
    .toBe(true);
}

type PageProps = {
  readonly onClose: () => void;
  /** Where focus goes when the sheet closes: the name field, or by default what opened it. */
  readonly focus: 'name' | 'opener';
  readonly content: ReactNode;
};

/** A page that opens the sheet from a button, beside a field the sheet may send focus to. */
function Page({ onClose, focus, content }: PageProps) {
  const [open, setOpen] = useState(false);
  const name = useRef<HTMLInputElement>(null);
  return (
    <>
      <button onClick={() => setOpen(true)}>Join</button>
      <input ref={name} aria-label="Your name" />
      {open && (
        <Sheet
          title={title}
          focusOnClose={focus === 'name' ? name : undefined}
          onClose={() => {
            onClose();
            setOpen(false);
          }}
        >
          {content}
          <button onClick={() => setOpen(false)}>No, I’m a different Bob</button>
        </Sheet>
      )}
    </>
  );
}

/** Opens the sheet from its button, and waits until it has risen fully into view. */
async function openSheet({
  focus = 'opener',
  content = <p>Bob joined 5 minutes ago.</p>,
}: Partial<Omit<PageProps, 'onClose'>> = {}) {
  const onClose = vi.fn();
  const screen = await render(<Page onClose={onClose} focus={focus} content={content} />);
  const opener = screen.getByRole('button', { name: 'Join' });
  await userEvent.click(opener);
  const sheet = screen.getByRole('dialog', { name: title });
  const heading = sheet.getByRole('heading', { name: title });
  await untilStill(heading);
  await expect.element(sheet.getByRole('button', { name: 'Close' })).toBeInViewport({ ratio: 1 });
  return { screen, opener, onClose, sheet, heading };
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

  it('keeps the page behind it from being clicked', async () => {
    const onClick = vi.fn();
    const screen = await render(
      <>
        <button onClick={onClick}>Behind the sheet</button>
        <Sheet title={title} onClose={vi.fn()}>
          <p>Bob joined 5 minutes ago.</p>
        </Sheet>
      </>,
    );
    await expect.element(screen.getByRole('dialog', { name: title })).toBeVisible();
    // `force` clicks where the button is without waiting for it to be clickable, so the sheet's
    // scrim takes the click instead.
    await userEvent.click(screen.getByRole('button', { name: 'Behind the sheet' }), {
      force: true,
    });
    expect(onClick).not.toHaveBeenCalled();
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
    dialog.requestClose();
    // Read at once, with no retry: a sheet the browser closed itself would already be shut.
    expect(dialog.open).toBe(true);
    await expect.element(sheet).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalledOnce();
    await expect.element(opener).toHaveFocus();
  });

  it('closes on a tap on the scrim above it, not on a tap inside it', async () => {
    const { sheet, heading, onClose } = await openSheet();
    await userEvent.click(heading);
    await expect.element(heading).toBeInViewport({ ratio: 1 });
    expect(onClose).not.toHaveBeenCalled();
    // The scrim is the dialog's own top; `force` taps it without waiting for it to be clickable.
    await userEvent.click(sheet, { position: { x: 8, y: 8 }, force: true });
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

  it('settles back open after a short drag down', async () => {
    const { sheet, heading, onClose } = await openSheet();
    await drag(heading, 20, 500);
    await expect.element(sheet.getByRole('button', { name: 'Close' })).toBeInViewport({
      ratio: 1,
    });
    await expect
      .element(sheet.getByRole('button', { name: 'No, I’m a different Bob' }))
      .toBeInViewport({ ratio: 1 });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('scrolls content taller than the screen inside itself, keeping its heading in view', async () => {
    const { sheet, heading } = await openSheet({ content: dishes });
    await expect.element(sheet.getByText('Dish 40')).not.toBeInViewport();
    await drag(sheet.getByText('Dish 5', { exact: true }), -300);
    await expect.element(sheet.getByText('Dish 1', { exact: true })).not.toBeInViewport();
    await expect.element(heading).toBeInViewport({ ratio: 1 });
  });

  it('scrolls its content back, rather than closing, when a swipe down starts by scrolling it', async () => {
    const { sheet, heading, onClose } = await openSheet({ content: dishes });
    const first = sheet.getByText('Dish 1', { exact: true });
    await drag(sheet.getByText('Dish 5', { exact: true }), -150);
    await expect.element(first).not.toBeInViewport({ ratio: 1 });
    // The swipe is far longer than the content has to scroll back. If the rest of it carried on to
    // the sheet, it would close it.
    const openTop = heading.element().getBoundingClientRect().top;
    await drag(sheet.getByText('Dish 8', { exact: true }), 400);
    await expect.element(first).toBeInViewport({ ratio: 1 });
    await untilStill(heading);
    expect(heading.element().getBoundingClientRect().top).toBe(openTop);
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

  it('takes a tap on a control inside it while it’s still rising', async () => {
    const onTap = vi.fn();
    const screen = await render(
      <Sheet title={title} onClose={vi.fn()}>
        <button onClick={onTap}>Yes, I’m Bob</button>
      </Sheet>,
    );
    // `force` taps at once, without waiting for the sheet to stop moving.
    await userEvent.click(screen.getByRole('button', { name: 'Yes, I’m Bob' }), { force: true });
    expect(onTap).toHaveBeenCalledOnce();
  });
});
