import { useId, useState } from 'react';

type DecimalInputProps = {
  readonly id?: string | undefined;
  readonly 'aria-label'?: string | undefined;
  /** What else describes the field, such as a note on its stored value. */
  readonly 'aria-describedby'?: string | undefined;
  readonly placeholder?: string | undefined;
  /** The stored value it shows, shown afresh whenever it changes. */
  readonly value: number | '';
  /**
   * Takes what the person typed, when they leave the field. Returns false when it isn't a number,
   * so the field keeps the text and says so.
   */
  readonly onCommit: (text: string) => boolean;
};

/**
 * A text field for an amount or a rate, with the decimal keyboard on a phone. A number field isn't
 * used, since browsers handle a decimal comma, as in `12,50`, inconsistently there. It writes when
 * the person leaves it, since a field that redrew from the stored number on each keystroke would
 * drop a half-typed `12,`.
 */
export function DecimalInput({
  value,
  onCommit,
  'aria-describedby': describedBy,
  ...input
}: DecimalInputProps) {
  const errorId = useId();
  const [shown, setShown] = useState(value);
  const [unreadable, setUnreadable] = useState(false);
  // A new stored value, from this person or a peer, replaces what's typed, and its error.
  if (!Object.is(shown, value)) {
    setShown(value);
    setUnreadable(false);
  }
  const described = [describedBy, unreadable ? errorId : undefined].filter(Boolean).join(' ');
  return (
    <>
      <input
        key={String(value)}
        {...input}
        className="input"
        type="text"
        inputMode="decimal"
        autoComplete="off"
        defaultValue={value}
        aria-invalid={unreadable ? true : undefined}
        aria-describedby={described === '' ? undefined : described}
        onBlur={(event) => setUnreadable(!onCommit(event.target.value))}
      />
      {unreadable && (
        <span id={errorId} className="block text-xs font-semibold text-rose-700">
          Type a number, such as 12.50 or 12,50.
        </span>
      )}
    </>
  );
}
