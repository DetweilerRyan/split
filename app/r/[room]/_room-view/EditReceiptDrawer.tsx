import { useId, useState, type SubmitEvent } from 'react';
import { Plus } from 'lucide-react';
import type { RoomSnapshot } from '@/domain/receipt/roomSnapshot';
import { currencyExponent, currencyLabel, listCurrencies } from '@/domain/money/currency';
import { type Amount, amountOrZero } from '@/domain/money/amount';
import { rateDateText } from '@/domain/money/rateDate';
import type { ParsedField } from '@/utils/schemas/parsedFieldGeneric';
import { numberOrZero } from '@/utils/schemas/numberOrZero';
import { UnreadableAmount } from './AmountText';
import { UnreadableNote } from './UnreadableNote';
import type { RefreshStatus } from './useExchangeRate';

/** A tip as its field shows it: its value, 0 when there's none, and blank when it didn't decode. */
function tipValue(tip: ParsedField<Amount>): number | '' {
  if (tip.kind === 'invalid') return '';
  return amountOrZero(tip);
}

type AmountFieldProps = {
  readonly label: string;
  readonly amount: ParsedField<Amount>;
  readonly value: number | '';
  readonly step: number | string;
  readonly onChange: (amount: number) => void;
};

/** A field that edits one of the receipt's amounts, with the text it holds when that didn't decode. */
function AmountField({ label, amount, value, step, onChange }: AmountFieldProps) {
  const noteId = useId();
  return (
    <div>
      <label className="field-label">
        {label}
        <input
          className="input"
          type="number"
          step={step}
          value={value}
          aria-describedby={amount.kind === 'invalid' ? noteId : undefined}
          onChange={(event) => onChange(numberOrZero(event.target.value))}
        />
      </label>
      <UnreadableAmount amount={amount} id={noteId} />
    </div>
  );
}

/** Says a refresh failed, and what rate the room is left with. */
function refreshFailedMessage({ rate, rateDate }: Pick<RoomSnapshot, 'rate' | 'rateDate'>) {
  if (rate === null) return "Couldn't get a rate – type one, or refresh when you're online.";
  const day = rateDateText(rateDate);
  if (day === null) return "Couldn't refresh – showing the rate you have.";
  return `Couldn't refresh – showing the rate from ${day}.`;
}

/** What the live region says of the last refresh, for the rate the room has. */
function refreshMessage(
  status: RefreshStatus['status'],
  rate: Pick<RoomSnapshot, 'rate' | 'rateDate'>,
) {
  switch (status) {
    case 'idle':
      return '';
    case 'refreshing':
      return 'Refreshing exchange rate…';
    case 'failed':
      return refreshFailedMessage(rate);
    case 'updated':
      return 'Rate updated';
    case 'unchanged':
      return 'Rate unchanged';
    default: {
      const unhandled: never = status;
      return unhandled;
    }
  }
}

/** The live region's look: amber for a failure, which needs the person's attention; slate otherwise. */
function refreshMessageClass(status: RefreshStatus['status']) {
  return status === 'failed' ? 'font-semibold text-amber-800' : 'text-slate-600';
}

/** The time of day, in the person's locale, such as 14:05 or 2:05 PM. */
const timeOfDay = new Intl.DateTimeFormat(undefined, { timeStyle: 'short' });

type RateFieldProps = {
  readonly snapshot: RoomSnapshot;
  readonly refresh: RefreshStatus;
  readonly onRefreshRate: () => void;
  readonly onRate: (rate: number) => void;
};

/**
 * The rate to the display currency, which the person types or refreshes, with when it was last
 * checked and what the last refresh did.
 */
function RateField({ snapshot, refresh, onRefreshRate, onRate }: RateFieldProps) {
  const rateId = useId();
  const checkedId = useId();
  const refreshMessageId = useId();
  const rateDateNoteId = useId();
  const described = [
    refreshMessageId,
    ...(refresh.checkedAt !== null ? [checkedId] : []),
    ...(snapshot.rateDate.kind === 'invalid' ? [rateDateNoteId] : []),
  ].join(' ');
  return (
    <div className="space-y-1">
      {/* The field's name is the label alone: the checked time and the refresh's outcome
          describe it, and the button has a name of its own. */}
      <div className="field-label">
        <p>
          <label htmlFor={rateId}>
            Rate (1 {snapshot.currency} = ? {snapshot.displayCurrency})
            {rateDateText(snapshot.rateDate) !== null && ` · ${rateDateText(snapshot.rateDate)}`}
          </label>
          {snapshot.rateDate.kind === 'invalid' && (
            <UnreadableNote what="date" id={rateDateNoteId} />
          )}
          {refresh.checkedAt !== null && (
            <>
              <span aria-hidden="true"> · </span>
              <span id={checkedId}>{`Checked ${timeOfDay.format(refresh.checkedAt)}`}</span>
            </>
          )}
        </p>
        <span className="flex gap-2">
          <input
            id={rateId}
            className="input"
            type="number"
            min="0"
            step="any"
            aria-describedby={described}
            value={snapshot.rate ?? ''}
            onChange={(event) => onRate(numberOrZero(event.target.value))}
          />
          {/* Stays focusable while a refresh is out, so focus isn't lost, and ignores presses. */}
          <button
            className="button-secondary aria-disabled:cursor-not-allowed aria-disabled:opacity-60 aria-disabled:hover:bg-white"
            type="button"
            aria-disabled={refresh.status === 'refreshing' ? true : undefined}
            onClick={() => {
              if (refresh.status !== 'refreshing') onRefreshRate();
            }}
          >
            {refresh.status === 'refreshing' ? 'Refreshing…' : 'Refresh'}
          </button>
        </span>
      </div>
      <p
        id={refreshMessageId}
        className={`text-xs ${refreshMessageClass(refresh.status)}`}
        aria-live="polite"
        aria-atomic="true"
      >
        {refreshMessage(refresh.status, snapshot)}
      </p>
    </div>
  );
}

