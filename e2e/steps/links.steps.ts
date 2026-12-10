import { expect } from '@playwright/test';
import { Then, When } from '../screenplay/fixtures';
import { OldLinkNotice, OlderLinksNotice, StepsToStartARoom } from '../screenplay/questions';
import {
  type OldLink,
  OpenARoomLinkThatNamesNoRoom,
  OpenOldLink,
  OpenTheAppWithoutALink,
} from '../screenplay/tasks';

When('{word} opens SplitSmart without a link', async ({ actorCalled }, person: string) => {
  await actorCalled(person).attemptsTo(OpenTheAppWithoutALink);
});

When('{word} opens a room link that names no room', async ({ actorCalled }, person: string) => {
  await actorCalled(person).attemptsTo(OpenARoomLinkThatNamesNoRoom);
});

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
  '{word} is told older links no longer work, and to ask for a new room link',
  async ({ actorCalled }, person: string) => {
    await expect(actorCalled(person).answer(OlderLinksNotice)).toHaveText(
      'Older SplitSmart links no longer work, so ask whoever sent one for a new room link.',
    );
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
