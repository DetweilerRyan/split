import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';

import AppError, { AppErrorScreen } from './error';

/** An error as the browser gets one the server threw: Next.js's generic message and a digest. */
function serverError(digest: string): Error {
  return Object.assign(new Error('An error occurred in the Server Components render.'), { digest });
}

describe('AppError', () => {
  it('says the app could not load, and what to do, with no technical cause', async () => {
    const screen = await render(<AppError error={serverError('2913467')} />);

    await expect
      .element(screen.getByRole('main'))
      .toHaveTextContent(
        "SplitSmart couldn't finish loading.Check your connection, then refresh the page.",
      );
  });
});

describe('AppErrorScreen', () => {
  it("logs a server error's digest, so its server log line can be found", async () => {
    const log = { error: vi.fn() };

    await render(<AppErrorScreen error={serverError('2913467')} log={log} />);

    expect(log.error).toHaveBeenCalledExactlyOnceWith(
      'The server failed. Its log line for this error has the digest "2913467".',
    );
  });

  it('logs nothing for an error the browser threw, which has no digest', async () => {
    const log = { error: vi.fn() };

    await render(<AppErrorScreen error={new Error('Loading chunk 7 failed.')} log={log} />);

    expect(log.error).not.toHaveBeenCalled();
  });

  it('shows the same words whatever the error, never its message', async () => {
    const screen = await render(
      <AppErrorScreen error={new Error('Loading chunk 7 failed.')} log={{ error: vi.fn() }} />,
    );

    await expect.element(screen.getByText('Loading chunk 7 failed.')).not.toBeInTheDocument();
    await expect
      .element(screen.getByRole('main'))
      .toHaveTextContent(
        "SplitSmart couldn't finish loading.Check your connection, then refresh the page.",
      );
  });
});
