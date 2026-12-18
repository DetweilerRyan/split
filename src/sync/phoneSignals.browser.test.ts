import { expect, it, vi } from 'vitest';

import { followPhone } from './phoneSignals';

// phoneSignals.test.ts tests each signal. This checks that a real page is one it can follow.
it('follows a real page until stopped', () => {
  const onWake = vi.fn<() => void>();
  const onStir = vi.fn<() => void>();
  const ignore = vi.fn<() => void>();
  const stop = followPhone(window, {
    onOnline: ignore,
    onNetworkChange: ignore,
    onWake,
    onHide: ignore,
    onStir,
    onLeave: ignore,
  });
  document.dispatchEvent(new Event('visibilitychange'));
  window.dispatchEvent(new PointerEvent('pointerdown'));
  stop();
  window.dispatchEvent(new PointerEvent('pointerdown'));

  expect(onWake).toHaveBeenCalledTimes(1);
  expect(onStir).toHaveBeenCalledTimes(1);
});
