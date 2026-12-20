import { expect } from '@playwright/test';
import type { DataTable } from 'playwright-bdd';

import { Then, When } from '../screenplay/fixtures';
import {
  ClaimedProgress,
  EveryonesTotals,
  FixedCardTip,
  OwedLines,
  TotalsFor,
} from '../screenplay/questions';
import { AddCardTip, OpenTipAndRate } from '../screenplay/tasks';

Then(
  '{word} sees that {word} owes {string}',
  async ({ actorCalled }, person: string, owner: string, amount: string) => {
    await expect(actorCalled(person).answer(TotalsFor(owner))).toContainText(amount);
  },
);

When('{word} adds a card tip of {string}', async ({ actorCalled }, person: string, tip: string) => {
  await actorCalled(person).attemptsTo(AddCardTip(tip));
});

Then(
  '{word} sees on opening the tip and exchange rate that the card tip is fixed at {string}',
  async ({ actorCalled }, person: string, tip: string) => {
    const actor = actorCalled(person);
    await actor.attemptsTo(OpenTipAndRate);
    await expect(actor.answer(FixedCardTip)).toHaveText(`Card tip${tip}Already on the receipt`);
  },
);

Then('{word} sees {string} unclaimed', async ({ actorCalled }, person: string, figure: string) => {
  await expect(actorCalled(person).answer(ClaimedProgress)).toHaveAccessibleDescription(
    `${figure} unclaimed`,
  );
});

Then(
  '{word} sees what each person owes:',
  async ({ actorCalled }, person: string, table: DataTable) => {
    await expect(actorCalled(person).answer(EveryonesTotals)).toHaveText(OwedLines(table.hashes()));
  },
);
