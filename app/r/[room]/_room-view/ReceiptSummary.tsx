import { Info } from 'lucide-react';
import { amountOrZero, formatRate } from '@/domain/money/amount';
import { type CurrencyCode, formatMoney } from '@/domain/money/currency';
import { computeReceiptMath } from '@/domain/receipt/math';
import { totalMismatch } from '@/domain/receipt/receiptTotal';
import { rateDateText } from '@/domain/money/rateDate';
import type { RoomSnapshot } from '@/domain/receipt/roomSnapshot';
import { AmountText } from './AmountText';
import { UnreadableNote } from './UnreadableNote';
import { useViewerLocale } from './viewerLocale';
import type { Locale } from '@/domain/locale/locale';

type ReceiptSummaryProps = {
  readonly snapshot: RoomSnapshot;
  readonly onCopySummary: () => void;
};

/**
 * The printed total, when the room has one. A room made before rooms stored a total has none, so
 * it shows nothing.
 */
function TotalRow({
  total,
  currency,
  locale,
}: {
  readonly total: RoomSnapshot['total'];
  readonly currency: CurrencyCode;
  readonly locale: Locale;
}) {
  if (total.kind === 'empty') return null;
  return (
    <div className="flex justify-between">
      <dt>Receipt total</dt>
      <dd className="font-mono">
        <AmountText amount={total} format={(amount) => formatMoney(amount, currency, locale)} />
      </dd>
    </div>
  );
}

/**
 * A tip that didn't decode, as written, with a note, since the totals count it as 0. A tip that
 * decoded shows nothing here: the card total holds the card tip.
 */
function UnreadableTipRow({
  term,
  tip,
}: {
  readonly term: string;
  readonly tip: RoomSnapshot['cardTipEur'];
}) {
  if (tip.kind !== 'invalid') return null;
  return (
    <div className="flex justify-between gap-3">
      <dt>{term}</dt>
      <dd className="text-right font-mono break-all">
        {tip.raw}
        <UnreadableNote what="amount" />
      </dd>
    </div>
  );
}

type TotalNoticeProps = {
  readonly total: RoomSnapshot['total'];
  readonly items: RoomSnapshot['items'];
  readonly currency: CurrencyCode;
  readonly locale: Locale;
};

/**
 * A live region, always there, so a screen reader announces the notice when an edit makes the
 * items stop adding up to the printed total. It's empty while they add up, or there's no total.
 */
function TotalNotice({ total, items, currency, locale }: TotalNoticeProps) {
  const mismatch =
    total.kind === 'valid'
      ? totalMismatch(
          items.map((item) => amountOrZero(item.eur)),
          total.value,
          currency,
        )
      : null;
  return (
    <output
      aria-live="polite"
      aria-atomic="true"
      className="flex items-start gap-1 text-xs text-amber-800"
    >
      {mismatch !== null && (
        <>
          <Info size={12} className="mt-0.5 shrink-0" aria-hidden="true" />
          {`Items add up to ${formatMoney(mismatch.itemsSum, currency, locale)}; receipt total is ${formatMoney(mismatch.total, currency, locale)}.`}
        </>
      )}
    </output>
  );
}

/** The receipt's totals, and the exchange rate while it's shown in another currency. */
export function ReceiptSummary({ snapshot, onCopySummary }: ReceiptSummaryProps) {
  const { locale } = useViewerLocale();
  const math = computeReceiptMath(snapshot);
  const { displayCurrency } = math;
  const rateDate = rateDateText(snapshot.rateDate);
  return (
    <section className="space-y-3 card p-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-extrabold text-slate-900">{snapshot.title}</h2>
          <p className="text-xs text-slate-500">Live receipt split</p>
        </div>
        <button className="button-secondary" onClick={onCopySummary}>
          Copy summary
        </button>
      </div>
      <div className="space-y-1 border-t border-slate-100 pt-3 text-sm">
        <dl className="space-y-1">
          <div className="flex justify-between">
            <dt>Currency</dt>
            <dd className="font-mono">{math.currency}</dd>
          </div>
          <div className="flex justify-between">
            <dt>Items subtotal</dt>
            <dd className="font-mono font-bold">
              {formatMoney(math.itemsSubtotal, math.currency, locale)}
            </dd>
          </div>
          <TotalRow total={snapshot.total} currency={math.currency} locale={locale} />
          <UnreadableTipRow term="Card tip" tip={snapshot.cardTipEur} />
          <div className="flex justify-between">
            <dt>Card total</dt>
            <dd className="font-mono">{formatMoney(math.cardTotal, math.currency, locale)}</dd>
          </div>
          <UnreadableTipRow term="Cash tip" tip={snapshot.cashTipEur} />
          {displayCurrency !== null && math.effectiveRate !== null && (
            <>
              {(snapshot.bankUsd.kind === 'invalid' || amountOrZero(snapshot.bankUsd) > 0) && (
                <div className="flex justify-between">
                  <dt>Bank charge</dt>
                  <dd className="font-mono">
                    <AmountText
                      amount={snapshot.bankUsd}
                      format={(amount) => formatMoney(amount, displayCurrency, locale)}
                    />
                  </dd>
                </div>
              )}
              <div className="flex justify-between border-t border-slate-100 pt-1 font-bold">
                <dt>
                  Exchange rate
                  {math.isEstimatedRate && rateDate !== null && (
                    <>
                      {' '}
                      {/* A date stays on one line. Text that didn't decode can be any length, so
                          it wraps: between words where it can, and inside a word that can't fit. */}
                      <span
                        className={
                          snapshot.rateDate.kind === 'invalid'
                            ? 'wrap-anywhere'
                            : 'whitespace-nowrap'
                        }
                      >
                        {`(${rateDate})`}
                      </span>
                      {snapshot.rateDate.kind === 'invalid' && <UnreadableNote what="date" />}
                    </>
                  )}
                </dt>
                <dd className="font-mono">
                  {formatRate(math.effectiveRate, locale)} {math.displayCurrency} / {math.currency}
                </dd>
              </div>
            </>
          )}
        </dl>
        <TotalNotice
          total={snapshot.total}
          items={snapshot.items}
          currency={math.currency}
          locale={locale}
        />
      </div>
    </section>
  );
}
