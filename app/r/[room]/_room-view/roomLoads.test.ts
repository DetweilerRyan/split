import { describe, expect, it, vi } from 'vitest';
import { roomIdSchema } from '@/domain/room/roomId';
import { type RoomLoader, RoomLoadError, createRoomLoads } from './roomLoads';

type Room = { readonly title: string };

const lupa = roomIdSchema.parse('split-r1');
const joes = roomIdSchema.parse('split-r2');

describe('createRoomLoads', () => {
  it('opens a room through its loader, with the room the loader resolves to', async () => {
    const open = createRoomLoads<Room>();
    const load = vi.fn<RoomLoader<Room>>(() => Promise.resolve({ title: 'Dinner at Lupa' }));

    await expect(open(lupa, load)).resolves.toEqual({ title: 'Dinner at Lupa' });
    expect(load).toHaveBeenCalledExactlyOnceWith(lupa);
  });

  it('keeps a room’s first load, so a later open with another loader gets the same promise', () => {
    const open = createRoomLoads<Room>();
    const load = vi.fn<RoomLoader<Room>>(() => Promise.resolve({ title: 'Dinner at Lupa' }));
    const other = vi.fn<RoomLoader<Room>>(() => Promise.resolve({ title: 'Lunch at Joe’s' }));

    const first = open(lupa, load);

    expect(open(lupa, other)).toBe(first);
    expect(load).toHaveBeenCalledOnce();
    expect(other).not.toHaveBeenCalled();
  });

  it('loads each room once, through the loader it was first opened with', async () => {
    const open = createRoomLoads<Room>();
    const load = vi.fn<RoomLoader<Room>>((roomId) => Promise.resolve({ title: roomId }));

    await expect(open(lupa, load)).resolves.toEqual({ title: 'split-r1' });
    await expect(open(joes, load)).resolves.toEqual({ title: 'split-r2' });
    expect(load.mock.calls).toEqual([[lupa], [joes]]);
  });

  it('rejects a failed load as the room it couldn’t open, and keeps it failed', async () => {
    const open = createRoomLoads<Room>();
    const refused = new Error('Liveblocks refused the token.');
    const load = vi.fn<RoomLoader<Room>>(() => Promise.reject(refused));
    const retry = vi.fn<RoomLoader<Room>>(() => Promise.resolve({ title: 'Dinner at Lupa' }));

    const failed = open(lupa, load);

    const error: unknown = await failed.catch((rejected: unknown) => rejected);
    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(RoomLoadError);
    // Named, so a log or an error page tells it from another error.
    expect(error).toHaveProperty('name', 'RoomLoadError');
    // Each field on its own line, since `toEqual` may skip an error's own fields.
    expect(error).toHaveProperty('roomId', lupa);
    expect(error).toHaveProperty('cause', refused);
    expect(error).toHaveProperty(
      'message',
      'Could not open the receipt room "split-r1". Reload the page to try again.',
    );
    expect(open(lupa, retry)).toBe(failed);
    expect(retry).not.toHaveBeenCalled();
  });

  it('gives each cache rooms of its own', () => {
    const load = vi.fn<RoomLoader<Room>>(() => Promise.resolve({ title: 'Dinner at Lupa' }));

    void createRoomLoads<Room>()(lupa, load);
    void createRoomLoads<Room>()(lupa, load);

    expect(load).toHaveBeenCalledTimes(2);
  });
});
