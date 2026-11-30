import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from 'vitest-browser-react';
import { TOAST_MS, useToast } from './useToast';

afterEach(() => {
  vi.useRealTimers();
});

describe('useToast', () => {
  it('shows no message at first', async () => {
    const hook = await renderHook(() => useToast());
    expect(hook.result.current.message).toBe('');
  });

  it('shows the message for 5 seconds, then clears it', async () => {
    vi.useFakeTimers();
    const hook = await renderHook(() => useToast());
    await hook.act(() => hook.result.current.showToast('Room link copied.'));
    expect(hook.result.current.message).toBe('Room link copied.');
    await hook.act(() => vi.advanceTimersByTime(4999));
    expect(hook.result.current.message).toBe('Room link copied.');
    await hook.act(() => vi.advanceTimersByTime(1));
    expect(hook.result.current.message).toBe('');
  });

  it("keeps a newer toast up for its own duration when the earlier one's would end", async () => {
    vi.useFakeTimers();
    const hook = await renderHook(() => useToast());
    await hook.act(() => hook.result.current.showToast('Room link copied.'));
    await hook.act(() => vi.advanceTimersByTime(TOAST_MS / 2));
    await hook.act(() => hook.result.current.showToast('Summary copied.'));
    await hook.act(() => vi.advanceTimersByTime(TOAST_MS / 2));
    expect(hook.result.current.message).toBe('Summary copied.');
    await hook.act(() => vi.advanceTimersByTime(TOAST_MS / 2 - 1));
    expect(hook.result.current.message).toBe('Summary copied.');
    await hook.act(() => vi.advanceTimersByTime(1));
    expect(hook.result.current.message).toBe('');
  });

  it("clears the toast's timer when it unmounts", async () => {
    vi.useFakeTimers();
    const hook = await renderHook(() => useToast());
    await hook.act(() => hook.result.current.showToast('Room link copied.'));
    await hook.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('replaces the message shown with a newer one', async () => {
    const hook = await renderHook(() => useToast());
    await hook.act(() => hook.result.current.showToast('Room link copied.'));
    await hook.act(() => hook.result.current.showToast('Summary copied.'));
    expect(hook.result.current.message).toBe('Summary copied.');
  });

  it('holds the message up while paused, then clears it after the time it had left', async () => {
    vi.useFakeTimers();
    const hook = await renderHook(() => useToast());
    await hook.act(() => hook.result.current.showToast('Room link copied.'));
    await hook.act(() => vi.advanceTimersByTime(1000));
    await hook.act(() => hook.result.current.pause());
    await hook.act(() => vi.advanceTimersByTime(TOAST_MS * 2));
    expect(hook.result.current.message).toBe('Room link copied.');
    await hook.act(() => hook.result.current.resume());
    await hook.act(() => vi.advanceTimersByTime(TOAST_MS - 1000 - 1));
    expect(hook.result.current.message).toBe('Room link copied.');
    await hook.act(() => vi.advanceTimersByTime(1));
    expect(hook.result.current.message).toBe('');
  });

  it('holds a message shown while paused, then clears it after its full time once resumed', async () => {
    vi.useFakeTimers();
    const hook = await renderHook(() => useToast());
    await hook.act(() => hook.result.current.showToast('Room link copied.'));
    await hook.act(() => hook.result.current.pause());
    await hook.act(() => hook.result.current.showToast('Summary copied.'));
    await hook.act(() => vi.advanceTimersByTime(TOAST_MS * 2));
    expect(hook.result.current.message).toBe('Summary copied.');
    await hook.act(() => hook.result.current.resume());
    await hook.act(() => vi.advanceTimersByTime(TOAST_MS - 1));
    expect(hook.result.current.message).toBe('Summary copied.');
    await hook.act(() => vi.advanceTimersByTime(1));
    expect(hook.result.current.message).toBe('');
  });

  it('starts nothing when resumed with no message paused', async () => {
    vi.useFakeTimers();
    const hook = await renderHook(() => useToast());
    await hook.act(() => hook.result.current.resume());
    expect(vi.getTimerCount()).toBe(0);
  });
});
