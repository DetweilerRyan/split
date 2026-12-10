import { expect } from '@playwright/test';
import type { DataTable } from 'playwright-bdd';
import { assertNoBarriers } from '../screenplay/accessibility';
import { Given, Then, When } from '../screenplay/fixtures';
import {
  BarriersOnScreen,
  ItemRow,
  OldLinkNotice,
  OpenRoomId,
  OlderLinksNotice,
  PaidAt,
  ReceiptDetails,
  ReceiptTitle,
  RoomFullNotice,
  StepsToStartARoom,
  ToolCallFailed,
  ToolResultText,
  TotalMismatchNotice,
  TotalsFor,
} from '../screenplay/questions';
import {
  Claim,
  CreateReceiptRoom,
  isRoomWindow,
  JoinFullRoomOf,
  JoinRoomOf,
  OpenARoomLinkThatNamesNoRoom,
  OpenOldLink,
  OpenReceiptDetails,
  OpenRoomLinkFrom,
  OpenTheAppWithoutALink,
  OpenWindow,
  RemoveItem,
} from '../screenplay/tasks';

Given(
  '{word} has read a receipt from {string} for {string} and {string}, totalling {string}:',
  (
    { actorCalled },
    assistant: string,
    title: string,
    first: string,
    second: string,
    total: string,
    table: DataTable,
  ) => {
    actorCalled(assistant).remember('receipt', {
      title,
      total: Number(total),
      cardTipEur: 0,
      cashTipEur: 0,
      bankUsd: 0,
      roster: [first, second],
      items: table.hashes().map(({ item, price }, index) => {
        if (item === undefined || price === undefined) {
          throw new Error('The receipt table needs an "item" and a "price" column.');
        }
        return { id: `item-${index}`, name: item, en: item, eur: Number(price) };
      }),
    });
  },
);

Given(
  '{word} gave {string} the same id as {string}',
  ({ actorCalled }, assistant: string, copy: string, original: string) => {
    const actor = actorCalled(assistant);
    const receipt = actor.recall('receipt');
    const id = receipt.items.find((item) => item.name === original)?.id;
    if (id === undefined) throw new Error(`The receipt has no "${original}".`);
    actor.remember('receipt', {
      ...receipt,
      items: receipt.items.map((item) => (item.name === copy ? { ...item, id } : item)),
    });
  },
);

