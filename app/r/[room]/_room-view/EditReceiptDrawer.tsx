import { useId, useState, type SubmitEvent } from 'react';
import { Plus } from 'lucide-react';
import type { RoomSnapshot } from '@/domain/receipt/roomSnapshot';
import { currencyExponent, currencyLabel, listCurrencies } from '@/domain/money/currency';
import { numberOrZero } from '@/utils/schemas/numberOrZero';
import type { RefreshStatus } from './useExchangeRate';

/** Says a refresh failed, and what rate the room is left with. */
function refreshFailedMessage({ rate, rateDate }: Pick<RoomSnapshot, 'rate' | 'rateDate'>) {
  if (rate === 0) return "Couldn't get a rate – type one, or refresh when you're online.";
  if (rateDate === '') return "Couldn't refresh – showing the rate you have.";
  return `Couldn't refresh – showing the rate from ${rateDate}.`;
}

/** What the live region says of the last refresh, for the rate the room has. */
function refreshMessage(refresh: RefreshStatus, rate: Pick<RoomSnapshot, 'rate' | 'rateDate'>) {
  switch (refresh.status) {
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
      const unhandled: never = refresh;
      return unhandled;
    }
  }
}

/** The time of day, in the person's locale, such as 14:05 or 2:05 PM. */
const timeOfDay = new Intl.DateTimeFormat(undefined, { timeStyle: 'short' });

/** When this device last got the rate, to show beside the rate's date, or nothing. */
function checkedNote(refresh: RefreshStatus) {
  return refresh.status === 'updated' || refresh.status === 'unchanged'
    ? ` · Checked ${timeOfDay.format(refresh.checkedAt)}`
    : '';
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
  /** The last refresh the person asked for: still out, or how it ended. */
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
  const refreshMessageId = useId();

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
            value={snapshot.displayCurrency}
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
        {snapshot.displayCurrency !== '' && (
          <div className="space-y-1">
            <label className="field-label">
              Rate (1 {snapshot.currency} = ? {snapshot.displayCurrency})
              {snapshot.rateDate !== '' ? ` · ${snapshot.rateDate}` : ''}
              {checkedNote(refresh)}
              <span className="flex gap-2">
                <input
                  className="input"
                  type="number"
                  min="0"
                  step="any"
                  aria-describedby={refreshMessageId}
                  value={snapshot.rate !== 0 ? snapshot.rate : ''}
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
            </label>
            <p
              id={refreshMessageId}
              className="text-xs font-semibold text-amber-800"
              aria-live="polite"
              aria-atomic="true"
            >
              {refreshMessage(refresh, snapshot)}
            </p>
          </div>
        )}
        <label className="field-label">
          Bank charge (display currency)
          <input
            className="input"
            type="number"
            step="0.01"
            value={snapshot.bankUsd !== 0 ? snapshot.bankUsd : ''}
            onChange={(event) => onMeta('bankUsd', numberOrZero(event.target.value))}
          />
        </label>
        <label className="field-label">
          Card tip ({snapshot.currency})
          <input
            className="input"
            type="number"
            step={step}
            value={snapshot.cardTipEur}
            onChange={(event) => onMeta('cardTipEur', numberOrZero(event.target.value))}
          />
        </label>
        <label className="field-label">
          Cash tip ({snapshot.currency})
          <input
            className="input"
            type="number"
            step={step}
            value={snapshot.cashTipEur}
            onChange={(event) => onMeta('cashTipEur', numberOrZero(event.target.value))}
          />
        </label>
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
