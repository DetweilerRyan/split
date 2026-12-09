import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { type CurrencyCode, currencyCodeSchema } from '@/domain/money/currency';
import {
  DecimalInput,
  commitTyped,
  type FieldCommit,
  exampleDecimal,
  refusalMessage,
  unreadableNumberMessage,
} from './DecimalInput';
import { fakePageHide } from './pageHide.testing';

const message = 'Type a number, such as 12.50.';

/** Renders the field showing `value`, with a commit that writes the text or refuses it as `commits` says. */
async function renderInput(
  value: number | '',
  commits: (text: string) => FieldCommit = () => 'accepted',
) {
  const onCommit = vi.fn<(text: string) => FieldCommit>(commits);
  const screen = await render(
    <DecimalInput
      locale="en-US"
      currency={null}
      aria-label="Tip"
      value={value}
      onCommit={onCommit}
    />,
    { wrapper: pageHide.wrapper },
  );
  const field = screen.getByRole('textbox', { name: 'Tip' });
  return { screen, field, onCommit };
}

// The page's hiding, faked so a test can hide the page. createPageHide's own test covers which
// events hide it.
const pageHide = fakePageHide();

/** Hides the page, as switching apps on a phone or closing the tab does. */
function hidePage() {
  pageHide.hidePage();
}