Given(
  /^(\w+) (?:gave|gives) "([^"]*)" the id "([^"]*)"$/,
  ({ actorCalled }, assistant: string, name: string, id: string) => {
    const actor = actorCalled(assistant);
    const receipt = actor.recall('receipt');
    if (!receipt.items.some((item) => item.name === name)) {
      throw new Error(`The receipt has no "${name}".`);
    }
    actor.remember('receipt', {
      ...receipt,
      items: receipt.items.map((item) => (item.name === name ? { ...item, id } : item)),
    });
  },
);

Given('{word} found no items on the receipt', ({ actorCalled }, assistant: string) => {
  const actor = actorCalled(assistant);
  actor.remember('receipt', { ...actor.recall('receipt'), items: [] });
});

Given(
  '{word} read that the receipt was paid at {string}',
  ({ actorCalled }, assistant: string, purchasedAt: string) => {
    const actor = actorCalled(assistant);
    actor.remember('receipt', { ...actor.recall('receipt'), purchasedAt });
  },
);

Given(
  "{word} read the receipt's total as {string}",
  ({ actorCalled }, assistant: string, total: string) => {
    const actor = actorCalled(assistant);
    actor.remember('receipt', { ...actor.recall('receipt'), total: Number(total) });
  },
);

Given(
  '{word} read the website as {string}',
  ({ actorCalled }, assistant: string, website: string) => {
    const actor = actorCalled(assistant);
    actor.remember('receipt', { ...actor.recall('receipt'), website });
  },
);

When(
  /^(\w+) (?:creates|has created) a receipt room$/,
  async ({ actorCalled }, assistant: string) => {
    await actorCalled(assistant).attemptsTo(CreateReceiptRoom);
  },
);

When(
  /^(\w+) (?:opens|has opened) the room link (\w+) was given$/,
  async ({ actorCalled }, person: string, assistant: string) => {
    await actorCalled(person).attemptsTo(OpenRoomLinkFrom(actorCalled(assistant)));
  },
);

When('{word} opens SplitSmart without a link', async ({ actorCalled }, person: string) => {
  await actorCalled(person).attemptsTo(OpenTheAppWithoutALink);
});

When('{word} opens a room link that names no room', async ({ actorCalled }, person: string) => {
  await actorCalled(person).attemptsTo(OpenARoomLinkThatNamesNoRoom);
});

When(/^(\w+) opens an old (.+)$/, async ({ actorCalled }, person: string, link: string) => {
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

Given("{word} has joined {word}'s room", async ({ actorCalled }, person: string, host: string) => {
  await actorCalled(person).attemptsTo(JoinRoomOf(actorCalled(host)));
});

When(
  "{word} opens {word}'s room while it's full",
  async ({ actorCalled }, person: string, host: string) => {
    await actorCalled(person).attemptsTo(JoinFullRoomOf(actorCalled(host)));
  },
);

Then(
  '{word} is told the room is full, and to try again when someone leaves',
  async ({ actorCalled }, person: string) => {
    await expect(actorCalled(person).answer(RoomFullNotice)).toHaveText(
      'Up to 10 phones can be in a room at once. Open the room link again when someone leaves.',
    );
  },
);

When('{word} claims {string}', async ({ actorCalled }, person: string, item: string) => {
  await actorCalled(person).attemptsTo(Claim(item));
});

When(
  '{word} removes {string} from the receipt',
  async ({ actorCalled }, person: string, item: string) => {
    await actorCalled(person).attemptsTo(RemoveItem(item));
  },
);

When(/^(\w+) opens the (.+) window$/, async ({ actorCalled }, person: string, window: string) => {
  if (!isRoomWindow(window)) {
    throw new Error(
      `The room has no "${window}" window. Use share, restaurant details or who's at the table, ` +
        'or add the window to RoomWindow in e2e/screenplay/tasks.ts.',
    );
  }
  await actorCalled(person).attemptsTo(OpenWindow(window));
});

Then(
  '{word} finds no accessibility barriers on the screen',
  async ({ actorCalled }, person: string) => {
    assertNoBarriers(`What ${person} sees`, await actorCalled(person).answer(BarriersOnScreen));
  },
);

Then(
  '{word} sees the receipt titled {string}',
  async ({ actorCalled }, person: string, title: string) => {
    await expect(actorCalled(person).answer(ReceiptTitle(title))).toBeVisible();
  },
);

Then(
  '{word} sees {string} priced at {string} and unclaimed',
  async ({ actorCalled }, person: string, item: string, price: string) => {
    const row = actorCalled(person).answer(ItemRow(item));
    await expect(row).toContainText(price);
    await expect(row).toContainText('Unclaimed');
  },
);

Then(
  '{word} sees {string} claimed by one person',
  async ({ actorCalled }, person: string, item: string) => {
    await expect(actorCalled(person).answer(ItemRow(item))).toContainText('Solo');
  },
);

Then(
  '{word} sees {string} split at {string}',
  async ({ actorCalled }, person: string, item: string, share: string) => {
    await expect(actorCalled(person).answer(ItemRow(item))).toContainText(share);
  },
);

Then(
  '{word} sees the items add up to {string}, not the receipt total of {string}',
  async ({ actorCalled }, person: string, items: string, total: string) => {
    await expect(actorCalled(person).answer(TotalMismatchNotice)).toHaveText(
      `Items add up to ${items}; receipt total is ${total}.`,
    );
  },
);

Then(
  '{word} sees that {word} owes {string}',
  async ({ actorCalled }, person: string, owner: string, amount: string) => {
    await expect(actorCalled(person).answer(TotalsFor(owner))).toContainText(amount);
  },
);

Then(
  '{word} is told the receipt is invalid because {string}',
  ({ actorCalled }, assistant: string, reason: string) => {
    const actor = actorCalled(assistant);
    expect(actor.answer(ToolCallFailed(actor))).toBe(true);
    expect(actor.answer(ToolResultText(actor))).toContain(reason);
  },
);

Then(
  '{word} sees the receipt was paid on {string}',
  async ({ actorCalled }, person: string, when: string) => {
    await expect(actorCalled(person).answer(PaidAt)).toHaveText(when);
  },
);

When("{word} opens the receipt's details", async ({ actorCalled }, person: string) => {
  await actorCalled(person).attemptsTo(OpenReceiptDetails);
});

Then(
  "{word} sees the open room's id in the details of {string}",
  async ({ actorCalled }, person: string, title: string) => {
    const actor = actorCalled(person);
    await expect(actor.answer(ReceiptDetails(title))).toContainText(
      `room: ${actor.answer(OpenRoomId)}`,
    );
  },
);
