import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import OldLinkRedirect from './OldLinkRedirect';

/** The redirect at a page with `hash` and `search`, and the fake it replaces the page with. */
async function renderRedirect({ hash = '', search = '' } = {}) {
  const replace = vi.fn<(path: string) => void>();
  const screen = await render(<OldLinkRedirect location={{ hash, search }} replace={replace} />);
  return { screen, replace };
}

describe('OldLinkRedirect', () => {
  it.each([
    ['an old room link', { hash: '#room=split-k3x9' }],
    ['an old room link carrying a receipt', { hash: '#room=split-k3x9&seed=N4Ig' }],
    ['a receipt link', { hash: '#ingest=%7B%7D' }],
    ['a receipt link in the query', { search: '?ingest=%7B%7D' }],
    ['a receipt with no room', { hash: '#seed=N4Ig' }],
  ])('sends %s to the page that says it no longer works', async (_, link) => {
    const { replace } = await renderRedirect(link);

    await vi.waitFor(() => expect(replace).toHaveBeenCalledExactlyOnceWith('/ingest'));
  });

  it.each([
    ['no link', {}],
    ['a hash that names none of an old link’s parts', { hash: '#about' }],
    ['a query that names no receipt', { search: '?ref=menu' }],
  ])('leaves the page as it is for %s, and shows nothing', async (_, link) => {
    const { screen, replace } = await renderRedirect(link);

    expect(screen.container.textContent).toBe('');
    expect(replace).not.toHaveBeenCalled();
  });
});
