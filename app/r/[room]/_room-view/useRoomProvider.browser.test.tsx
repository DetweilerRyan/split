import { Suspense } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { roomIdSchema } from '@/domain/room/roomId';
import { type RoomLoader, createRoomLoads } from './useRoomProvider';

type Room = { readonly title: string };

const roomId = roomIdSchema.parse('split-r1');

/** Renders the room's title through a fresh set of loads, showing "Opening" while it loads. */
async function setup(load: RoomLoader<Room>) {
  const useRoomProvider = createRoomLoads<Room>();
  /** The room's title, once it has loaded through `through`. */
  function Title({ through }: { readonly through: RoomLoader<Room> }) {
    return <p>{useRoomProvider(roomId, through).title}</p>;
  }
  const screen = await render(
    <Suspense fallback={<p>Opening</p>}>
      <Title through={load} />
    </Suspense>,
  );
  async function renderWith(other: RoomLoader<Room>) {
    await screen.rerender(
      <Suspense fallback={<p>Opening</p>}>
        <Title through={other} />
      </Suspense>,
    );
  }
  return { screen, renderWith };
}

describe('useRoomProvider', () => {
  it('suspends while the room loads, then gives the room its load resolved to', async () => {
    const { promise, resolve } = Promise.withResolvers<Room>();
    const load = vi.fn<RoomLoader<Room>>(() => promise);
    const { screen } = await setup(load);

    await expect.element(screen.getByText('Opening')).toBeVisible();
    resolve({ title: 'Dinner at Lupa' });

    await expect.element(screen.getByText('Dinner at Lupa')).toBeVisible();
    expect(load).toHaveBeenCalledExactlyOnceWith(roomId);
  });

  it('keeps a room’s first load, so a later render with another loader neither loads it again nor changes it', async () => {
    const load = vi.fn<RoomLoader<Room>>(() => Promise.resolve({ title: 'Dinner at Lupa' }));
    const other = vi.fn<RoomLoader<Room>>(() => Promise.resolve({ title: 'Lunch at Joe’s' }));
    const { screen, renderWith } = await setup(load);
    await expect.element(screen.getByText('Dinner at Lupa')).toBeVisible();

    await renderWith(other);

    await expect.element(screen.getByText('Dinner at Lupa')).toBeVisible();
    expect(load).toHaveBeenCalledOnce();
    expect(other).not.toHaveBeenCalled();
  });

  // With no error boundary, the render that throws rejects, which stands in for the boundary. React
  // renders again once after an error, so loading once shows the failed load was kept.
  it('throws a failed load as the room it couldn’t open, and keeps it failed', async () => {
    const refused = new Error('Liveblocks refused the token.');
    const load = vi.fn<RoomLoader<Room>>(() => Promise.reject(refused));

    await expect(setup(load)).rejects.toEqual(
      new Error('Could not open this receipt room.', { cause: refused }),
    );
    expect(load).toHaveBeenCalledOnce();
  });
});
