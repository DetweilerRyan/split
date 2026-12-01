import { useEffect, useId, useState } from 'react';

/**
 * The example number the field's error shows, 12.5 as the person's locale writes decimals, such as
 * `12.50` or `12,50`. Its digits stay 0 to 9, which are all the field reads, in any locale.
 */
export function exampleDecimal(locale?: string): string {
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    useGrouping: false,
    numberingSystem: 'latn',
  }).format(12.5);
}

/** What a field says when what's typed isn't a number. */
export function unreadableNumberMessage(locale?: string): string {
  return `Type a number, such as ${exampleDecimal(locale)}.`;
}

type DecimalInputProps = {
  readonly id?: string | undefined;
  readonly 'aria-label'?: string | undefined;
  /** What else describes the field, such as a note on its stored value. */
  readonly 'aria-describedby'?: string | undefined;
  readonly placeholder?: string | undefined;
  /** The stored value it shows, shown afresh whenever it changes. */
  readonly value: number | '';
  /**
   * Takes what the person typed, when they leave the field, press Enter, or leave the page. Returns
   * false when it isn't a number, so the field keeps the text and says so.
   */
  readonly onCommit: (text: string) => boolean;
};

/**
 * A text field for an amount or a rate, with the decimal keyboard on a phone, as components.md
 * says. It writes when the person has changed its text and leaves it, presses Enter, or leaves the
 * page, as switching apps on a phone or closing the tab does. It shows a new stored value when one
 * arrives.
 */
export function DecimalInput({
  value,
  onCommit,
  'aria-describedby': describedBy,
  ...input
}: DecimalInputProps) {
  const errorId = useId();
  const [shown, setShown] = useState(value);
  const [text, setText] = useState(String(value));
  const [unreadable, setUnreadable] = useState(false);
  // A new stored value, from this person or a peer, replaces what's typed, and its error. The input
  // stays mounted, so it keeps focus.
  if (!Object.is(shown, value)) {
    setShown(value);
    setText(String(value));
    setUnreadable(false);
  }
  /**
   * Writes what's typed, unless it's unchanged: passing through writes nothing, so it can't replace
   * a value a peer stored, or re-date a rate.
   */
  function commit() {
    if (text === String(value)) setUnreadable(false);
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
        className="input"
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
