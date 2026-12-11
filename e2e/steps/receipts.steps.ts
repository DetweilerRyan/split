import { expect } from '@playwright/test';
import type { DataTable } from 'playwright-bdd';
import { Given, Then } from '../screenplay/fixtures';
import { RefusalReason } from '../screenplay/questions';
import { cell } from '../screenplay/tables';
import {
  FindNoItems,
  GiveIds,
  ReadDetail,
  ReadLongReceipt,
  ReadReceipt,
  type ReceiptDetail,
} from '../screenplay/tasks';

Given(
  '{word} has read a receipt from {string} for {string} and {string}, totalling {string}:',
  async (
    { actorCalled },
    assistant: string,
    title: string,
    first: string,
    second: string,
    total: string,
    table: DataTable,
  ) => {
    await actorCalled(assistant).attemptsTo(
      ReadReceipt({ title, people: [first, second], total, items: table.hashes() }),
    );
  },
);

Given(
  '{word} has read a receipt from {string} for {string} and {string}, adding {string} tax and {string} service charge:',
  async (
    { actorCalled },
    assistant: string,
    title: string,
    first: string,
    second: string,
    tax: string,
    serviceCharge: string,
    table: DataTable,
  ) => {
    // The receipt's total is what its items, tax and service charge add up to.
    const items = table.hashes();
    const total = [...items.map((row) => cell(row, 'price', 'items')), tax, serviceCharge]
      .reduce((sum, amount) => sum + Number(amount), 0)
      .toFixed(2);
    await actorCalled(assistant).attemptsTo(
      ReadReceipt({ title, people: [first, second], total, items }),
      ReadDetail('tax', tax),
      ReadDetail('service charge', serviceCharge),
    );
  },
);

Given(
  '{word} has read a receipt with {int} items for {string} and {string}',
  async ({ actorCalled }, assistant: string, count: number, first: string, second: string) => {
    await actorCalled(assistant).attemptsTo(ReadLongReceipt(count, [first, second]));
  },
);

Given(
  '{word} read the {detail} on the receipt as {string}',
  async ({ actorCalled }, assistant: string, detail: ReceiptDetail, printed: string) => {
    await actorCalled(assistant).attemptsTo(ReadDetail(detail, printed));
  },
);

Given('{word} found no items on the receipt', async ({ actorCalled }, assistant: string) => {
  await actorCalled(assistant).attemptsTo(FindNoItems);
});

Given(
  '{word} gave the items these ids:',
  async ({ actorCalled }, assistant: string, table: DataTable) => {
    await actorCalled(assistant).attemptsTo(GiveIds(table.hashes()));
  },
);

Then(
  '{word} is told the receipt is invalid because {string}',
  ({ actorCalled }, assistant: string, reason: string) => {
    expect(actorCalled(assistant).answer(RefusalReason)).toContain(reason);
  },
);
