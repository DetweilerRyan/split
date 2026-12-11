import { useId } from 'react';
import type { RoomSnapshot } from '@/domain/receipt/roomSnapshot';
import { formatRate } from '@/domain/money/amount';
import { type CurrencyCode, formatMoney } from '@/domain/money/currency';
import { rateDateText } from '@/domain/money/rateDate';
import { computeReceiptMath } from '@/domain/receipt/math';
import { showsCharge } from '@/domain/receipt/receiptTotal';
import { UnreadableNote } from './UnreadableNote';
import { useViewerLocale } from './viewerLocale';

type ParticipantCardsProps = {
  readonly snapshot: RoomSnapshot;
};

/** Says which day a stored rate is from, with a note when that day couldn't be read. */
function RateOf({ rateDate }: Pick<RoomSnapshot, 'rateDate'>) {
  return (
    <>
      {`rate of ${rateDateText(rateDate) ?? 'unknown date'}`}
      {rateDate.kind === 'invalid' && <UnreadableNote what="date" />}
    </>
  );
}

type AddedChargePartProps = {
  /** What the receipt adds, as a person's part of it reads, such as "tax". */
  readonly term: string;
  /** The receipt's amount of it, as the room stores it. */
  readonly amount: RoomSnapshot['tax'];
  /** The person's part of it, in major units of the receipt's currency. */
  readonly part: number;
  readonly currency: CurrencyCode;
  readonly format: (amount: number) => string;
};

/**
 * A person's part of the receipt's tax or service charge, after the items they claim, or nothing
 * when the receipt has none. It's marked when the receipt's amount didn't decode, which counts as
 * 0.
 */
function AddedChargePart({ term, amount, part, currency, format }: AddedChargePartProps) {
  if (!showsCharge(amount, currency)) return null;
  return (
    <>
      {` · ${term} ${format(part)}`}
      {amount.kind === 'invalid' && <UnreadableNote what={term} />}
    </>
  );
}

export function ParticipantCards({ snapshot }: ParticipantCardsProps) {
  const { locale } = useViewerLocale();
  const math = computeReceiptMath(snapshot);
  const headingId = useId();
  return (
    <section className="card p-4" aria-labelledby={headingId}>
      <h2 id={headingId} className="mb-3 font-extrabold text-slate-900">
        Per-person totals
      </h2>
      {snapshot.participants.length === 0 && <p className="sr-only">Nobody's on the bill yet.</p>}
      <div className="space-y-3">
        {snapshot.participants.map((participant) => {
          const totals = math.perPerson[participant.id];
          if (totals === undefined) return null;
          function fmt(amount: number) {
            return formatMoney(amount, math.currency, locale);
          }
          return (
            <article
              key={participant.id}
              className="rounded-2xl border border-slate-200 bg-slate-50 p-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-bold text-slate-900">{participant.name}</h3>
                  <p className="text-xs text-slate-500">
                    Items {fmt(totals.itemsSubtotal)}
                    <AddedChargePart
                      term="tax"
                      amount={snapshot.tax}
                      part={totals.taxShare}
                      currency={math.currency}
                      format={fmt}
                    />
                    <AddedChargePart
                      term="service charge"
                      amount={snapshot.serviceCharge}
                      part={totals.serviceChargeShare}
                      currency={math.currency}
                      format={fmt}
                    />{' '}
                    · tips {fmt(totals.cardTipShare + totals.cashTipShare)}
                    {math.unreadableTips.map((tip) => (
                      <UnreadableNote key={tip} what={`${tip} tip`} />
                    ))}
                  </p>
                </div>
                <div className="text-right font-mono">
                  {totals.converted !== null && math.displayCurrency !== null ? (
                    <>
                      <p className="font-extrabold text-indigo-700">
                        {formatMoney(totals.converted, math.displayCurrency, locale)}
                        {math.isEstimatedRate ? ' est.' : ''}
                      </p>
                      <p className="text-xs text-slate-500">{fmt(totals.total)}</p>
                    </>
                  ) : (
                    <p className="font-extrabold text-indigo-700">{fmt(totals.total)}</p>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>
      {math.displayCurrency !== null && math.effectiveRate !== null && (
        <p className="mt-3 text-xs text-slate-500">
          Rate: 1 {math.currency} = {formatRate(math.effectiveRate, locale)} {math.displayCurrency}{' '}
          ·{' '}
          {math.isEstimatedRate ? <RateOf rateDate={snapshot.rateDate} /> : 'based on bank charge'}
        </p>
      )}
    </section>
  );
}