type EditReceiptDrawerProps = {
  readonly snapshot: RoomSnapshot;
  readonly onMeta: (
    key: 'title' | 'cardTipEur' | 'cashTipEur' | 'bankUsd',
    value: string | number,
  ) => void;
  readonly onCurrency: (code: string) => void;
  readonly onDisplayCurrency: (code: string) => void;
  readonly onRefreshRate: () => void;
  /** The last refresh the person asked for, still out or how it ended, and when it last worked. */
  readonly refresh: RefreshStatus;
  readonly onRate: (rate: number) => void;
  readonly onAddItem: (name: string, en: string, eur: number) => void;
};

export function EditReceiptDrawer({
  snapshot,
  onMeta,
  onCurrency,
  onDisplayCurrency,
  onRefreshRate,
  refresh,
  onRate,
  onAddItem,
}: EditReceiptDrawerProps) {
  const [name, setName] = useState('');
  const [english, setEnglish] = useState('');
  const [price, setPrice] = useState('');

  const currencies = listCurrencies();
  const step = 10 ** -currencyExponent(snapshot.currency);

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (name.trim() === '') return;
    onAddItem(name.trim(), english.trim(), numberOrZero(price));
    setName('');
    setEnglish('');
    setPrice('');
  }

  return (
    <section className="card space-y-4 border-amber-300 bg-amber-50/70 p-4">
      <h2 className="font-extrabold text-amber-950">Edit receipt and bank reconciliation</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="field-label">
          Receipt title
          <input
            className="input"
            value={snapshot.title}
            onChange={(event) => onMeta('title', event.target.value)}
          />
        </label>
        <label className="field-label">
          Receipt currency
          <select
            className="input"
            value={snapshot.currency}
            onChange={(event) => onCurrency(event.target.value)}
          >
            {(currencies.includes(snapshot.currency)
              ? currencies
              : [snapshot.currency, ...currencies]
            ).map((code) => (
              <option key={code} value={code}>
                {currencyLabel(code)}
              </option>
            ))}
          </select>
        </label>
        <label className="field-label">
          Convert shares to (optional)
          <select
            className="input"
            value={snapshot.displayCurrency ?? ''}
            onChange={(event) => onDisplayCurrency(event.target.value)}
          >
            <option value="">None</option>
            {currencies
              .filter((code) => code !== snapshot.currency)
              .map((code) => (
                <option key={code} value={code}>
                  {currencyLabel(code)}
                </option>
              ))}
          </select>
        </label>
        {snapshot.displayCurrency !== null && (
          <RateField
            snapshot={snapshot}
            refresh={refresh}
            onRefreshRate={onRefreshRate}
            onRate={onRate}
          />
        )}
        <AmountField
          label="Bank charge (display currency)"
          amount={snapshot.bankUsd}
          value={
            snapshot.bankUsd.kind === 'valid' && snapshot.bankUsd.value !== 0
              ? snapshot.bankUsd.value
              : ''
          }
          step="0.01"
          onChange={(amount) => onMeta('bankUsd', amount)}
        />
        <AmountField
          label={`Card tip (${snapshot.currency})`}
          amount={snapshot.cardTipEur}
          value={tipValue(snapshot.cardTipEur)}
          step={step}
          onChange={(amount) => onMeta('cardTipEur', amount)}
        />
        <AmountField
          label={`Cash tip (${snapshot.currency})`}
          amount={snapshot.cashTipEur}
          value={tipValue(snapshot.cashTipEur)}
          step={step}
          onChange={(amount) => onMeta('cashTipEur', amount)}
        />
      </div>
      <form className="grid gap-2 sm:grid-cols-[1fr_1fr_8rem_auto]" onSubmit={submit}>
        <input
          aria-label="New item name"
          className="input"
          placeholder="Item name"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <input
          aria-label="English translation"
          className="input"
          placeholder="English translation"
          value={english}
          onChange={(event) => setEnglish(event.target.value)}
        />
        <input
          aria-label="New item price"
          className="input"
          type="number"
          min="0"
          step={step}
          placeholder={snapshot.currency}
          value={price}
          onChange={(event) => setPrice(event.target.value)}
        />
        <button className="button-primary justify-center" type="submit">
          <Plus size={15} /> Add
        </button>
      </form>
    </section>
  );
}
