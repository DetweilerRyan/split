import { expect } from '@playwright/test';
import type { DataTable } from 'playwright-bdd';
import { Then } from '../screenplay/fixtures';
import { cell } from '../screenplay/tables';
import { ClaimedProgress, TotalMismatchNotice, TotalsFor } from '../screenplay/questions';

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

Then('{word} sees {string} unclaimed', async ({ actorCalled }, person: string, figure: string) => {
  await expect(actorCalled(person).answer(ClaimedProgress)).toHaveAccessibleDescription(
    `${figure} unclaimed`,
  );
});

Then(
  '{word} sees what each person owes:',
  async ({ actorCalled }, person: string, table: DataTable) => {
    const viewer = actorCalled(person);
    for (const row of table.hashes()) {
      await expect(viewer.answer(TotalsFor(cell(row, 'person', 'owes')))).toContainText(
        cell(row, 'owes', 'owes'),
      );
    }
  },
);
