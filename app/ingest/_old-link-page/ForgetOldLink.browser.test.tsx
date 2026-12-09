import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import ForgetOldLink from './ForgetOldLink';

/** The page at `/ingest` with `hash` and `search`, and the fake history it replaces its entry in. */
async function renderAt({ hash = '', search = '' } = {}) {
  const history = { replaceState: vi.fn<History['replaceState']>() };
  const screen = await render(
    <ForgetOldLink location={{ pathname: '/ingest', hash, search }} history={history} />,
  );
  return { screen, history };
}

describe('ForgetOldLink', () => {
  it.each([
    ['in its hash', { hash: '#ingest=%7B%22title%22%3A%22Luigi%22%7D' }],
    ['in its ingest query', { search: '?ingest=%7B%7D' }],
  ])("replaces the page's history entry with the bare page, for a receipt %s", async (_, link) => {
    const { screen, history } = await renderAt(link);

    await vi.waitFor(() =>
      expect(history.replaceState).toHaveBeenCalledExactlyOnceWith(null, '', '/ingest'),
    );
    expect(screen.container.textContent).toBe('');
  });

  it('leaves the history alone when the address holds no receipt', async () => {
    const { history } = await renderAt({ search: '?ref=menu' });

    expect(history.replaceState).not.toHaveBeenCalled();
  });
});
