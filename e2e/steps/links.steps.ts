import { expect } from '@playwright/test';

import { Then, When } from '../screenplay/fixtures';
import {
  BrokenRoomLinkNotice,
  BrowserTab,
  LinkStatus,
  OldLinkNotice,
  StepsToStartARoom,
} from '../screenplay/questions';
import {
  CheckRoomLink,
  type LinkChange,
  type OldLink,
  OpenBrokenRoomLinkFrom,
  OpenOldLink,
  OpenTheAppWithoutALink,
} from '../screenplay/tasks';

When('{word} opens SplitSmart without a link', async ({ actorCalled }, person: string) => {
  await actorCalled(person).attemptsTo(OpenTheAppWithoutALink);
});

When(
  '{word} opens the room link {word} was given, {link change}',
  async ({ actorCalled }, person: string, assistant: string, change: LinkChange) => {
    await actorCalled(person).attemptsTo(OpenBrokenRoomLinkFrom(actorCalled(assistant), change));
  },
);

When('{word} opens an old {old link}', async ({ actorCalled }, person: string, link: OldLink) => {
  await actorCalled(person).attemptsTo(OpenOldLink(link));
});

Then(
  '{word} is told to have an assistant start a room from the receipt',
  async ({ actorCalled }, person: string) => {
    await expect(actorCalled(person).answer(StepsToStartARoom)).toHaveText([
      // A local build's address, as the end-to-end tests build the app with no Vercel host.
      'Connect your AI assistant to the SplitSmart MCP server at http://localhost:3000/api/mcp.',
      'Send it a photo of the receipt.',
      'Share the room link it gives you with the table.',
    ]);
  },
);

Then(
  '{word} is told the link no longer works, and to ask for a new room link',
  async ({ actorCalled }, person: string) => {
    await expect(actorCalled(person).answer(OldLinkNotice)).toContainText(
      'SplitSmart no longer opens links in this format. Ask whoever sent it for a new room link.',
    );
  },
);

Then(
  '{word} is told the link looks incomplete or mistyped, and to ask whoever sent it to copy it again',
  async ({ actorCalled }, person: string) => {
    await expect(actorCalled(person).answer(BrokenRoomLinkNotice)).toHaveText(
      'It looks incomplete or mistyped. Ask whoever sent it to copy it again.',
    );
  },
);

When('{word} checks the room link it was given', async ({ actorCalled }, assistant: string) => {
  await actorCalled(assistant).attemptsTo(CheckRoomLink(null));
});

When(
  '{word} checks the room link it was given, {link change}',
  async ({ actorCalled }, assistant: string, change: LinkChange) => {
    await actorCalled(assistant).attemptsTo(CheckRoomLink(change));
  },
);

Then('{word} finds a page at the link', ({ actorCalled }, assistant: string) => {
  expect(actorCalled(assistant).answer(LinkStatus)).toBe(200);
});

Then("{word} is told there's no page at the link", ({ actorCalled }, assistant: string) => {
  expect(actorCalled(assistant).answer(LinkStatus)).toBe(404);
});

Then("{word}'s tab is titled {string}", async ({ actorCalled }, person: string, title: string) => {
  await expect(actorCalled(person).answer(BrowserTab)).toHaveTitle(title);
});
