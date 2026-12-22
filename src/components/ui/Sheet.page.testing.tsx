// A page holding a sheet, for the sheet's browser and motion tests. It's apart from
// Sheet.testing.tsx, which stories import too, since it renders through Vitest.

import { StrictMode, useRef, useState, type ReactNode } from 'react';
import { vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';

import { type DiscardWarning, Sheet } from './Sheet';

/** The title of the sheet `openSheetPage` opens. */
export const sheetTitle = 'There’s already an account named Bob. Is that you?';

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
          title={sheetTitle}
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

/**
 * Renders a page holding the sheet, and opens it from its button, with no wait for it to rise: the
 * test waits as its project allows. Gives the page, the sheet's parts and the spies on its caller.
 */
export async function openSheetPage({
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
  const sheet = screen.getByRole('dialog', { name: sheetTitle });
  const heading = sheet.getByRole('heading', { name: sheetTitle });
  const close = sheet.getByRole('button', { name: applies === 'atOnce' ? 'Done' : 'Close' });
  return { screen, opener, onClose, onGone, onTapBehind, sheet, heading, close };
}

/** Rows `from` to `to`, each about 40 px tall. */
function rowsFrom(from: number, to: number) {
  return (
    <ul>
      {Array.from({ length: to - from + 1 }, (_, index) => (
        <li key={index} className="py-2">
          Row {from + index}
        </li>
      ))}
    </ul>
  );
}

/** Forty rows, taller than the screen. */
export const rows = rowsFrom(1, 40);

/**
 * Forty rows with `field` between the tenth and the next, so it shows both with the content at its
 * top and scrolled 300 px down.
 */
export function rowsAround(field: ReactNode) {
  return (
    <>
      {rowsFrom(1, 10)}
      {field}
      {rowsFrom(11, 40)}
    </>
  );
}

/** A discard warning whose question the person answers with `answer`, every time. */
export function discardWarning(answer: boolean) {
  return {
    question: 'Discard the name you typed?',
    confirm: vi.fn<(question: string) => boolean>(() => answer),
  };
}
