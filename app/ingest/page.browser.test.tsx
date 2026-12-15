import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';

import OldLinkPage from './page';

describe('OldLinkPage', () => {
  it('says the link no longer works, and to ask for a new room link', async () => {
    const screen = await render(<OldLinkPage />);

    await expect
      .element(screen.getByRole('heading', { level: 1 }))
      .toHaveTextContent('This link no longer works');
    await expect
      .element(
        screen.getByText(
          'SplitSmart no longer opens links in this format. Ask whoever sent it for a new room link.',
          { exact: true },
        ),
      )
      .toBeVisible();
  });

  it('links to the home page, which says what SplitSmart is', async () => {
    const screen = await render(<OldLinkPage />);

    await expect
      .element(screen.getByRole('link', { name: 'About SplitSmart' }))
      .toHaveAttribute('href', '/');
  });
});
