import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { onPageHide } from './pageHide';

/** Sets the page's visibility to `state`, until the test ends, and says it changed. */
function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  onTestFinished(() => {
    Reflect.deleteProperty(document, 'visibilityState');
  });
  document.dispatchEvent(new Event('visibilitychange'));
}

describe('onPageHide', () => {
  it('calls the listener when the page is hidden, as switching apps on a phone does', () => {
    const listener = vi.fn();
    const stop = onPageHide(listener);
    setVisibility('hidden');
    stop();
    expect(listener).toHaveBeenCalledOnce();
  });

  it('leaves the listener alone when the page becomes visible', () => {
    const listener = vi.fn();
    const stop = onPageHide(listener);
    setVisibility('visible');
    stop();
    expect(listener).not.toHaveBeenCalled();
  });

  it('calls the listener when the page is left, as closing the tab does', () => {
    const listener = vi.fn();
    const stop = onPageHide(listener);
    window.dispatchEvent(new Event('pagehide'));
    stop();
    expect(listener).toHaveBeenCalledOnce();
  });

  it('calls the listener no more once stopped', () => {
    const listener = vi.fn();
    onPageHide(listener)();
    setVisibility('hidden');
    window.dispatchEvent(new Event('pagehide'));
    expect(listener).not.toHaveBeenCalled();
  });
});
