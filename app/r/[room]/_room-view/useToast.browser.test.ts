import { describe, expect, it } from 'vitest';
import { renderHook } from 'vitest-browser-react';

import { fakeScheduler } from '@/utils/scheduler.testing';

import { useToast } from './useToast';

/** How long the room's toast stays up, as its root sets it. */
const TOAST_MS = 5000;

/** The toast, shown for `toastMs` and timed by a scheduler the test advances by hand. */
async function renderToast(toastMs = TOAST_MS) {
  const scheduler = fakeScheduler();
  const hook = await renderHook(() => useToast(scheduler, toastMs));
  return { hook, scheduler };
}

describe('useToast', () => {
  it('shows no message at first', async () => {
    const { hook } = await renderToast();
    expect(hook.result.current.message).toBe('');
  });

  it('shows the message for 5 seconds, then clears it', async () => {
    const { hook, scheduler } = await renderToast();
    await hook.act(() => hook.result.current.showToast('Room link copied.'));
    expect(hook.result.current.message).toBe('Room link copied.');
    await hook.act(() => scheduler.advance(4999));
    expect(hook.result.current.message).toBe('Room link copied.');
    await hook.act(() => scheduler.advance(1));
    expect(hook.result.current.message).toBe('');
  });

  it('shows the message for as long as it’s told', async () => {
    const { hook, scheduler } = await renderToast(1000);
    await hook.act(() => hook.result.current.showToast('Room link copied.'));
    await hook.act(() => scheduler.advance(999));
    expect(hook.result.current.message).toBe('Room link copied.');
    await hook.act(() => scheduler.advance(1));
    expect(hook.result.current.message).toBe('');
  });

  it("keeps a newer toast up for its own duration when the earlier one's would end", async () => {
    const { hook, scheduler } = await renderToast();
    await hook.act(() => hook.result.current.showToast('Room link copied.'));
    await hook.act(() => scheduler.advance(TOAST_MS / 2));
    await hook.act(() => hook.result.current.showToast('Summary copied.'));
    await hook.act(() => scheduler.advance(TOAST_MS / 2));
    expect(hook.result.current.message).toBe('Summary copied.');
    await hook.act(() => scheduler.advance(TOAST_MS / 2 - 1));
    expect(hook.result.current.message).toBe('Summary copied.');
    await hook.act(() => scheduler.advance(1));
    expect(hook.result.current.message).toBe('');
  });

  it("clears the toast's timer when it unmounts", async () => {
    const { hook, scheduler } = await renderToast();
    await hook.act(() => hook.result.current.showToast('Room link copied.'));
    await hook.unmount();
    expect(scheduler.pending()).toBe(0);
  });

  it('replaces the message shown with a newer one', async () => {
    const { hook } = await renderToast();
    await hook.act(() => hook.result.current.showToast('Room link copied.'));
    await hook.act(() => hook.result.current.showToast('Summary copied.'));
    expect(hook.result.current.message).toBe('Summary copied.');
  });

  it('holds the message up while paused, then clears it after the time it had left', async () => {
    const { hook, scheduler } = await renderToast();
    await hook.act(() => hook.result.current.showToast('Room link copied.'));
    await hook.act(() => scheduler.advance(1000));
    await hook.act(() => hook.result.current.pause());
    await hook.act(() => scheduler.advance(TOAST_MS * 2));
    expect(hook.result.current.message).toBe('Room link copied.');
    await hook.act(() => hook.result.current.resume());
    await hook.act(() => scheduler.advance(TOAST_MS - 1000 - 1));
    expect(hook.result.current.message).toBe('Room link copied.');
    await hook.act(() => scheduler.advance(1));
    expect(hook.result.current.message).toBe('');
  });

  it('rounds the time left up to a whole millisecond, when the clock reads fractions', async () => {
    const { hook, scheduler } = await renderToast();
    await hook.act(() => hook.result.current.showToast('Room link copied.'));
    await hook.act(() => scheduler.advance(1000.75));
    await hook.act(() => hook.result.current.pause());
    await hook.act(() => hook.result.current.resume());
    // 3999.25 ms were left, which no timer takes: it waits 4000, never less.
    await hook.act(() => scheduler.advance(3999.75));
    expect(hook.result.current.message).toBe('Room link copied.');
    await hook.act(() => scheduler.advance(0.25));
    expect(hook.result.current.message).toBe('');
  });

  it('clears the toast once resumed, when it was paused as it fell due (#309)', async () => {
    const scheduler = fakeScheduler();
    // The clock reaches the toast's due time a millisecond before its timer runs, as a browser's
    // timer may run late.
    let late = 0;
    const lateTimer = { ...scheduler, now: () => scheduler.now() + late };
    const hook = await renderHook(() => useToast(lateTimer, TOAST_MS));
    await hook.act(() => hook.result.current.showToast('Room link copied.'));
    await hook.act(() => scheduler.advance(TOAST_MS - 1));
    late = 1;
    await hook.act(() => hook.result.current.pause());
    await hook.act(() => hook.result.current.resume());
    await hook.act(() => scheduler.advance(0));
    expect(hook.result.current.message).toBe('');
  });

  it('holds a message shown while paused, then clears it after its full time once resumed', async () => {
    const { hook, scheduler } = await renderToast();
    await hook.act(() => hook.result.current.showToast('Room link copied.'));
    await hook.act(() => hook.result.current.pause());
    await hook.act(() => hook.result.current.showToast('Summary copied.'));
    await hook.act(() => scheduler.advance(TOAST_MS * 2));
    expect(hook.result.current.message).toBe('Summary copied.');
    await hook.act(() => hook.result.current.resume());
    await hook.act(() => scheduler.advance(TOAST_MS - 1));
    expect(hook.result.current.message).toBe('Summary copied.');
    await hook.act(() => scheduler.advance(1));
    expect(hook.result.current.message).toBe('');
  });

  it('starts nothing when resumed with no message paused', async () => {
    const { hook, scheduler } = await renderToast();
    await hook.act(() => hook.result.current.resume());
    expect(scheduler.pending()).toBe(0);
  });
});
