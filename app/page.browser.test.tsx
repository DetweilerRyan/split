import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import HomePage from './page';

describe('HomePage', () => {
  it('says what SplitSmart is, and how to start a room through an assistant', async () => {
    const screen = await render(<HomePage />);

    await expect.element(screen.getByRole('heading', { level: 1 })).toHaveTextContent('SplitSmart');
    await expect
      .element(screen.getByRole('heading', { level: 2 }))
      .toHaveTextContent('Start a room');
    await expect
      .element(screen.getByRole('listitem').first())
      .toHaveTextContent(
        'Connect your AI assistant to the SplitSmart MCP server at http://localhost:3000/api/mcp.',
      );
    expect(
      screen
        .getByRole('listitem')
        .all()
        .slice(1)
        .map((item) => item.element().textContent),
    ).toStrictEqual([
      'Send it a photo of the receipt.',
      'Share the room link it gives you with the table.',
    ]);
  });

  it('says older links no longer work, and to ask for a new room link', async () => {
    const screen = await render(<HomePage />);

    await expect
      .element(
        screen.getByText(
          'Older SplitSmart links no longer work, so ask whoever sent one for a new room link.',
          { exact: true },
        ),
      )
      .toBeVisible();
  });
});