describe('DecimalInput', () => {
  it('shows the stored value, with the decimal keyboard', async () => {
    const { field } = await renderInput(12.5);
    await expect.element(field).toHaveValue('12.5');
    await expect.element(field).toHaveAttribute('inputmode', 'decimal');
  });

  it('shows nothing when there is no stored value', async () => {
    const { field } = await renderInput('');
    await expect.element(field).toHaveValue('');
  });

  it('commits what you typed when you leave the field, and not before', async () => {
    const { field, onCommit } = await renderInput(4);
    await userEvent.fill(field, '12,50');
    expect(onCommit).not.toHaveBeenCalled();
    await userEvent.tab();
    expect(onCommit).toHaveBeenCalledExactlyOnceWith('12,50');
  });

  it('keeps text the commit refuses, marks it invalid, and says to type a number', async () => {
    const { screen, field } = await renderInput(4, () => 'notANumber');
    await userEvent.fill(field, 'four');
    await userEvent.tab();
    await expect.element(field).toHaveValue('four');
    await expect.element(field).toHaveAttribute('aria-invalid', 'true');
    await expect.element(field).toHaveAccessibleDescription(message);
    await expect.element(screen.getByText(message)).toBeVisible();
  });

  it('keeps a number the commit refuses as a negative tip, and says a tip cannot be negative', async () => {
    const message = "Type a tip of 0 or more; a tip can't be negative.";
    const { screen, field } = await renderInput(4, () => 'negativeTip');
    await userEvent.fill(field, '-5');
    await userEvent.tab();
    await expect.element(field).toHaveValue('-5');
    await expect.element(field).toHaveAttribute('aria-invalid', 'true');
    await expect.element(field).toHaveAccessibleDescription(message);
    await expect.element(screen.getByText(message)).toBeVisible();
  });

  it.each([
    [
      { pastLimit: 'amount', limit: 100_000_000_000 },
      'Type an amount between -100 billion and 100 billion.',
    ],
    [{ pastLimit: 'tip', limit: 100_000_000_000 }, 'Type a tip between 0 and 100 billion.'],
    [{ pastLimit: 'rate', limit: 1_000_000_000 }, 'Type a rate of at most 1 billion.'],
  ] as const)(
    'keeps a number the commit refuses as past the limit, %j, and names the limit',
    async (refusal, limit) => {
      const { screen, field } = await renderInput(4, () => refusal);
      await userEvent.fill(field, '2000000000');
      await userEvent.tab();
      await expect.element(field).toHaveValue('2000000000');
      await expect.element(field).toHaveAttribute('aria-invalid', 'true');
      await expect.element(field).toHaveAccessibleDescription(limit);
      await expect.element(screen.getByText(limit)).toBeVisible();
    },
  );

  it('says nothing is wrong until a commit is refused', async () => {
    const { screen, field } = await renderInput(4);
    await userEvent.fill(field, '5');
    await userEvent.tab();
    await expect.element(field).not.toHaveAttribute('aria-invalid');
    await expect.element(screen.getByText(message)).not.toBeInTheDocument();
  });

  it('keeps the description it is given beside the error', async () => {
    const screen = await render(
      <>
        <span id="note">12,50 Can&apos;t read this amount</span>
        <DecimalInput
          locale="en-US"
          currency={null}
          aria-label="Tip"
          aria-describedby="note"
          value=""
          onCommit={() => 'notANumber'}
        />
      </>,
      { wrapper: pageHide.wrapper },
    );
    const field = screen.getByRole('textbox', { name: 'Tip' });
    await expect.element(field).toHaveAccessibleDescription("12,50 Can't read this amount");
    await userEvent.fill(field, 'x');
    await userEvent.tab();
    await expect
      .element(field)
      .toHaveAccessibleDescription(`12,50 Can't read this amount ${message}`);
  });

  it('shows a new stored value when it changes, replacing what you typed', async () => {
    const { screen, field } = await renderInput(4);
    await userEvent.fill(field, '5');
    await screen.rerender(
      <DecimalInput
        locale="en-US"
        currency={null}
        aria-label="Tip"
        value={7.25}
        onCommit={() => 'accepted'}
      />,
    );
    await expect.element(field).toHaveValue('7.25');
  });

  it('keeps focus in the field when a new stored value arrives while you are in it', async () => {
    const { screen, field } = await renderInput(4);
    await userEvent.fill(field, '5');
    await screen.rerender(
      <DecimalInput
        locale="en-US"
        currency={null}
        aria-label="Tip"
        value={7.25}
        onCommit={() => 'accepted'}
      />,
    );
    await expect.element(field).toHaveValue('7.25');
    await expect.element(field).toHaveFocus();
    expect(document.activeElement).toBe(field.element());
  });

  it('commits nothing when you leave the field with its text unchanged', async () => {
    const { field, onCommit } = await renderInput(4);
    await userEvent.click(field);
    await userEvent.tab();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('commits nothing when you leave a blank field blank', async () => {
    const { field, onCommit } = await renderInput('');
    await userEvent.click(field);
    await userEvent.tab();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('commits nothing when you type the stored value back before leaving', async () => {
    const { field, onCommit } = await renderInput(4);
    await userEvent.fill(field, '5');
    await userEvent.fill(field, '4');
    await userEvent.tab();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('clears the error when you type the stored value back and leave', async () => {
    const { screen, field } = await renderInput(4, (text) =>
      text === 'four' ? 'notANumber' : 'accepted',
    );
    await userEvent.fill(field, 'four');
    await userEvent.tab();
    await userEvent.fill(field, '4');
    await userEvent.tab();
    await expect.element(field).not.toHaveAttribute('aria-invalid');
    await expect.element(screen.getByText(message)).not.toBeInTheDocument();
  });

  it('clears the error when the stored value changes', async () => {
    const { screen, field } = await renderInput(4, () => 'notANumber');
    await userEvent.fill(field, 'four');
    await userEvent.tab();
    await expect.element(field).toHaveAttribute('aria-invalid', 'true');
    await screen.rerender(
      <DecimalInput
        locale="en-US"
        currency={null}
        aria-label="Tip"
        value={7.25}
        onCommit={() => 'notANumber'}
      />,
    );
    await expect.element(field).toHaveValue('7.25');
    await expect.element(field).not.toHaveAttribute('aria-invalid');
    await expect.element(screen.getByText(message)).not.toBeInTheDocument();
  });

  it('commits what you typed when you press Enter', async () => {
    const { field, onCommit } = await renderInput(4);
    await userEvent.fill(field, '5');
    await userEvent.keyboard('{Enter}');
    expect(onCommit).toHaveBeenCalledExactlyOnceWith('5');
    await expect.element(field).toHaveFocus();
  });

  it('commits what you typed when the page is hidden, though the field keeps focus', async () => {
    const { field, onCommit } = await renderInput(4);
    await userEvent.fill(field, '5');
    hidePage();
    expect(onCommit).toHaveBeenCalledExactlyOnceWith('5');
  });

  it('stops listening for the page being hidden once it is gone', async () => {
    const { screen } = await renderInput(4);
    await screen.unmount();
    expect(pageHide.listeners.size).toBe(0);
  });

  it('commits nothing when the page is hidden with the text unchanged', async () => {
    const { field, onCommit } = await renderInput(4);
    await userEvent.click(field);
    hidePage();
    expect(onCommit).not.toHaveBeenCalled();
  });
});

describe('DecimalInput with a currency', () => {
  const eur = currencyCodeSchema.decode('EUR');
  const jpy = currencyCodeSchema.decode('JPY');
  const kwd = currencyCodeSchema.decode('KWD');
  const rsd = currencyCodeSchema.decode('RSD');
  const huf = currencyCodeSchema.decode('HUF');

  /** Renders a price field in `currency`, showing `value`. */
  async function renderPrice(value: number | '', currency: CurrencyCode) {
    const onCommit = vi.fn<(text: string) => FieldCommit>(() => 'accepted');
    const screen = await render(
      <DecimalInput
        locale="en-US"
        aria-label="Price"
        value={value}
        currency={currency}
        onCommit={onCommit}
      />,
      { wrapper: pageHide.wrapper },
    );
    const field = screen.getByRole('textbox', { name: 'Price' });
    return { screen, field, onCommit };
  }

  it.each([
    ['a euro amount with its two decimals', 12.5, eur, '12.50'],
    ['a whole euro amount with its two decimals', 12, eur, '12.00'],
    ['a yen amount with none', 1250, jpy, '1250'],
    ['a dinar amount with its three decimals', 1.5, kwd, '1.500'],
    // Chromium's Intl gives RSD and HUF 0 decimals; ISO 4217 gives them 2 (#258).
    ['a Serbian dinar amount with its two decimals', 1250, rsd, '1250.00'],
    ['a forint amount with its two decimals', 1250.5, huf, '1250.50'],
    ['an amount with more decimals than its currency, unrounded', 12.345, eur, '12.345'],
    ['a large amount without grouping', 1234567.5, eur, '1234567.50'],
    ['a negative amount', -3.5, eur, '-3.50'],
  ])('shows %s', async (_case, value, currency, text) => {
    const { field } = await renderPrice(value, currency);
    await expect.element(field).toHaveValue(text);
  });

  it('commits nothing when you leave the field with its text unchanged', async () => {
    const { field, onCommit } = await renderPrice(12.5, eur);
    await userEvent.click(field);
    await userEvent.tab();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("shows a new stored value with its currency's decimals", async () => {
    const { screen, field } = await renderPrice(4, eur);
    await screen.rerender(
      <DecimalInput
        locale="en-US"
        aria-label="Price"
        value={7.5}
        currency={eur}
        onCommit={() => 'accepted'}
      />,
    );
    await expect.element(field).toHaveValue('7.50');
  });

  it('keeps what you typed, and its error, when the currency changes', async () => {
    const onCommit = vi.fn<(text: string) => FieldCommit>(() => 'notANumber');
    const screen = await render(
      <DecimalInput
        locale="en-US"
        aria-label="Price"
        value={1250}
        currency={eur}
        onCommit={onCommit}
      />,
      { wrapper: pageHide.wrapper },
    );
    const field = screen.getByRole('textbox', { name: 'Price' });
    await userEvent.fill(field, 'twelve');
    await userEvent.tab();
    await screen.rerender(
      <DecimalInput
        locale="en-US"
        aria-label="Price"
        value={1250}
        currency={jpy}
        onCommit={onCommit}
      />,
    );
    await expect.element(field).toHaveValue('twelve');
    await expect.element(field).toHaveAttribute('aria-invalid', 'true');
  });

  it('shows the amount afresh when its currency changes', async () => {
    const { screen, field } = await renderPrice(1250, eur);
    await expect.element(field).toHaveValue('1250.00');
    await screen.rerender(
      <DecimalInput
        locale="en-US"
        aria-label="Price"
        value={1250}
        currency={jpy}
        onCommit={() => 'accepted'}
      />,
    );
    await expect.element(field).toHaveValue('1250');
  });
});

describe('DecimalInput in a locale', () => {
  it('shows the stored value with the decimal comma of the locale it is given', async () => {
    const screen = await render(
      <DecimalInput
        locale="de-DE"
        aria-label="Price"
        value={12.5}
        currency={currencyCodeSchema.decode('EUR')}
        onCommit={() => 'accepted'}
      />,
      { wrapper: pageHide.wrapper },
    );
    await expect.element(screen.getByRole('textbox', { name: 'Price' })).toHaveValue('12,50');
  });

  it('says to type a number, with the example in the locale it is given', async () => {
    const screen = await render(
      <DecimalInput
        locale="de-DE"
        aria-label="Tip"
        currency={null}
        value=""
        onCommit={() => 'notANumber'}
      />,
      { wrapper: pageHide.wrapper },
    );
    await userEvent.fill(screen.getByRole('textbox', { name: 'Tip' }), 'four');
    await userEvent.tab();
    await expect.element(screen.getByText('Type a number, such as 12,50.')).toBeVisible();
  });
});

describe('exampleDecimal', () => {
  it.each([
    ['en-US', '12.50'],
    ['de-DE', '12,50'],
    ['fr-FR', '12,50'],
  ])('writes the example in %s as %s', (locale, example) => {
    expect(exampleDecimal(locale)).toBe(example);
  });

  it('writes the example in Latin digits in a locale whose own digits differ', () => {
    expect(exampleDecimal('ar-EG')).toBe('12.50');
  });
});

describe('refusalMessage', () => {
  it('asks for a number, with the example in the locale given, when the text is none', () => {
    expect(refusalMessage('notANumber', 'de-DE')).toBe('Type a number, such as 12,50.');
  });

  it.each([
    [10_000_000_000_000, 'Type an amount between -10 trillion and 10 trillion.'],
    [100_000_000_000, 'Type an amount between -100 billion and 100 billion.'],
    [10_000_000_000, 'Type an amount between -10 billion and 10 billion.'],
    [1_000_000_000, 'Type an amount between -1 billion and 1 billion.'],
  ])('names the amount limit, %d, both ways, in words, for an amount past it', (limit, message) => {
    expect(refusalMessage({ pastLimit: 'amount', limit }, 'en-US')).toBe(message);
  });

  it('names the rate limit, in words, for a rate past it', () => {
    expect(refusalMessage({ pastLimit: 'rate', limit: 1_000_000_000 }, 'en-US')).toBe(
      'Type a rate of at most 1 billion.',
    );
  });

  it.each([
    [10_000_000_000_000, 'Type a tip between 0 and 10 trillion.'],
    [100_000_000_000, 'Type a tip between 0 and 100 billion.'],
  ])('names the tip limit, %d, from 0, in words, for a tip past it', (limit, message) => {
    expect(refusalMessage({ pastLimit: 'tip', limit }, 'en-US')).toBe(message);
  });

  it('says a tip below 0 cannot be negative', () => {
    expect(refusalMessage('negativeTip', 'en-US')).toBe(
      "Type a tip of 0 or more; a tip can't be negative.",
    );
  });
});

describe('commitTyped', () => {
  it('writes a valid value and says it is accepted', () => {
    const write = vi.fn<(value: number | null) => void>();
    expect(commitTyped({ kind: 'valid', value: 5 }, 'amount', write)).toBe('accepted');
    expect(write).toHaveBeenCalledExactlyOnceWith(5);
  });

  it('writes null for a blank field and says it is accepted', () => {
    const write = vi.fn<(value: number | null) => void>();
    expect(commitTyped({ kind: 'empty' }, 'amount', write)).toBe('accepted');
    expect(write).toHaveBeenCalledExactlyOnceWith(null);
  });

  it('writes nothing for text that is no number, and says so', () => {
    const write = vi.fn<(value: number | null) => void>();
    expect(commitTyped({ kind: 'invalid', raw: 'four' }, 'rate', write)).toBe('notANumber');
    expect(write).not.toHaveBeenCalled();
  });

  it.each(['amount', 'tip', 'rate'] as const)(
    'writes nothing for a number past the limit, and refuses it as past the %s limit, naming it',
    (pastLimit) => {
      const write = vi.fn<(value: number | null) => void>();
      const typed = { kind: 'pastLimit', raw: '2000000000', limit: 1_000_000_000 } as const;
      expect(commitTyped(typed, pastLimit, write)).toStrictEqual({
        pastLimit,
        limit: 1_000_000_000,
      });
      expect(write).not.toHaveBeenCalled();
    },
  );
});

describe('unreadableNumberMessage', () => {
  it('asks for a number, with the example in the locale given', () => {
    expect(unreadableNumberMessage('de-DE')).toBe('Type a number, such as 12,50.');
  });

  it("passes an input's own props through, such as its name and maximum length", async () => {
    const screen = await render(
      <DecimalInput
        locale="en-US"
        currency={null}
        aria-label="Tip"
        name="tip"
        maxLength={8}
        value={4}
        onCommit={() => 'accepted'}
      />,
      { wrapper: pageHide.wrapper },
    );
    const field = screen.getByRole('textbox', { name: 'Tip' });
    await expect.element(field).toHaveAttribute('name', 'tip');
    await expect.element(field).toHaveAttribute('maxlength', '8');
  });

  it('merges the class it is given after its own', async () => {
    const screen = await render(
      <DecimalInput
        locale="en-US"
        currency={null}
        aria-label="Tip"
        className="w-24"
        value={4}
        onCommit={() => 'accepted'}
      />,
      { wrapper: pageHide.wrapper },
    );
    await expect.element(screen.getByRole('textbox', { name: 'Tip' })).toHaveClass('input', 'w-24');
  });
});
