import { type ComponentProps, useEffect, useId, useState } from 'react';
import { fieldText } from '@/domain/money/amount';
import { type CurrencyCode, currencyExponent } from '@/domain/money/currency';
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
   * false when it isn't a number, so the field keeps the text and says so.
   */
  readonly onCommit: (text: string) => boolean;
};

/**
 * The text of a field that shows `value`, and whether it's marked unreadable. A new stored value,
 * from this person or a peer, replaces what's typed, and its error. A new currency only reformats
 * the value, so it keeps what the person typed. The input stays mounted, so it keeps focus.
 */
function useFieldText(value: number | '', currency: CurrencyCode | null) {
  const stored = storedText(value, currency);
  const [shown, setShown] = useState({ value, text: stored });
  const [text, setText] = useState(stored);
  const [unreadable, setUnreadable] = useState(false);
  if (!Object.is(shown.value, value)) {
    setShown({ value, text: stored });
    setText(stored);
    setUnreadable(false);
  } else if (shown.text !== stored) {
    setShown({ value, text: stored });
    if (text === shown.text) setText(stored);
  }
  return { stored, text, setText, unreadable, setUnreadable };
}

/**
 * A text field for an amount or a rate, with the decimal keyboard on a phone, as components.md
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
  const { stored, text, setText, unreadable, setUnreadable } = useFieldText(value, currency);
  /**
   * Writes what's typed, unless it's unchanged: passing through writes nothing, so it can't replace
   * a value a peer stored, or re-date a rate.
   */
  function commit() {
    if (text === stored) setUnreadable(false);
    else setUnreadable(!onCommit(text));
  }
  // Leaving the page doesn't always blur the field, as when a phone switches apps, so what's typed
  // is written when the page is hidden too. The write is local, so it lands before the page goes.
  useEffect(() => {
    function onHide() {
      if (document.visibilityState === 'hidden') commit();
    }
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', commit);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', commit);
    };
  });
  const described = [describedBy, unreadable ? errorId : undefined].filter(Boolean).join(' ');
  return (
    <>
      <input
        {...input}
        className={mergeClasses('input', className)}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={text}
        aria-invalid={unreadable ? true : undefined}
        aria-describedby={described === '' ? undefined : described}
        onChange={(event) => setText(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commit();
        }}
      />
      {unreadable && (
        <span id={errorId} className="block text-xs font-semibold text-rose-700">
          {unreadableNumberMessage()}
        </span>
      )}
    </>
  );
}
