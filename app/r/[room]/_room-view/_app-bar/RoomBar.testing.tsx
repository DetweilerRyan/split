// What RoomBar's tests share: you, the table, and the bar rendered with fakes a test can read back.
// Its motion tests are in RoomBar.motion.browser.test.tsx, and the rest in RoomBar.browser.test.tsx.

import { vi } from 'vitest';
import { render } from 'vitest-browser-react';

import { personIdFor } from '@/domain/receipt/roomSnapshot.testing';
import { fakeScheduler } from '@/utils/scheduler.testing';

import { RoomBar } from './RoomBar';

/** How long the room's status must stay the same before it's announced, as a test sets it. */
export const STATUS_SETTLES_MS = 2000;

/** You, in the bar. */
export const alexandria = {
  id: personIdFor('alexandria'),
  name: 'Alexandria',
  number: null,
  colorIdx: 0,
} as const;

/** Who may be at the table besides you, in the order they arrived. */
export const table = ['Bea', 'Carlo', 'Dana', 'Eli', 'Fran', 'Gio', 'Hana', 'Ivo', 'Jun'].map(
  (name, index) => ({ id: String(index + 1), name }),
);

/** Online, with the first `count` of the table here. */
export function online(count: number) {
  return { status: 'online', here: table.slice(0, count) } as const;
}

/** The bar's props. */
export type Props = Parameters<typeof RoomBar>[0];

/** A fake for each of the bar's callbacks. */
export function handlers() {
  return { onIdentity: vi.fn(), onEdit: vi.fn(), onShare: vi.fn(), onDetails: vi.fn() };
}

/**
 * The bar, given `props` over ones a test can read back: you as Alexandria, two of the table here,
 * and a scheduler that stands still.
 */
export async function renderBar(props: Partial<Props> = {}) {
  const actions = handlers();
  // It stands still until a test advances it, so a status is announced only when a test says.
  const scheduler = fakeScheduler();
  const all: Props = {
    you: alexandria,
    whoIsHere: online(2),
    editing: false,
    ...actions,
    scheduler,
    statusSettlesMs: STATUS_SETTLES_MS,
    ...props,
  };
  const screen = await render(<RoomBar {...all} />);
  return {
    screen,
    /** What the stack of faces in Share draws, left to right: each initial, then any +N. */
    circles: () =>
      screen
        .getByTestId('share-circle')
        .elements()
        .map((circle) => circle.getAttribute('data-label')),
    ...actions,
    bar: screen.getByRole('banner'),
    /** The status a screen reader hears. */
    status: screen.getByRole('banner').getByRole('status'),
    rerender: (next: Partial<Props>) => screen.rerender(<RoomBar {...all} {...next} />),
    /** Lets `ms` pass on the scheduler that times the status. */
    wait: (ms: number) => {
      scheduler.advance(ms);
    },
  };
}
