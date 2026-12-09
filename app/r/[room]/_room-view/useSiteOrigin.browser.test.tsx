import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { renderHook } from 'vitest-browser-react';
import { useSiteOrigin } from './useSiteOrigin';

function Origin() {
  return <output>{useSiteOrigin() ?? 'none'}</output>;
}

describe('useSiteOrigin', () => {
  it('is the origin of the page it runs on', async () => {
    const hook = await renderHook(() => useSiteOrigin());
    expect(hook.result.current).toBe(window.location.origin);
  });

  it('is none while rendering on the server', () => {
    expect(renderToString(<Origin />)).toBe('<output>none</output>');
  });
});
