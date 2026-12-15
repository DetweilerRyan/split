import { describe, expect, it } from 'vitest';
import { renderHook } from 'vitest-browser-react';

import { fakeDevice } from '@/sync/deviceStorage.testing';
import { REMEMBERED_NAME_KEY, createRememberedName } from '@/sync/rememberedName';

import { useRememberedName } from './useRememberedName';

/** The hook over the name remembered on `device`. */
async function setup(device = fakeDevice()) {
  const store = createRememberedName({ device });
  const hook = await renderHook(() => useRememberedName(store));
  return { device, hook };
}

describe('useRememberedName', () => {
  it('reads no name when this phone remembers none', async () => {
    const { hook } = await setup();
    expect(hook.result.current.name).toBeNull();
  });

  it('reads the name this phone remembers', async () => {
    const { hook } = await setup(fakeDevice({ [REMEMBERED_NAME_KEY]: 'Big Mac Mia' }));
    expect(hook.result.current.name).toBe('Big Mac Mia');
  });

  it('follows another tab remembering a name, and clearing everything', async () => {
    const { device, hook } = await setup();
    await hook.act(() => device.anotherTabWrites(REMEMBERED_NAME_KEY, 'Mia M.'));
    expect(hook.result.current.name).toBe('Mia M.');
    await hook.act(() => device.anotherTabWrites(null));
    expect(hook.result.current.name).toBeNull();
  });

  it('remembers the name joined with in place of the one before, and reads it at once', async () => {
    const { device, hook } = await setup(fakeDevice({ [REMEMBERED_NAME_KEY]: 'Big Mac Mia' }));
    await hook.act(() => hook.result.current.keep({ name: 'Mia M.' }, 'remember'));
    expect(device.items.get(REMEMBERED_NAME_KEY)).toBe('Mia M.');
    expect(hook.result.current.name).toBe('Mia M.');
  });

  it('forgets the name remembered before on joining without remembering', async () => {
    const { device, hook } = await setup(fakeDevice({ [REMEMBERED_NAME_KEY]: 'Big Mac Mia' }));
    await hook.act(() => hook.result.current.keep({ name: 'Mia' }, 'forget'));
    expect(device.items.has(REMEMBERED_NAME_KEY)).toBe(false);
    expect(hook.result.current.name).toBeNull();
  });

  it('changes nothing on joining as nobody', async () => {
    const { device, hook } = await setup(fakeDevice({ [REMEMBERED_NAME_KEY]: 'Big Mac Mia' }));
    await hook.act(() => hook.result.current.keep(undefined, 'forget'));
    expect(device.items.get(REMEMBERED_NAME_KEY)).toBe('Big Mac Mia');
  });
});
