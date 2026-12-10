import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { commands, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { participantIdSchema } from '@/domain/receipt/roomSnapshot';
import { RoomBar } from './RoomBar';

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
  const all: Props = {
    you: alexandria,
    whoIsHere: online(2),
    editing: false,
    ...actions,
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
    rerender: (next: Partial<Props>) => screen.rerender(<RoomBar {...all} {...next} />),
  };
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
    it.each([
      [0, 'Share. Invite the table. Connected, only you here'],
      [2, 'Share. Connected, 3 people here'],
      [9, 'Share. Connected, 10 people here'],
    ])('with %i others here, is named %j', async (count, name) => {
      const { bar, onShare } = await renderBar({ whoIsHere: online(count) });
      await userEvent.click(bar.getByRole('button', { name, exact: true }));
      expect(onShare).toHaveBeenCalledOnce();
    });

    it('says the room is offline or reconnecting in its name', async () => {
      const { bar, rerender } = await renderBar({
        whoIsHere: { status: 'offline', wereHere: table.slice(0, 2) },
      });
      await expect
        .element(bar.getByRole('button', { name: /^Share\./ }))
        .toHaveAccessibleName('Share. Offline, 3 people were here');
      await rerender({ whoIsHere: { status: 'reconnecting', here: table.slice(0, 2) } });
      await expect
        .element(bar.getByRole('button', { name: /^Share\./ }))
        .toHaveAccessibleName('Share. Reconnecting, 3 people here');
    });

    it('shows the word Invite, and no faces, while you are alone', async () => {
      const { bar, circles } = await renderBar({ whoIsHere: online(0) });
      await expect.element(bar.getByText('Invite', { exact: true })).toBeVisible();
      expect(circles()).toStrictEqual([]);
    });

    it('shows neither faces nor Invite while the room opens, saying it is connecting', async () => {
      const { bar, circles } = await renderBar({ whoIsHere: { status: 'opening' } });
      await expect
        .element(bar.getByRole('button', { name: 'Share. Connecting', exact: true }))
        .toBeVisible();
      await expect.element(bar.getByText('Invite', { exact: true })).not.toBeInTheDocument();
      expect(circles()).toStrictEqual([]);
    });

    it('shows, offline, the faces of who were here, dimmed', async () => {
      const { bar, circles } = await renderBar({
        whoIsHere: { status: 'offline', wereHere: table.slice(0, 4) },
      });
      expect(circles()).toStrictEqual(['B', 'C', 'D', '+1']);
      // The stack of faces is Share's first child, hidden from screen readers.
      const faces = bar.getByRole('button', { name: /^Share\./ }).element().firstElementChild;
      if (faces === null) throw new Error('Share drew no faces.');
      await vi.waitFor(() => expect(getComputedStyle(faces).opacity).toBe('0.45'));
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

  it('announces going offline in a status that stays, emptied once the connection is back', async () => {
    const { bar, rerender } = await renderBar();
    const status = bar.getByRole('status');
    await expect.element(status).toHaveTextContent('');
    const region = status.element();
    await rerender({ whoIsHere: { status: 'offline', wereHere: table.slice(0, 2) } });
    await expect
      .element(status)
      .toHaveTextContent('Offline. Your changes will sync when you reconnect.');
    expect(status.element()).toBe(region);
    await rerender({ whoIsHere: online(2) });
    await expect.element(status).toHaveTextContent('');
    expect(status.element()).toBe(region);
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
        bar.getByRole('button', { name: /^Share\./ }),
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
          <RoomBar you={alexandria} whoIsHere={online(0)} editing={false} {...actions} />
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
