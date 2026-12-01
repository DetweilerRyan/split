import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import AppError from './error';

describe('AppError', () => {
  it('says the app could not load, and what to do, with no technical cause', async () => {
    const screen = await render(<AppError />);

    await expect
      .element(screen.getByRole('main'))
      .toHaveTextContent(
        "SplitSmart couldn't finish loading.Check your connection, then refresh the page.",
      );
  });
});
