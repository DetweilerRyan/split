import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { type Locator, commands, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { participantIdSchema } from '@/domain/receipt/roomSnapshot';
import { fakeScheduler } from '@/utils/scheduler.testing';
import { RoomBar } from './RoomBar';

/** How long the room's status must stay the same before it's announced, as a test sets it. */
const STATUS_SETTLES_MS = 2000;

const alexandria = {
  id: participantIdSchema.parse('p-alexandria'),
  name: 'Alexandria',
  colorIdx: 0,
} as const;

const table = ['Bea', 'Carlo', 'Dana', 'Eli', 'Fran', 'Gio', 'Hana', 'Ivo', 'Jun'].map(
  (name, index) => ({ id: String(index + 1), name }),
);

/** `count` people besides you, the first of them the table's. */
function crowd(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    id: String(index + 1),
    name: table[index]?.name ?? `Guest ${index + 1}`,
  }));
}

/** Online, with the first `count` of the table here. */
function online(count: number) {
  return { status: 'online', here: table.slice(0, count) } as const;
}

type Props = Parameters<typeof RoomBar>[0];

function handlers() {
  return { onIdentity: vi.fn(), onEdit: vi.fn(), onShare: vi.fn(), onDetails: vi.fn() };
}

async function renderBar(props: Partial<Props> = {}) {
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

/** How wide the word "Share" is drawn in Share: 1px or less when it's only there to be read. */
function wordWidth(bar: Locator) {
  return bar.getByText('Share', { exact: true }).element().getBoundingClientRect().width;
}

/** Turns reduced motion on for this test, and off again after it. */
async function reduceMotion() {
  await commands.emulateReducedMotion(true);
  onTestFinished(() => commands.emulateReducedMotion(false));
}

describe('RoomBar', () => {
  it('shows your name, which opens who you are, or asks before you choose', async () => {
    const { bar, onIdentity } = await renderBar();
    await userEvent.click(bar.getByRole('button', { name: 'Alexandria', exact: true }));
    expect(onIdentity).toHaveBeenCalledOnce();
    const before = await renderBar({ you: null });
    await expect.element(before.bar.getByRole('button', { name: 'Who are you?' })).toBeVisible();
  });

  describe('Share', () => {
    it.each([0, 2, 9])('with %i others here, is named just Share', async (count) => {
      const { bar, onShare } = await renderBar({ whoIsHere: online(count) });
      await userEvent.click(bar.getByRole('button', { name: 'Share', exact: true }));
      expect(onShare).toHaveBeenCalledOnce();
    });

    it.each([
      ['opening', { status: 'opening' }],
      ['reconnecting', { status: 'reconnecting', here: table.slice(0, 2) }],
      ['offline', { status: 'offline', wereHere: table.slice(0, 2) }],
    ] as const)('is named just Share while the room is %s', async (_, whoIsHere) => {
      const { bar } = await renderBar({ whoIsHere });
      await expect
        .element(bar.getByRole('button', { name: /share/i }))
        .toHaveAccessibleName('Share');
    });

    it('shows the word Share, and no faces, while you are alone', async () => {
      const { bar, circles } = await renderBar({ whoIsHere: online(0) });
      expect(wordWidth(bar)).toBeGreaterThan(20);
      expect(circles()).toStrictEqual([]);
    });

    it('shows neither faces nor the word Share while the room opens', async () => {
      const { bar, circles } = await renderBar({ whoIsHere: { status: 'opening' } });
      await expect.element(bar.getByRole('button', { name: 'Share', exact: true })).toBeVisible();
      expect(wordWidth(bar)).toBeLessThanOrEqual(1);
      expect(circles()).toStrictEqual([]);
    });

    it.each([
      ['offline', { status: 'offline', wereHere: table.slice(0, 4) }, 'offline-badge'],
      ['reconnecting', { status: 'reconnecting', here: table.slice(0, 4) }, 'reconnecting-badge'],
    ] as const)(
      'shows, %s, the faces of who were here, dimmed, with its own badge',
      async (_, whoIsHere, badge) => {
        const { bar, circles } = await renderBar({ whoIsHere });
        expect(circles()).toStrictEqual(['B', 'C', 'D', '+1']);
        // The stack of faces is Share's first child, hidden from screen readers.
        const faces = bar
          .getByRole('button', { name: 'Share', exact: true })
          .element().firstElementChild;
        if (faces === null) throw new Error('Share drew no faces.');
        // Dimmed only so far that the letters keep 4.5:1 against their faces.
        await vi.waitFor(() => expect(getComputedStyle(faces).opacity).toBe('0.8'));
        await vi.waitFor(() =>
          expect(getComputedStyle(bar.getByTestId(badge).element()).opacity).toBe('1'),
        );
      },
    );

    it.each([
      ['offline', { status: 'reconnecting', here: table.slice(0, 2) }, 'offline-badge'],
      ['reconnecting', { status: 'offline', wereHere: table.slice(0, 2) }, 'reconnecting-badge'],
      ['offline', { status: 'online', here: table.slice(0, 2) }, 'offline-badge'],
      ['reconnecting', { status: 'online', here: table.slice(0, 2) }, 'reconnecting-badge'],
    ] as const)('hides the %s badge while the room is %s', async (_, whoIsHere, badge) => {
      const { bar } = await renderBar({ whoIsHere });
      await vi.waitFor(() =>
        expect(getComputedStyle(bar.getByTestId(badge).element()).opacity).toBe('0'),
      );
    });

    it('shows up to three faces by their initials, in the order people arrived', async () => {
      const { circles } = await renderBar({ whoIsHere: online(3) });
      expect(circles()).toStrictEqual(['B', 'C', 'D']);
    });

    it('counts everyone past three faces in a +N bubble', async () => {
      const { circles } = await renderBar({ whoIsHere: online(9) });
      expect(circles()).toStrictEqual(['B', 'C', 'D', '+6']);
    });

    it('ends with the new face in its place once someone joins, and the bubble counting', async () => {
      const { circles, rerender } = await renderBar({ whoIsHere: online(3) });
      await rerender({ whoIsHere: online(5) });
      await vi.waitFor(() => expect(circles()).toStrictEqual(['B', 'C', 'D', '+2']));
    });

    it('takes a face away once its person has left, and the rest close the gap', async () => {
      const { circles, rerender } = await renderBar({ whoIsHere: online(3) });
      await rerender({ whoIsHere: { status: 'online', here: table.slice(1, 3) } });
      await vi.waitFor(() => expect(circles()).toStrictEqual(['C', 'D']));
    });

    it('with reduced motion, takes a face away at once and shows a new one without animating', async () => {
      await reduceMotion();
      const { screen, circles, rerender } = await renderBar({ whoIsHere: online(2) });
      await rerender({ whoIsHere: { status: 'online', here: table.slice(1, 3) } });
      await vi.waitFor(() => expect(circles()).toStrictEqual(['C', 'D']), {
        timeout: 100,
      });
      const joined = screen.getByTestId('share-circle').last().element();
      expect(getComputedStyle(joined).animationName).toBe('none');
      expect(getComputedStyle(joined.parentElement ?? joined).transitionProperty).toBe('none');
    });
  });

  it('puts a Done button in the bar while editing, which finishes', async () => {
    const { bar, onEdit } = await renderBar({ editing: true });
    await userEvent.click(bar.getByRole('button', { name: 'Done editing receipt' }));
    expect(onEdit).toHaveBeenCalledOnce();
  });

  describe("the room's status", () => {
    it.each([
      [0, 'Only you here'],
      [2, '3 people here'],
    ])(
      'with %i others here, holds %j from the start, which a screen reader does not read out',
      async (count, message) => {
        const { status } = await renderBar({ whoIsHere: online(count) });
        await expect.element(status).toHaveTextContent(message);
      },
    );

    it('says nothing while the room opens, then how many are here once that has settled', async () => {
      const { status, rerender, wait } = await renderBar({ whoIsHere: { status: 'opening' } });
      await expect.element(status).toBeEmptyDOMElement();
      await rerender({ whoIsHere: online(0) });
      wait(STATUS_SETTLES_MS - 1);
      await expect.element(status).toBeEmptyDOMElement();
      wait(1);
      await expect.element(status).toHaveTextContent('Only you here');
    });

    it('waits as long as it is told for the status to settle', async () => {
      const { status, rerender, wait } = await renderBar({
        whoIsHere: online(2),
        statusSettlesMs: 500,
      });
      await rerender({ whoIsHere: online(3) });
      wait(499);
      await expect.element(status).toHaveTextContent('3 people here');
      wait(1);
      await expect.element(status).toHaveTextContent('4 people here');
    });

    it('announces a new count once, after it has stayed the same for a while', async () => {
      const { status, rerender, wait } = await renderBar({ whoIsHere: online(2) });
      await rerender({ whoIsHere: online(3) });
      wait(STATUS_SETTLES_MS / 2);
      // Someone else arrives before the count settles: the wait starts again.
      await rerender({ whoIsHere: online(4) });
      wait(STATUS_SETTLES_MS / 2);
      await expect.element(status).toHaveTextContent('3 people here');
      wait(STATUS_SETTLES_MS / 2);
      await expect.element(status).toHaveTextContent('5 people here');
    });

    it('says nothing when a face leaves and comes back before the count settles', async () => {
      const { status, rerender, wait } = await renderBar({ whoIsHere: online(2) });
      await rerender({ whoIsHere: online(1) });
      wait(STATUS_SETTLES_MS / 2);
      await expect.element(status).toHaveTextContent('3 people here');
      await rerender({ whoIsHere: online(2) });
      wait(STATUS_SETTLES_MS * 2);
      await expect.element(status).toHaveTextContent('3 people here');
    });

    it('says nothing when the connection drops for a moment and comes back', async () => {
      const { status, rerender, wait } = await renderBar({ whoIsHere: online(2) });
      await rerender({ whoIsHere: { status: 'reconnecting', here: table.slice(0, 2) } });
      wait(STATUS_SETTLES_MS / 2);
      await expect.element(status).toHaveTextContent('3 people here');
      await rerender({ whoIsHere: online(2) });
      wait(STATUS_SETTLES_MS * 2);
      await expect.element(status).toHaveTextContent('3 people here');
    });

    it('announces reconnecting, going offline and coming back, in a region that stays', async () => {
      const { status, rerender, wait } = await renderBar({ whoIsHere: online(2) });
      const region = status.element();
      await rerender({ whoIsHere: { status: 'reconnecting', here: table.slice(0, 2) } });
      wait(STATUS_SETTLES_MS);
      await expect.element(status).toHaveTextContent('Reconnecting. 3 people were here.');
      await rerender({ whoIsHere: { status: 'offline', wereHere: table.slice(0, 2) } });
      wait(STATUS_SETTLES_MS);
      await expect
        .element(status)
        .toHaveTextContent(
          'Offline. 3 people were here. Your changes will sync when you reconnect.',
        );
      await rerender({ whoIsHere: online(1) });
      wait(STATUS_SETTLES_MS);
      await expect.element(status).toHaveTextContent('2 people here');
      expect(status.element()).toBe(region);
    });

    it('stays out of Share, and of every name in the bar', async () => {
      const { bar } = await renderBar({ whoIsHere: online(2) });
      await expect
        .element(bar.getByRole('button', { name: /people here/ }))
        .not.toBeInTheDocument();
    });
  });

  it('shows the offline message under the bar only while offline', async () => {
    const { bar, rerender } = await renderBar();
    const strip = bar.getByTestId('offline-strip');
    await expect.element(strip).not.toBeVisible();
    await rerender({ whoIsHere: { status: 'offline', wereHere: [] } });
    await expect.element(strip).toBeVisible();
    await expect
      .element(strip)
      .toHaveTextContent('Offline. Your changes will sync when you reconnect.');
  });

  it('shows the offline message at once with reduced motion', async () => {
    await reduceMotion();
    const { bar } = await renderBar({ whoIsHere: { status: 'offline', wereHere: [] } });
    expect(getComputedStyle(bar.getByTestId('offline-strip').element()).transitionProperty).toBe(
      'none',
    );
  });

  it.each([
    [320, 9, '+6'],
    [390, 9, '+6'],
    [320, 119, '+116'],
  ])(
    'fits on a %ipx screen with %i others, showing %s, with touch targets of 40px or more',
    async (width, others, more) => {
      const { innerWidth, innerHeight } = window;
      await page.viewport(width, 700);
      onTestFinished(() => page.viewport(innerWidth, innerHeight));
      const name = 'Maximiliana Konstantinopoulou';
      const { screen, bar } = await renderBar({
        you: { ...alexandria, name },
        editing: true,
        whoIsHere: { status: 'online', here: crowd(others) },
      });
      await vi.waitFor(() =>
        expect(screen.getByTestId('share-circle').elements().at(-1)?.dataset.label).toBe(more),
      );
      const targets = [
        bar.getByRole('button', { name, exact: true }),
        bar.getByRole('button', { name: 'Done editing receipt' }),
        bar.getByRole('button', { name: 'Share', exact: true }),
        bar.getByRole('button', { name: 'More actions' }),
      ];
      for (const target of targets) {
        await expect.element(target).toBeVisible();
        const box = target.element().getBoundingClientRect();
        expect(box.height).toBeGreaterThanOrEqual(40);
        expect(box.left).toBeGreaterThanOrEqual(0);
        expect(box.right).toBeLessThanOrEqual(width);
      }
      const root = screen.container.ownerDocument.documentElement;
      expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
    },
  );

  describe('the ⋮ menu', () => {
    async function openMenu(props: Partial<Props> = {}) {
      const rendered = await renderBar(props);
      const button = rendered.bar.getByRole('button', { name: 'More actions' });
      await userEvent.click(button);
      return { ...rendered, button, menu: rendered.screen.getByRole('menu') };
    }

    it('lists every action, in order, saying who you are', async () => {
      const { menu, button } = await openMenu();
      await expect.element(button).toHaveAttribute('aria-expanded', 'true');
      expect(
        menu
          .getByRole('menuitem')
          .elements()
          .map((item) => item.textContent),
      ).toStrictEqual([
        'Edit receipt',
        'Restaurant detailsAddress, phone and website',
        'Share room link',
        'Change who you areYou’re Alexandria',
      ]);
    });

    it('focuses the first item, and moves with the arrows, Home and End, wrapping', async () => {
      const { menu } = await openMenu();
      function item(label: string) {
        return menu.getByRole('menuitem', { name: new RegExp(`^${label}`) });
      }
      await expect.element(item('Edit receipt')).toHaveFocus();
      await userEvent.keyboard('{ArrowDown}');
      await expect.element(item('Restaurant details')).toHaveFocus();
      await userEvent.keyboard('{End}');
      await expect.element(item('Change who you are')).toHaveFocus();
      await userEvent.keyboard('{ArrowDown}');
      await expect.element(item('Edit receipt')).toHaveFocus();
      await userEvent.keyboard('{ArrowUp}');
      await expect.element(item('Change who you are')).toHaveFocus();
      await userEvent.keyboard('{Home}');
      await expect.element(item('Edit receipt')).toHaveFocus();
    });

    it('opens at the last item from the up arrow on its button', async () => {
      const { bar, screen } = await renderBar();
      bar.getByRole('button', { name: 'More actions' }).element().focus();
      await userEvent.keyboard('{ArrowUp}');
      await expect
        .element(screen.getByRole('menuitem', { name: /^Change who you are/ }))
        .toHaveFocus();
    });

    it('closes on Escape, giving focus back to its button', async () => {
      const { screen, button } = await openMenu();
      await userEvent.keyboard('{Escape}');
      await expect.element(screen.getByRole('menu')).not.toBeInTheDocument();
      await expect.element(button).toHaveFocus();
      await expect.element(button).toHaveAttribute('aria-expanded', 'false');
    });

    it('runs the chosen action, closes, and gives focus back to its button', async () => {
      const { screen, button, onDetails } = await openMenu();
      await userEvent.keyboard('{ArrowDown}{Enter}');
      expect(onDetails).toHaveBeenCalledOnce();
      await expect.element(screen.getByRole('menu')).not.toBeInTheDocument();
      await expect.element(button).toHaveFocus();
    });

    it.each([
      ['Edit receipt', 'onEdit'],
      ['Share room link', 'onShare'],
      ['Change who you are', 'onIdentity'],
    ] as const)('runs %s', async (label, handler) => {
      const rendered = await openMenu();
      await userEvent.click(rendered.menu.getByRole('menuitem', { name: new RegExp(`^${label}`) }));
      expect(rendered[handler]).toHaveBeenCalledOnce();
    });

    it('closes on a tap on the page below the bar', async () => {
      const actions = handlers();
      const screen = await render(
        <>
          <RoomBar
            you={alexandria}
            whoIsHere={online(0)}
            editing={false}
            {...actions}
            scheduler={fakeScheduler()}
            statusSettlesMs={STATUS_SETTLES_MS}
          />
          <p className="h-96">The receipt's items</p>
        </>,
      );
      await userEvent.click(screen.getByRole('button', { name: 'More actions' }));
      await expect.element(screen.getByRole('menu')).toBeVisible();
      // `force` taps the spot without first waiting for the page to be uncovered.
      await userEvent.click(screen.getByText("The receipt's items"), { force: true });
      await expect.element(screen.getByRole('menu')).not.toBeInTheDocument();
    });

    it('offers to finish editing while editing', async () => {
      const { menu } = await openMenu({ editing: true });
      await expect
        .element(menu.getByRole('menuitem', { name: 'Done editing receipt' }))
        .toBeVisible();
    });

    it('closes on Tab, and on a tap outside it', async () => {
      const { screen, button, onIdentity } = await openMenu();
      await userEvent.keyboard('{Tab}');
      await expect.element(screen.getByRole('menu')).not.toBeInTheDocument();
      await userEvent.click(button);
      await expect.element(screen.getByRole('menu')).toBeVisible();
      // A tap on your name, which the menu covers: it lands outside the menu, which only closes.
      // `force` taps the spot without first waiting for the name to be uncovered.
      await userEvent.click(screen.getByRole('button', { name: 'Alexandria', exact: true }), {
        force: true,
      });
      await expect.element(screen.getByRole('menu')).not.toBeInTheDocument();
      expect(onIdentity).not.toHaveBeenCalled();
    });
  });
});
