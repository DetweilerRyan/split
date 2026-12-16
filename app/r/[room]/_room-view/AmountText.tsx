import { type Amount, amountOrZero } from '@/domain/money/amount';
import type { ParsedField } from '@/utils/schemas/parsedFieldGeneric';

import { UnreadableNote } from './UnreadableNote';

type AmountTextProps = {
  readonly amount: ParsedField<Amount>;
  /** Writes an amount as money, such as in the receipt's currency. */
  readonly format: (amount: Amount) => string;
};

/**
 * An amount as the room shows it: formatted when it decoded, or 0 when there's none, and its text
 * as written, marked, when it didn't decode.
 */
export function AmountText({ amount, format }: AmountTextProps) {
  if (amount.kind === 'invalid') {
    return (
      <>
        {amount.raw}
        <UnreadableNote what="amount" />
      </>
    );
  }
  return format(amountOrZero(amount));
}

/**
 * The text of an amount that didn't decode, with a note, under the field that edits it and outside
 * its label, so the field's name stays the label alone. Give the field `aria-describedby={id}`. A
 * number field can't show text that isn't a number, so it stays blank above this.
 */
export function UnreadableAmount({
  amount,
  id,
}: {
  readonly amount: ParsedField<Amount>;
  readonly id: string;
}) {
  if (amount.kind !== 'invalid') return null;
  return (
    <span id={id} className="block text-xs font-normal wrap-anywhere text-slate-600">
      <span className="font-mono font-medium">{amount.raw}</span>
      <UnreadableNote what="amount" />
    </span>
  );
}
