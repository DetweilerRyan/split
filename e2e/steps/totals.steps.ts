import { expect } from '@playwright/test';
import { Then } from '../screenplay/fixtures';
import { TotalMismatchNotice, TotalsFor } from '../screenplay/questions';

Then(
  '{word} sees that {word} owes {string}',
  async ({ actorCalled }, person: string, owner: string, amount: string) => {
    await expect(actorCalled(person).answer(TotalsFor(owner))).toContainText(amount);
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
