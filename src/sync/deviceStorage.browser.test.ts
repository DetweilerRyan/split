import { afterEach, describe, expect, it, vi } from 'vitest';

import { createDeviceStorage } from './deviceStorage';

afterEach(() => window.localStorage.clear());

// createDeviceStorage only performs the effect, so this test passes it the real window, as
// docs/engineering/testing/unit-testing.md says.
describe('createDeviceStorage', () => {
  // The browser sends `storage` only to other tabs, so a test dispatches the one they would get.
  function anotherTabWrites(key: string) {
    window.dispatchEvent(new StorageEvent('storage', { key }));
  }

  it("gives the window's localStorage", () => {
    createDeviceStorage(window).storage().setItem('splitsmart-test', 'kept');
    expect(window.localStorage.getItem('splitsmart-test')).toBe('kept');
  });

  it('passes on each change another tab makes', () => {
    const listener = vi.fn();
    const stop = createDeviceStorage(window).subscribe(listener);
    anotherTabWrites('splitsmart-test');
    stop();
    expect(listener).toHaveBeenCalledOnce();
    expect(listener.mock.calls[0]?.[0]).toMatchObject({ key: 'splitsmart-test' });
  });

  it('passes on nothing once stopped', () => {
    const listener = vi.fn();
    createDeviceStorage(window).subscribe(listener)();
    anotherTabWrites('splitsmart-test');
    expect(listener).not.toHaveBeenCalled();
  });
});
