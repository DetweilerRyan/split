import { describe, expect, it, vi } from 'vitest';

import { type RoomId, roomIdSchema } from '@/domain/room/roomId';
import { fakeScheduler } from '@/utils/scheduler.testing';

import { type OpenedRoom, type RoomLoader, RoomLoadError, createRoomLoads } from './roomLoads';

type Room = { readonly title: string };

const lupa = roomIdSchema.parse('urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000003');
const joes = roomIdSchema.parse('urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000004');

const config = { restAfterMs: 5000, evictAfterMs: 120_000 };

/** A room titled `title`, which tells `record` what the cache does to it. */
function openRoom(title: string, record: (event: string) => void = () => {}): OpenedRoom<Room> {
  return {
    value: { title },
    whenIdle: (done) => {
      done();
      return () => {};
    },
    rest: () => record(`rest ${title}`),
    wake: () => record(`wake ${title}`),
    dispose: () => record(`dispose ${title}`),
  };
}

describe('createRoomLoads', () => {
  it('opens a room through its loader, with the room the loader resolves to', async () => {
    const load = vi.fn<RoomLoader<OpenedRoom<Room>>>(() =>
      Promise.resolve(openRoom('Dinner at Lupa')),
    );
    const rooms = createRoomLoads({ load, scheduler: fakeScheduler() }, config);

    await expect(rooms.read(lupa)).resolves.toEqual({ title: 'Dinner at Lupa' });
    expect(rooms.read(lupa)).toBe(rooms.read(lupa));
    expect(load).toHaveBeenCalledExactlyOnceWith(lupa);
  });

  it('loads each room once while it is kept, through the loader', async () => {
    const load = vi.fn<RoomLoader<OpenedRoom<Room>>>((roomId) => Promise.resolve(openRoom(roomId)));
    const rooms = createRoomLoads({ load, scheduler: fakeScheduler() }, config);

    await expect(rooms.retain(lupa).value).resolves.toEqual({
      title: 'urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000003',
    });
    await expect(rooms.read(joes)).resolves.toEqual({
      title: 'urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000004',
    });
    await expect(rooms.read(lupa)).resolves.toEqual({
      title: 'urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000003',
    });
    expect(load.mock.calls).toEqual([[lupa], [joes]]);
  });

  it('disconnects a room soon after nothing shows it, then leaves it, and opens it afresh after', async () => {
    const events: string[] = [];
    const load = vi.fn<RoomLoader<OpenedRoom<Room>>>(() =>
      Promise.resolve(openRoom('Dinner at Lupa', (event) => events.push(event))),
    );
    const scheduler = fakeScheduler();
    const rooms = createRoomLoads({ load, scheduler }, config);
    const shown = rooms.retain(lupa);
    await shown.value;

    shown.release();
    scheduler.advance(config.restAfterMs);
    expect(events).toEqual(['rest Dinner at Lupa']);
    scheduler.advance(config.evictAfterMs - config.restAfterMs);
    expect(events).toEqual(['rest Dinner at Lupa', 'dispose Dinner at Lupa']);
    await rooms.read(lupa);

    expect(load).toHaveBeenCalledTimes(2);
  });

  it('rejects a failed load as the room it couldn’t open, until the rest delay passes, then opens it again', async () => {
    const refused = new Error('Liveblocks refused the token.');
    const load = vi
      .fn<RoomLoader<OpenedRoom<Room>>>()
      .mockRejectedValueOnce(refused)
      .mockResolvedValueOnce(openRoom('Dinner at Lupa'));
    const scheduler = fakeScheduler();
    const rooms = createRoomLoads({ load, scheduler }, config);

    const failed = rooms.read(lupa);

    const error: unknown = await failed.catch((rejected: unknown) => rejected);
    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(RoomLoadError);
    // Named, so a log or an error page tells it from another error.
    expect(error).toHaveProperty('name', 'RoomLoadError');
    // A getter over a private field, not an own property, so it's checked on its own.
    expect(error).toHaveProperty('roomId', lupa);
    expect(error).toHaveProperty('cause', refused);
    expect(error).toHaveProperty(
      'message',
      'Could not open the receipt room "urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000003".',
    );
    scheduler.advance(config.restAfterMs - 1);
    expect(rooms.read(lupa)).toBe(failed);
    scheduler.advance(1);
    await expect(rooms.read(lupa)).resolves.toEqual({ title: 'Dinner at Lupa' });
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('keeps a failed load’s room read-only at runtime', () => {
    const error = new RoomLoadError(lupa);
    // A mutable view of it, as plain JavaScript would have, which the type checker allows.
    const writable: { roomId: RoomId } = error;

    // A module runs in strict mode, where assigning to a getter with no setter throws.
    expect(() => {
      writable.roomId = joes;
    }).toThrow(TypeError);
    expect(error.roomId).toBe(lupa);
  });

  it('gives each cache rooms of its own', () => {
    const load = vi.fn<RoomLoader<OpenedRoom<Room>>>(() =>
      Promise.resolve(openRoom('Dinner at Lupa')),
    );

    void createRoomLoads({ load, scheduler: fakeScheduler() }, config).read(lupa);
    void createRoomLoads({ load, scheduler: fakeScheduler() }, config).read(lupa);

    expect(load).toHaveBeenCalledTimes(2);
  });

  it("refuses a rest delay the room's sync status could outrun", () => {
    const load = vi.fn<RoomLoader<OpenedRoom<Room>>>();

    expect(() =>
      createRoomLoads({ load, scheduler: fakeScheduler() }, { ...config, restAfterMs: 999 }),
    ).toThrow(
      new RangeError(
        'The rooms\' cache rests a room no sooner than "1000" ms after it\'s let go, not "999" ms.',
      ),
    );
    expect(() =>
      createRoomLoads({ load, scheduler: fakeScheduler() }, { ...config, restAfterMs: 1000 }),
    ).not.toThrow();
  });
});
