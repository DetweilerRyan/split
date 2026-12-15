import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';

import { testLocale } from '@/domain/locale/locale.testing';
import { type Amount, amountSchema } from '@/domain/money/amount';
import { currencyCodeSchema, formatMoney, defaultCurrencyCode } from '@/domain/money/currency';
import { parsedFieldGenericSchema } from '@/utils/schemas/parsedFieldGeneric';

import { AmountText } from './AmountText';

const euro = currencyCodeSchema.decode('EUR');

/** An amount as the room reads it from what's stored. */
function stored(value: unknown) {
  return parsedFieldGenericSchema(amountSchema(defaultCurrencyCode)).parse(value);
}

function inEuros(amount: Amount) {
  return formatMoney(amount, euro, testLocale('en-US'));
}

/** Renders the amount read from `value`. */
async function renderAmount(value: unknown) {
  return render(<AmountText amount={stored(value)} format={inEuros} />);
}

describe('AmountText', () => {
  it('writes an amount that decoded as money', async () => {
    const screen = await renderAmount(12.5);
    await expect.element(screen.getByText('€12.50', { exact: true })).toBeVisible();
  });

  it('writes no amount as zero', async () => {
    const screen = await renderAmount(undefined);
    await expect.element(screen.getByText('€0.00', { exact: true })).toBeVisible();
  });

  it("writes an amount that didn't decode as it was written, and says it can't be read", async () => {
    const screen = await renderAmount('12,50');
    const written = screen.getByText(/^12,50/);
    await expect.element(written).toHaveTextContent("12,50 Can't read this amount");
    await expect.element(written.getByText("Can't read this amount")).toBeVisible();
  });
});
