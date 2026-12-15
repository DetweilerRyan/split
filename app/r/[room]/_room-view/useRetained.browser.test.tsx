import { StrictMode, Suspense, startTransition, useEffect, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';

import { createRetainedCache } from '@/utils/retainedCache';
import { controlledLoads } from '@/utils/retainedCache.testing';
import { fakeScheduler } from '@/utils/scheduler.testing';

import { type RetainedValues, useRetained } from './useRetained';

type Room = 'lupa' | 'joes';

const config = { restAfterMs: 5000, evictAfterMs: 120_000 };

/** The value at `room`, as a room's root shows it. */
function Shown({
  values,
  room,
}: {
  readonly values: RetainedValues<Room, string>;
  readonly room: Room;
}) {
  return <p>Showing {useRetained(values, room)}</p>;
}

/** `Shown` in a Suspense boundary, with buttons that move it to another room. */
function Switcher({ values }: { readonly values: RetainedValues<Room, string> }) {
  const [room, setRoom] = useState<Room>('lupa');
  return (
    <>
      <button type="button" onClick={() => startTransition(() => setRoom('joes'))}>
        Open Joe’s
      </button>
      <button type="button" onClick={() => setRoom('lupa')}>
        Open Lupa
      </button>
      <Suspense fallback={<p>Opening…</p>}>
        <Shown values={values} room={room} />
      </Suspense>
    </>
  );
}

/**
 * A cache over loads the test settles by hand, timed by a scheduler it advances by hand. `held`
 * counts the retains not yet released, so a test can wait for a component's effect to retain its
 * value, which React runs after the value shows, before moving the clock on.
 */
function cacheUnderTest() {
  const loads = controlledLoads<Room>();
  const scheduler = fakeScheduler();
  const cache = createRetainedCache({ load: loads.load, scheduler }, config);
  let held = 0;
  const values: RetainedValues<Room, string> = {
    read: cache.read,
    retain(key) {
      const retained = cache.retain(key);
      held += 1;
      return {
        ...retained,
        release() {
          held -= 1;
          retained.release();
        },
      };
    },
  };
  return { values, scheduler, calls: loads.calls, held: () => held };
}

describe('useRetained', () => {
  it('suspends until the value loads, keeps it while shown, and lets it go once unmounted', async () => {
    const { values, scheduler, calls, held } = cacheUnderTest();
    const screen = await render(
      <StrictMode>
        <Suspense fallback={<p>Opening…</p>}>
          <Shown values={values} room="lupa" />
        </Suspense>
      </StrictMode>,
    );
    await expect.element(screen.getByText('Opening…')).toBeVisible();

    calls[0]?.resolve();
    await expect.element(screen.getByText('Showing lupa#1')).toBeVisible();
    await expect.poll(held).toBe(1);
    scheduler.advance(10 * config.evictAfterMs);
    expect(calls[0]?.events).toEqual([]);

    await screen.unmount();
    scheduler.advance(config.restAfterMs);
    expect(calls[0]?.events).toEqual(['rest']);
    scheduler.advance(config.evictAfterMs - config.restAfterMs);
    expect(calls[0]?.events).toEqual(['rest', 'dispose']);
    expect(calls).toHaveLength(1);
  });

  it('shows a value shown again within the delay at once, without loading it again', async () => {
    const { values, scheduler, calls } = cacheUnderTest();
    const first = await render(<Shown values={values} room="lupa" />);
    calls[0]?.resolve();
    await expect.element(first.getByText('Showing lupa#1')).toBeVisible();
    await first.unmount();
    scheduler.advance(config.restAfterMs);

    const again = await render(<Shown values={values} room="lupa" />);

    await expect.element(again.getByText('Showing lupa#1')).toBeVisible();
    expect(calls[0]?.events).toEqual(['rest', 'wake']);
    expect(calls).toHaveLength(1);
    expect(scheduler.pending()).toBe(0);
  });

  it('lets a value a transition read but never showed go, while keeping the one still shown', async () => {
    const { values, scheduler, calls } = cacheUnderTest();
    const screen = await render(<Switcher values={values} />);
    calls[0]?.resolve();
    await expect.element(screen.getByText('Showing lupa#1')).toBeVisible();

    await userEvent.click(screen.getByRole('button', { name: 'Open Joe’s' }));
    await vi.waitFor(() => expect(calls.map(({ key }) => key)).toEqual(['lupa', 'joes']));
    await userEvent.click(screen.getByRole('button', { name: 'Open Lupa' }));
    calls[1]?.resolve();
    await expect.element(screen.getByText('Showing lupa#1')).toBeVisible();
    await vi.waitFor(() => expect(scheduler.pending()).toBe(2));
    scheduler.advance(config.evictAfterMs);

    expect(calls[1]?.events).toEqual(['rest', 'dispose']);
    expect(calls[0]?.events).toEqual([]);
    await expect.element(screen.getByText('Showing lupa#1')).toBeVisible();
  });

  it('renders again with the value it retained, if the one its render read was dropped before it committed', async () => {
    const dropped = Promise.resolve('lupa#1');
    const reloaded = Promise.resolve('lupa#2');
    let current = dropped;
    const release = vi.fn();
    const values: RetainedValues<Room, string> = {
      read: () => current,
      retain: () => {
        current = reloaded;
        return { value: reloaded, release };
      },
    };

    const screen = await render(
      <Suspense fallback={<p>Opening…</p>}>
        <Shown values={values} room="lupa" />
      </Suspense>,
    );

    await expect.element(screen.getByText('Showing lupa#2')).toBeVisible();
    await screen.unmount();
    expect(release).toHaveBeenCalledTimes(2);
  });

  it('forgets the value it retained in place of a dropped one once its key changes, so a key that comes back reads the cache again', async () => {
    const readings = new Map<Room, Promise<string>>([
      ['lupa', Promise.resolve('lupa#1')],
      ['joes', Promise.resolve('joes#1')],
    ]);
    function read(room: Room) {
      return readings.get(room) ?? Promise.reject(new Error(`Nothing read for ${room}.`));
    }
    let lupaRetains = 0;
    const values: RetainedValues<Room, string> = {
      read,
      retain: (room) => {
        // Lupa's first retain finds the entry its render read dropped, and loads it again.
        if (room === 'lupa' && ++lupaRetains === 1) readings.set('lupa', Promise.resolve('lupa#2'));
        return { value: read(room), release: () => {} };
      },
    };
    const shown: string[] = [];
    function Recorded({ room }: { readonly room: Room }) {
      const value = useRetained(values, room);
      useEffect(() => {
        shown.push(value);
      }, [value]);
      return <p>Showing {value}</p>;
    }
    const screen = await render(
      <Suspense fallback={<p>Opening…</p>}>
        <Recorded room="lupa" />
      </Suspense>,
    );
    await expect.element(screen.getByText('Showing lupa#2')).toBeVisible();
    await screen.rerender(
      <Suspense fallback={<p>Opening…</p>}>
        <Recorded room="joes" />
      </Suspense>,
    );
    await expect.element(screen.getByText('Showing joes#1')).toBeVisible();
    readings.set('lupa', Promise.resolve('lupa#3'));

    await screen.rerender(
      <Suspense fallback={<p>Opening…</p>}>
        <Recorded room="lupa" />
      </Suspense>,
    );

    await expect.element(screen.getByText('Showing lupa#3')).toBeVisible();
    expect(shown).toEqual(['lupa#1', 'lupa#2', 'joes#1', 'lupa#3']);
  });
});
