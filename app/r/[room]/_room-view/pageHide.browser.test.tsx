import { describe, expect, it, vi } from 'vitest';
import { renderHook } from 'vitest-browser-react';

import { createPageHide, usePageHide } from './pageHide';
import { fakePageHide } from './pageHide.testing';

/** A page whose document is `visibilityState`, until `setVisibility` changes it and says so. */
function fakePage(visibilityState: DocumentVisibilityState = 'visible') {
  const document = Object.assign(new EventTarget(), { visibilityState });
  const window = new EventTarget();
  return {
    page: { document, window },
    setVisibility: (state: DocumentVisibilityState) => {
      document.visibilityState = state;
      document.dispatchEvent(new Event('visibilitychange'));
    },
    leave: () => {
      window.dispatchEvent(new Event('pagehide'));
    },
  };
}

describe('createPageHide', () => {
  it('calls the listener when the page is hidden, as switching apps on a phone does', () => {
    const { page, setVisibility } = fakePage();
    const listener = vi.fn();
    const stop = createPageHide(page)(listener);
    setVisibility('hidden');
    stop();
    expect(listener).toHaveBeenCalledOnce();
  });

  it('leaves the listener alone when the page becomes visible', () => {
    const { page, setVisibility } = fakePage('hidden');
    const listener = vi.fn();
    const stop = createPageHide(page)(listener);
    setVisibility('visible');
    stop();
    expect(listener).not.toHaveBeenCalled();
  });

  it('calls the listener when the page is left, as closing the tab does', () => {
    const { page, leave } = fakePage();
    const listener = vi.fn();
    const stop = createPageHide(page)(listener);
    leave();
    stop();
    expect(listener).toHaveBeenCalledOnce();
  });

  it('calls the listener no more once stopped', () => {
    const { page, setVisibility, leave } = fakePage();
    const listener = vi.fn();
    createPageHide(page)(listener)();
    setVisibility('hidden');
    leave();
    expect(listener).not.toHaveBeenCalled();
  });
});

describe('usePageHide', () => {
  it('gives the page hiding its provider gives', async () => {
    const fake = fakePageHide();
    const hook = await renderHook(() => usePageHide(), { wrapper: fake.wrapper });
    expect(hook.result.current).toBe(fake.onPageHide);
  });

  it('throws without a provider, rather than miss the page hiding', async () => {
    await expect(renderHook(() => usePageHide())).rejects.toThrow(
      'No PageHideContext provider gave this component the page hiding. Provide one from the composition root, such as RoomView.root.tsx, or a fake in a test.',
    );
  });
});
