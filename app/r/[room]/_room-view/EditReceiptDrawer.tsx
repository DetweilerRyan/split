import { Plus } from 'lucide-react';
import { useId, useState, type SubmitEvent } from 'react';

import type { Locale, TimeZone } from '@/domain/locale/locale';
import {
  type Amount,
  type Rate,
  amountFromField,
  amountOrZero,
  rateFromField,
  tipFromField,
  zeroAmount,
} from '@/domain/money/amount';
import {
  type CurrencyCode,
  convertsTo,
  currencyCodeSchema,
  currencyLabel,
  listCurrencies,
} from '@/domain/money/currency';
import { rateDateText } from '@/domain/money/rateDate';
import { bankChargeCurrency } from '@/domain/receipt/roomSnapshot';
import type { RoomMetaFields, RoomSnapshot } from '@/domain/receipt/roomSnapshot';
import type { ParsedField } from '@/utils/schemas/parsedFieldGeneric';

import { UnreadableAmount } from './AmountText';
import {
  DecimalInput,
  type FieldRefusal,
  type ChargeTerm,
  commitTyped,
  refusalMessage,
} from './DecimalInput';
import { NO_RATE_MESSAGE, type RefreshStatus } from './exchangeRateState';
import { UnreadableNote } from './UnreadableNote';
import { useViewerLocale } from './viewerLocale';

/**
 * What committing a field's text did, in the drawer's own terms: accepted it, whether or not that
 * wrote anything, or refused it, and why.
 */
type CommitOutcome = 'accepted' | FieldRefusal;

/**
 * A tip, tax or service charge as its field shows it: its value, 0 when there's none, and blank
 * when it didn't decode.
 */
function amountValue(amount: ParsedField<Amount>): number | '' {
  if (amount.kind === 'invalid') return '';
  return amountOrZero(amount);
}

/**
 * Writes the amount in `currency` a person typed, through `write`: 0 for a blank field, the amount
 * for a number. Writes nothing, and says why, when the text isn't a number or is past the
 * currency's limit.
 */
function commitAmount(
  text: string,
  currency: CurrencyCode,
  write: (amount: Amount) => void,
): CommitOutcome {
  return commitTyped(amountFromField(text, currency), 'amount', (amount) =>
    write(amount ?? zeroAmount),
  );
}

/**
 * Writes the tip, or the `charge`, a tax or service charge, in `currency` a person typed, through
 * `write`: 0 for a blank field, the amount for a number. Writes nothing, and says why, when the
 * text isn't a number, is negative, or is past the currency's limit.
 */
function commitTip(
  text: string,
  currency: CurrencyCode,
  write: (tip: Amount) => void,
  charge?: ChargeTerm,
): CommitOutcome {
  const typed = tipFromField(text, currency);
  if (typed.kind === 'negative')
    return charge === undefined ? 'negativeTip' : { negativeCharge: charge };
  return commitTyped(typed, charge === undefined ? 'tip' : 'charge', (tip) =>
    write(tip ?? zeroAmount),
  );
}

/**
 * Writes the amount in `currency` a person typed, through `write`: none for a blank field, the
 * amount for a number. Writes nothing, and says why, when the text isn't a number or is past the
 * currency's limit.
 */
function commitOptionalAmount(
  text: string,
  currency: CurrencyCode,
  write: (amount: Amount | null) => void,
): CommitOutcome {
  return commitTyped(amountFromField(text, currency), 'amount', write);
}

/**
 * Writes the rate a person typed, through `write`: no rate for a blank field or 0, the rate for a
 * number above 0. Writes nothing, and says why, when the text isn't a rate or is past the limit.
 */
function commitRate(text: string, write: (rate: Rate | null) => void): CommitOutcome {
  return commitTyped(rateFromField(text), 'rate', write);
}

/** Calls `choose` with the currency a select's value names, decoded, unless it names none. */
function chooseCurrency(value: string, choose: (code: CurrencyCode) => void) {
  const code = currencyCodeSchema.safeDecode(value);
  if (code.success) choose(code.data);
}

/**
 * The currencies a select offers, with the one the room holds first when it isn't among them, such
 * as a historic code a seed named, so the select shows what the room holds.
 */
function withChosen(
  currencies: readonly CurrencyCode[],
  chosen: CurrencyCode | null,
): readonly CurrencyCode[] {
  return chosen === null || currencies.includes(chosen) ? currencies : [chosen, ...currencies];
}

type CurrencyOptionsProps = { readonly codes: readonly CurrencyCode[] };

/** A select's option for each of `codes`, in order, labelled with its name. */
function CurrencyOptions({ codes }: CurrencyOptionsProps) {
  return codes.map((code) => (
    <option key={code} value={code}>
      {currencyLabel(code)}
    </option>
  ));
}

