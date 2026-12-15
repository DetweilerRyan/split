import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';

import { BrokenRoomLink } from './BrokenRoomLink';

describe('BrokenRoomLink', () => {
  it('says the room link looks incomplete or mistyped, and to ask for it to be copied again', async () => {
    const screen = await render(<BrokenRoomLink />);
    const notice = screen.getByRole('region', { name: "This room link doesn't work" });

    await expect
      .element(notice.getByRole('heading', { level: 1 }))
      .toHaveTextContent("This room link doesn't work");
    await expect
      .element(notice.getByRole('paragraph'))
      .toHaveTextContent('It looks incomplete or mistyped. Ask whoever sent it to copy it again.');
  });

  it('links to the home page, which says what SplitSmart is', async () => {
    const screen = await render(<BrokenRoomLink />);

    await expect
      .element(screen.getByRole('link', { name: 'About SplitSmart' }))
      .toHaveAttribute('href', '/');
  });
});
