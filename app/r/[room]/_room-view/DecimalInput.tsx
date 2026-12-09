import { type ComponentProps, useEffect, useId, useState } from 'react';
import { MAX_AMOUNT, MAX_RATE, type TypedField, fieldText } from '@/domain/money/amount';
import { type CurrencyCode, currencyExponent } from '@/domain/money/currency';
import { onPageHide } from './pageHide';
import { mergeClasses } from '@/utils/mergeClasses';

/**
 * The example number the field's error shows, 12.5 as the person's locale writes decimals, such as
 * `12.50` or `12,50`. Its digits stay 0 to 9, which are all the field reads, in any locale.
 */
export function exampleDecimal(locale?: string): string {
  return fieldText(12.5, 2, locale);
}

/**
 * The field's text for a stored value: blank for none, an amount with at least its currency's
 * decimals, such as `12.50`, and a rate as stored.
 */
function storedText(value: number | '', currency: CurrencyCode | null): string {
  if (value === '') return '';
  return fieldText(value, currency === null ? 0 : currencyExponent(currency));
}

/** What a field says when what's typed isn't a number. */
export function unreadableNumberMessage(locale?: string): string {
  return `Type a number, such as ${exampleDecimal(locale)}.`;
}

/** A limit in words, such as `1 billion`, which a person can't mistake for text to type. */
const inWords = new Intl.NumberFormat('en', { notation: 'compact', compactDisplay: 'long' });

/** Why a field refuses what's typed: it isn't a number, or it's an amount or a rate past its limit. */
export type FieldRefusal = 'notANumber' | 'amountPastLimit' | 'ratePastLimit';

/**
 * What committing a field's text did: accepted it, whether or not that wrote anything, or refused
 * it, and why. A blank field over a stored value that didn't decode is accepted, writing nothing.
 */
export type FieldCommit = 'accepted' | FieldRefusal;

/** What a field says when it refuses what's typed, naming the limit when that's why. */
export function refusalMessage(refusal: FieldRefusal, locale?: string): string {
  switch (refusal) {
    case 'notANumber':
      return unreadableNumberMessage(locale);
    case 'amountPastLimit':
      return `Type an amount between -${inWords.format(MAX_AMOUNT)} and ${inWords.format(MAX_AMOUNT)}.`;
    case 'ratePastLimit':
      return `Type a rate of at most ${inWords.format(MAX_RATE)}.`;
    default: {
      const unhandled: never = refusal;
      return unhandled;
    }
  }
}

/**
 * Commits what a person typed, as `typed` reads it: writes a value, or `null` for a blank field,
 * through `write`. Refuses text that isn't a number, or is past the limit, as `pastLimit` names it.
 */
export function commitTyped<V>(
  typed: TypedField<V>,
  pastLimit: Exclude<FieldRefusal, 'notANumber'>,
  write: (value: V | null) => void,
): FieldCommit {
  switch (typed.kind) {
    case 'valid':
      write(typed.value);
      return 'accepted';
    case 'empty':
      write(null);
      return 'accepted';
    case 'invalid':
      return 'notANumber';
    case 'pastLimit':
      return pastLimit;
    default: {
      const unhandled: never = typed;
      return unhandled;
    }
  }
}

/** The input's props that the field sets itself: its kind and keyboard, its text, and its commit. */
type OwnInputProps =
  | 'type'
  | 'inputMode'
  | 'value'
  | 'defaultValue'
  | 'onChange'
  | 'onBlur'
  | 'onKeyDown';

/**
 * Any prop an `<input>` takes but those it sets itself, such as `id`, `aria-label` or `placeholder`.
 * Its `aria-describedby` is kept beside the error's, and its `className` merged after the field's.
 */
type DecimalInputProps = Readonly<Omit<ComponentProps<'input'>, OwnInputProps>> & {
  /** The stored value it shows, shown afresh whenever it changes. */
  readonly value: number | '';
  /**
   * The currency of the amount it holds, whose decimals it shows at least, as `12.50` for 12.5
   * euros. `null` for a rate, which it shows as stored.
   */
  readonly currency: CurrencyCode | null;
  /**
   * Takes what the person typed, when they leave the field, press Enter, or leave the page. Returns
   * why it's refused, when it is, so the field keeps the text and says so.
   */
  readonly onCommit: (text: string) => FieldCommit;
};

/**
 * The text of a field that shows `value`, and why it's refused, when it is. A new stored value,
 * from this person or a peer, replaces what's typed, and its error. A new currency only reformats
 * the value, so it keeps what the person typed. The input stays mounted, so it keeps focus.
 */
function useFieldText(value: number | '', currency: CurrencyCode | null) {
  const stored = storedText(value, currency);
  const [shown, setShown] = useState({ value, text: stored });
  const [text, setText] = useState(stored);
  const [refusal, setRefusal] = useState<FieldRefusal | null>(null);
  if (!Object.is(shown.value, value)) {
    setShown({ value, text: stored });
    setText(stored);
    setRefusal(null);
  } else if (shown.text !== stored) {
    setShown({ value, text: stored });
    if (text === shown.text) setText(stored);
  }
  return { stored, text, setText, refusal, setRefusal };
}

/**
 * A text field for an amount or a rate, with the decimal keyboard on a phone, as react.md
 * says. It writes when the person has changed its text and leaves it, presses Enter, or leaves the
 * page, as switching apps on a phone or closing the tab does. It shows a new stored value when one
 * arrives, in the person's locale, as `12,50` in German.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- an input's props include React's own types, such as its ref and event handlers, which React declares mutable.
export function DecimalInput({
  value,
  currency,
  onCommit,
  'aria-describedby': describedBy,
  className,
  ...input
}: DecimalInputProps) {
  const errorId = useId();
  const { stored, text, setText, refusal, setRefusal } = useFieldText(value, currency);
  /**
   * Writes what's typed, unless it's unchanged: passing through writes nothing, so it can't replace
   * a value a peer stored, or re-date a rate.
   */
  function commit() {
    if (text === stored) setRefusal(null);
    else {
      const committed = onCommit(text);
      setRefusal(committed === 'accepted' ? null : committed);
    }
  }
  // Leaving the page doesn't always blur the field, as when a phone switches apps, so what's typed
  // is written when the page is hidden too. The write is local, so it lands before the page goes.
  useEffect(() => onPageHide(commit));
  const described = [describedBy, refusal !== null ? errorId : undefined].filter(Boolean).join(' ');
  return (
    <>
      <input
        {...input}
        className={mergeClasses('input', className)}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={text}
        aria-invalid={refusal !== null ? true : undefined}
        aria-describedby={described === '' ? undefined : described}
        onChange={(event) => setText(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commit();
        }}
      />
      {refusal !== null && (
        <span id={errorId} className="block text-xs font-semibold text-rose-700">
          {refusalMessage(refusal)}
        </span>
      )}
    </>
  );
}
