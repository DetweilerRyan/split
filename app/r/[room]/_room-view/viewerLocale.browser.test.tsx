import { describe, expect, it } from 'vitest';
import { renderHook } from 'vitest-browser-react';

import { useViewerLocale } from './viewerLocale';
import { fakeViewerLocale } from './viewerLocale.testing';

describe('useViewerLocale', () => {
  it('gives the locale and time zone its provider gives', async () => {
    const fake = fakeViewerLocale({ locale: 'de-DE', timeZone: 'Europe/Rome' });
    const hook = await renderHook(() => useViewerLocale(), { wrapper: fake.wrapper });
    expect(hook.result.current).toStrictEqual({ locale: 'de-DE', timeZone: 'Europe/Rome' });
  });

  it("throws without a provider, rather than read some machine's", async () => {
    await expect(renderHook(() => useViewerLocale())).rejects.toThrow(
      'No ViewerLocaleContext provider gave this component the locale and time zone. Provide them from the composition root, such as RoomView.root.tsx, or a fake in a test or a story.',
    );
  });
});
