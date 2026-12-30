import { ViewTransition, useId } from 'react';

import { formatRate } from '@/domain/money/amount';
import { type CurrencyCode, formatMoney } from '@/domain/money/currency';
import { rateDateText } from '@/domain/money/rateDate';
import { type PersonTotal, type ReceiptMath, computeReceiptMath } from '@/domain/receipt/math';
import type { ParticipantId } from '@/domain/receipt/participantId';
import { showsCharge } from '@/domain/receipt/receiptTotal';
import type { Participant, RoomSnapshot } from '@/domain/receipt/roomSnapshot';

import type { AnimationFrames } from './animationFrames';
import { ShownName } from './ShownName';
import { UnreadableNote } from './UnreadableNote';
import { usePeopleInPlace } from './usePeopleInPlace';
import { useViewerLocale } from './viewerLocale';

type ParticipantCardsProps = {
  readonly snapshot: RoomSnapshot;
  /** The people removed on this phone, whose cards close up rather than leave a gap. */
  readonly removedHere: readonly ParticipantId[];
  /** What times the cards' waits, as `usePeopleInPlace` says. Pass the same one on every render. */
  readonly scheduler: {
    /** The time in milliseconds on a monotonic clock, which only measures how long passed. */
    readonly now: () => number;
    /**
     * Calls `done` after `ms` milliseconds, a whole number from 0 to `MAX_DELAY_MS`. Returns a
     * function that cancels it, if it hasn't run.
     */
    readonly after: (ms: number, done: () => void) => () => void;
  };
  /** What times the cards' measurements, as `usePeopleInPlace` says. Pass the same one on every render. */
  readonly frames: AnimationFrames;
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

type PersonCardProps = {
  readonly name: Participant['name'];
  /** The number shown after their name, as `ShownName` shows it, or `null` for none. */
  readonly number: Participant['number'];
  readonly totals: PersonTotal;
  readonly snapshot: RoomSnapshot;
  readonly math: ReceiptMath;
};

/**
 * A person's card: their name, what makes up their part, and what they owe. Its props are the
 * room's own values, never one made for it, so it renders again only when they change. A render
 * inside a `<ViewTransition>` during a transition counts as an update, which plays.
 */
function PersonCard({ name, number, totals, snapshot, math }: PersonCardProps) {
  const { locale } = useViewerLocale();
  function fmt(amount: number) {
    return formatMoney(amount, math.currency, locale);
  }
  return (
    <article className="rounded-2xl border border-slate-200 bg-slate-50 p-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-bold text-slate-900">
            <ShownName person={{ name, number }} />
          </h3>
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
        <div className="text-right font-mono font-medium">
          {totals.converted !== null && math.displayCurrency !== null ? (
            <>
              <p className="font-bold text-indigo-700">
                {formatMoney(totals.converted, math.displayCurrency, locale)}
                {math.isEstimatedRate ? ' est.' : ''}
              </p>
              <p className="text-xs text-slate-500">{fmt(totals.total)}</p>
            </>
          ) : (
            <p className="font-bold text-indigo-700">{fmt(totals.total)}</p>
          )}
        </div>
      </div>
    </article>
  );
}

/**
 * Each person's card, in the room's order. Others' changes animate without moving what the person
 * reads, as `usePeopleInPlace` says: each card is a `<ViewTransition>`, directly inside the list's
 * `map`, as React's list pattern asks. A card shows what its person owes now; the room a removed
 * person leaves holds their card as it last was, unseen, so it keeps its height.
 */
export function ParticipantCards({
  snapshot,
  removedHere,
  scheduler,
  frames,
}: ParticipantCardsProps) {
  const { locale } = useViewerLocale();
  const math = computeReceiptMath(snapshot);
  const headingId = useId();
  const people = snapshot.participants.flatMap(({ id, name, number }) => {
    const totals = math.perPerson[id];
    return totals === undefined ? [] : [{ id, name, number, totals }];
  });
  // What arrives before the room's first answer counts as the screen loading.
  const { rows, motion, gapMotion, listRef } = usePeopleInPlace(people, {
    loading: snapshot.copy !== 'current',
    removedHere,
    scheduler,
    frames,
  });
  return (
    <section className="card p-4" aria-labelledby={headingId}>
      <h2 id={headingId} className="mb-3 font-extrabold text-slate-900">
        Per-person totals
      </h2>
      {snapshot.participants.length === 0 && <p className="sr-only">Nobody's on the bill yet.</p>}
      <div ref={listRef} className="flex flex-col gap-3">
        {rows.map(({ kind, person }) =>
          kind === 'person' ? (
            <ViewTransition key={person.id} {...motion}>
              {/* React counts a rounded element beside one that moved as changed, since it may
                  clip what it holds, so the row React measures is this square box. */}
              <div>
                <PersonCard
                  name={person.name}
                  number={person.number}
                  totals={math.perPerson[person.id] ?? person.totals}
                  snapshot={snapshot}
                  math={math}
                />
              </div>
            </ViewTransition>
          ) : (
            <ViewTransition key={`gap:${person.id}`} {...gapMotion}>
              <div data-gap={person.id} inert className="invisible">
                <PersonCard
                  name={person.name}
                  number={person.number}
                  totals={person.totals}
                  snapshot={snapshot}
                  math={math}
                />
              </div>
            </ViewTransition>
          ),
        )}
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
