// What InviteCard's tests share: the room's link, and the card rendered with it. Its motion tests
// are in InviteCard.motion.browser.test.tsx, and the rest in InviteCard.browser.test.tsx.

import { vi } from 'vitest';
import { render } from 'vitest-browser-react';

import { linkHrefSchema } from '@/utils/schemas/linkHref';

import { InviteCard } from './InviteCard';

/** The room's link. */
export const url = linkHrefSchema.parse('https://split.example/r/trattoria-luigi-7f3k');

/** The card for `url`, and the `onShare` it calls. */
export async function renderCard() {
  const onShare = vi.fn();
  const screen = await render(<InviteCard url={url} onShare={onShare} shortLinkKeeps={8} />);
  return { screen, onShare };
}
