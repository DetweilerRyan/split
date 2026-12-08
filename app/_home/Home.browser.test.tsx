import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import Home from './Home';

/** The home page at `origin`, with `hash` and `search`, and the fake it replaces the page with. */
async function renderHome({ hash = '', search = '' } = {}) {
  const replace = vi.fn<(path: string) => void>();
  const location = { origin: 'https://split.example', hash, search };
  const screen = await render(<Home location={location} replace={replace} />);
  return { screen, replace };
}

describe('Home', () => {
  it('says what SplitSmart is, and how to start a room through an assistant', async () => {
    const { screen, replace } = await renderHome();

    await expect.element(screen.getByRole('heading', { level: 1 })).toHaveTextContent('SplitSmart');
    await expect
      .element(screen.getByRole('heading', { level: 2 }))
      .toHaveTextContent('Start a room');
    expect(
      screen
        .getByRole('listitem')
        .all()
        .map((item) => item.element().textContent),
    ).toStrictEqual([
      'Connect your AI assistant to the SplitSmart MCP server at https://split.example/api/mcp.',
      'Send it a photo of the receipt.',
      'Share the room link it gives you with the table.',
    ]);
    expect(replace).not.toHaveBeenCalled();
  });

  it.each([
    ['an old room link', { hash: '#room=split-k3x9' }],
    ['an old room link carrying a receipt', { hash: '#room=split-k3x9&seed=N4Ig' }],
    ['a receipt link', { hash: '#ingest=%7B%7D' }],
    ['a receipt link in the query', { search: '?ingest=%7B%7D' }],
    ['a receipt with no room', { hash: '#seed=N4Ig' }],
  ])('sends %s to the page that says it no longer works', async (_, link) => {
    const { screen, replace } = await renderHome(link);

    await vi.waitFor(() => expect(replace).toHaveBeenCalledExactlyOnceWith('/ingest'));
    await expect.element(screen.getByRole('main')).toHaveTextContent('Opening…');
  });

  it.each([
    ['a hash that names none of an old link’s parts', { hash: '#about' }],
    ['a query that names no receipt', { search: '?ref=menu' }],
  ])('shows the home page for %s', async (_, link) => {
    const { screen, replace } = await renderHome(link);

    await expect.element(screen.getByRole('heading', { level: 1 })).toHaveTextContent('SplitSmart');
    expect(replace).not.toHaveBeenCalled();
  });
});
