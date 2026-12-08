import { Info } from 'lucide-react';
import { amountOrZero, formatRate } from '@/domain/money/amount';
import { type CurrencyCode, formatMoney } from '@/domain/money/currency';
import { computeReceiptMath } from '@/domain/receipt/math';
import { totalMismatch } from '@/domain/receipt/receiptTotal';
import { rateDateText } from '@/domain/money/rateDate';
import type { RoomSnapshot } from '@/domain/receipt/roomSnapshot';
import { AmountText } from './AmountText';
import { UnreadableNote } from './UnreadableNote';

type ReceiptSummaryProps = {
  readonly snapshot: RoomSnapshot;
  readonly onCopySummary: () => void;
};

type TotalRowProps = {
  readonly total: RoomSnapshot['total'];
  readonly items: RoomSnapshot['items'];
  readonly currency: CurrencyCode;
};

/**
 * The printed total, when the room has one, with a notice when the items no longer add up to it.
 * A room made before rooms stored a total has none, so it shows nothing.
 */
function TotalRow({ total, items, currency }: TotalRowProps) {
  if (total.kind === 'empty') return null;
  const mismatch =
    total.kind === 'valid'
      ? totalMismatch(
          items.map((item) => amountOrZero(item.eur)),
          total.value,
          currency,
        )
      : null;
  return (
    <div className="flex flex-wrap justify-between gap-x-2">
      <dt>Receipt total</dt>
      <dd className="font-mono">
        <AmountText amount={total} format={(amount) => formatMoney(amount, currency)} />
      </dd>
      {mismatch !== null && (
        <dd className="flex basis-full items-start gap-1 text-xs text-amber-800">
          <Info size={12} className="mt-0.5 shrink-0" aria-hidden="true" />
          {`Items add up to ${formatMoney(mismatch.itemsSum, currency)}; receipt total is ${formatMoney(mismatch.total, currency)}.`}
        </dd>
      )}
    </div>
  );
}

/** The receipt's totals, and the exchange rate while it's shown in another currency. */
export function ReceiptSummary({ snapshot, onCopySummary }: ReceiptSummaryProps) {
  const math = computeReceiptMath(snapshot);
  const { displayCurrency } = math;
  const rateDate = rateDateText(snapshot.rateDate);
  return (
    <section className="card space-y-3 p-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-extrabold text-slate-900">{snapshot.title}</h2>
          <p className="text-xs text-slate-500">Live receipt split</p>
        </div>
        <button className="button-secondary" onClick={onCopySummary}>
          Copy summary
        </button>
      </div>
      <dl className="space-y-1 border-t border-slate-100 pt-3 text-sm">
        <div className="flex justify-between">
          <dt>Currency</dt>
          <dd className="font-mono">{math.currency}</dd>
        </div>
        <div className="flex justify-between">
          <dt>Items subtotal</dt>
          <dd className="font-mono font-bold">{formatMoney(math.itemsSubtotal, math.currency)}</dd>
        </div>
        <TotalRow total={snapshot.total} items={snapshot.items} currency={math.currency} />
        <div className="flex justify-between">
          <dt>Card total</dt>
          <dd className="font-mono">{formatMoney(math.cardTotal, math.currency)}</dd>
        </div>
        {displayCurrency !== null && math.effectiveRate !== null && (
          <>
            {(snapshot.bankUsd.kind === 'invalid' || amountOrZero(snapshot.bankUsd) > 0) && (
              <div className="flex justify-between">
                <dt>Bank charge</dt>
                <dd className="font-mono">
                  <AmountText
                    amount={snapshot.bankUsd}
                    format={(amount) => formatMoney(amount, displayCurrency)}
                  />
                </dd>
              </div>
            )}
            <div className="flex justify-between border-t border-slate-100 pt-1 font-bold">
              <dt>
                Exchange rate
                {math.isEstimatedRate && rateDate !== null && (
                  <>
                    {` (${rateDate})`}
                    {snapshot.rateDate.kind === 'invalid' && <UnreadableNote what="date" />}
                  </>
                )}
              </dt>
              <dd className="font-mono">
                {formatRate(math.effectiveRate)} {math.displayCurrency} / {math.currency}
              </dd>
            </div>
          </>
        )}
      </dl>
    </section>
  );
}