/** Calls `choose` with no currency for the select's "None", or the currency its value names. */
function chooseDisplayCurrency(value: string, choose: (code: CurrencyCode | null) => void) {
  if (value === '') choose(null);
  else chooseCurrency(value, choose);
}

/** The ids of the elements that describe a field, as `aria-describedby` takes them. */
function describedBy(...ids: readonly (string | false)[]): string {
  return ids.filter((id) => id !== false).join(' ');
}

type AmountFieldProps = {
  readonly label: string;
  readonly amount: ParsedField<Amount>;
  readonly value: number | '';
  /** The amount's currency, whose decimals the field shows at least. */
  readonly currency: CurrencyCode;
  /** Writes what the person typed, as `commitAmount` or `commitOptionalAmount` does. */
  readonly onCommit: (text: string) => CommitOutcome;
};

/**
 * A field that edits one of the receipt's amounts, with the text it holds when that didn't decode.
 * Text that isn't a number writes nothing.
 */
function AmountField({ label, amount, value, currency, onCommit }: AmountFieldProps) {
  const inputId = useId();
  const noteId = useId();
  return (
    <div className="space-y-1">
      <label className="field-label" htmlFor={inputId}>
        {label}
      </label>
      <DecimalInput
        id={inputId}
        value={value}
        currency={currency}
        aria-describedby={amount.kind === 'invalid' ? noteId : undefined}
        onCommit={onCommit}
      />
      <UnreadableAmount amount={amount} id={noteId} />
    </div>
  );
}

/** Says a refresh failed, and what rate the room is left with. */
function refreshFailedMessage({ rate, rateDate }: Pick<RoomSnapshot, 'rate' | 'rateDate'>) {
  if (rate === null) return NO_RATE_MESSAGE;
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
      return 'Refreshing the rate…';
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

/** The time of day at `epochMilliseconds`, in a locale and time zone, such as 14:05 or 2:05 PM. */
function timeOfDay(epochMilliseconds: number, locale: Locale, timeZone: TimeZone) {
  return new Intl.DateTimeFormat(locale, { timeStyle: 'short', timeZone }).format(
    epochMilliseconds,
  );
}

type RateFieldProps = {
  readonly snapshot: RoomSnapshot;
  readonly refresh: RefreshStatus;
  readonly onRefreshRate: () => void;
  readonly onRate: (rate: Rate | null) => void;
};

/**
 * The rate to the display currency, which the person types or refreshes, with when it was last
 * checked and what the last refresh did.
 */
function RateField({ snapshot, refresh, onRefreshRate, onRate }: RateFieldProps) {
  const { locale, timeZone } = useViewerLocale();
  const rateId = useId();
  const checkedId = useId();
  const refreshMessageId = useId();
  const rateDateNoteId = useId();
  const day = rateDateText(snapshot.rateDate);
  const described = describedBy(
    refreshMessageId,
    refresh.checkedAt !== null && checkedId,
    snapshot.rateDate.kind === 'invalid' && rateDateNoteId,
  );
  return (
    <div className="space-y-1">
      {/* The field's name is the label alone: the checked time and the refresh's outcome
          describe it, and the button has a name of its own. */}
      <div className="field-label">
        <p>
          <label htmlFor={rateId}>
            Rate (1 {snapshot.currency} = ? {snapshot.displayCurrency}){day !== null && ` · ${day}`}
          </label>
          {snapshot.rateDate.kind === 'invalid' && (
            <UnreadableNote what="date" id={rateDateNoteId} />
          )}
          {refresh.checkedAt !== null && (
            <>
              <span aria-hidden="true"> · </span>
              <span
                id={checkedId}
              >{`Checked ${timeOfDay(refresh.checkedAt, locale, timeZone)}`}</span>
            </>
          )}
        </p>
        <span className="flex gap-2">
          <span className="min-w-0 flex-1">
            <DecimalInput
              id={rateId}
              aria-describedby={described}
              value={snapshot.rate ?? ''}
              currency={null}
              onCommit={(text) => commitRate(text, onRate)}
            />
          </span>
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

type AddItemFormProps = {
  readonly currency: CurrencyCode;
  readonly onAddItem: (name: string, en: string, eur: Amount) => void;
};

/**
 * The form that adds an item: its name, an English translation and its price. A blank price adds
 * the item at 0; a price that isn't a number, or is past the limit, adds nothing, and says why.
 */
function AddItemForm({ currency, onAddItem }: AddItemFormProps) {
  const { locale } = useViewerLocale();
  const [name, setName] = useState('');
  const [english, setEnglish] = useState('');
  const [price, setPrice] = useState('');
  const [priceRefusal, setPriceRefusal] = useState<FieldRefusal | null>(null);
  const priceErrorId = useId();

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (name.trim() === '') return;
    const added = commitAmount(price, currency, (amount) =>
      onAddItem(name.trim(), english.trim(), amount),
    );
    setPriceRefusal(added === 'accepted' ? null : added);
    if (added !== 'accepted') return;
    setName('');
    setEnglish('');
    setPrice('');
  }

  return (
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
      <span>
        <input
          aria-label="New item price"
          className="input"
          type="text"
          inputMode="decimal"
          autoComplete="off"
          placeholder={currency}
          value={price}
          aria-invalid={priceRefusal !== null ? true : undefined}
          aria-describedby={priceRefusal !== null ? priceErrorId : undefined}
          onChange={(event) => {
            setPrice(event.target.value);
            setPriceRefusal(null);
          }}
        />
        {priceRefusal !== null && (
          <span id={priceErrorId} className="block text-xs font-semibold text-rose-700">
            {refusalMessage(priceRefusal, locale)}
          </span>
        )}
      </span>
      <button className="button-primary justify-center" type="submit">
        <Plus size={15} /> Add
      </button>
    </form>
  );
}

type EditReceiptDrawerProps = {
  readonly snapshot: RoomSnapshot;
  /** Writes one of the room's details, as a person edits it. */
  readonly onMeta: <K extends keyof RoomMetaFields>(key: K, value: RoomMetaFields[K]) => void;
  readonly onCurrency: (code: CurrencyCode) => void;
  readonly onDisplayCurrency: (code: CurrencyCode | null) => void;
  readonly onRefreshRate: () => void;
  /** The last refresh the person asked for, still out or how it ended, and when it last worked. */
  readonly refresh: RefreshStatus;
  readonly onRate: (rate: Rate | null) => void;
  readonly onAddItem: (name: string, en: string, eur: Amount) => void;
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
  const currencies = listCurrencies();

  return (
    <section className="space-y-4 card border-amber-300 bg-amber-50/70 p-4">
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
            onChange={(event) => chooseCurrency(event.target.value, onCurrency)}
          >
            <CurrencyOptions codes={withChosen(currencies, snapshot.currency)} />
          </select>
        </label>
        <label className="field-label">
          Show what everyone owes in (optional)
          <select
            className="input"
            value={snapshot.displayCurrency ?? ''}
            onChange={(event) => chooseDisplayCurrency(event.target.value, onDisplayCurrency)}
          >
            <option value="">None</option>
            {/* Drops the receipt currency before adding the stored display currency, so a display
                currency equal to the receipt currency, which two peers' edits can store, still
                shows, once, and "None" clears it. The owner chose this on #257. Everything else
                reads that state as no conversion, as the owner decided on #262. */}
            <CurrencyOptions
              codes={withChosen(
                currencies.filter((code) => code !== snapshot.currency),
                snapshot.displayCurrency,
              )}
            />
          </select>
        </label>
        {/* A display currency equal to the receipt currency converts nothing, so it needs no rate. */}
        {convertsTo(snapshot.currency, snapshot.displayCurrency) && (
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
          currency={bankChargeCurrency(snapshot)}
          onCommit={(text) =>
            commitAmount(text, bankChargeCurrency(snapshot), (amount) => onMeta('bankUsd', amount))
          }
        />
        <AmountField
          label={`Receipt total before tip (${snapshot.currency})`}
          amount={snapshot.total}
          value={snapshot.total.kind === 'valid' ? snapshot.total.value : ''}
          currency={snapshot.currency}
          onCommit={(text) =>
            commitOptionalAmount(text, snapshot.currency, (amount) => onMeta('total', amount))
          }
        />
        <AmountField
          label={`Tax (${snapshot.currency})`}
          amount={snapshot.tax}
          value={amountValue(snapshot.tax)}
          currency={snapshot.currency}
          onCommit={(text) =>
            commitTip(text, snapshot.currency, (amount) => onMeta('tax', amount), 'Tax')
          }
        />
        <AmountField
          label={`Service charge (${snapshot.currency})`}
          amount={snapshot.serviceCharge}
          value={amountValue(snapshot.serviceCharge)}
          currency={snapshot.currency}
          onCommit={(text) =>
            commitTip(
              text,
              snapshot.currency,
              (amount) => onMeta('serviceCharge', amount),
              'Service charge',
            )
          }
        />
        <AmountField
          label={`Card tip (${snapshot.currency})`}
          amount={snapshot.cardTipEur}
          value={amountValue(snapshot.cardTipEur)}
          currency={snapshot.currency}
          onCommit={(text) =>
            commitTip(text, snapshot.currency, (tip) => onMeta('cardTipEur', tip))
          }
        />
        <AmountField
          label={`Cash tip (${snapshot.currency})`}
          amount={snapshot.cashTipEur}
          value={amountValue(snapshot.cashTipEur)}
          currency={snapshot.currency}
          onCommit={(text) =>
            commitTip(text, snapshot.currency, (tip) => onMeta('cashTipEur', tip))
          }
        />
      </div>
      <AddItemForm currency={snapshot.currency} onAddItem={onAddItem} />
    </section>
  );
}
