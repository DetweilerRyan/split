import { useId } from 'react';
import type { Participant, ReceiptItem } from '@/domain/receipt/roomSnapshot';
import { formatMoney } from '@/domain/money/currency';
import { claimedPercent, isClaimed } from '@/domain/receipt/math';

type UnclaimedBannerProps = {
  readonly items: readonly ReceiptItem[];
  /** The room's participants, whose claims are the ones that count. */
  readonly participants: readonly Participant[];
  /** The part of the items' total no participant has claimed, in major units of the currency. */
  readonly unclaimed: number;
  readonly currency: string;
  readonly filter: 'all' | 'unclaimed' | 'mine';
  readonly onFilter: (filter: 'all' | 'unclaimed' | 'mine') => void;
};

export function UnclaimedBanner({
  items,
  participants,
  unclaimed,
  currency,
  filter,
  onFilter,
}: UnclaimedBannerProps) {
  const percent = claimedPercent(items, participants, currency);
  const statusId = useId();
  const anyUnclaimed = items.some((item) => !isClaimed(item, participants));
  function formatAmount(amount: number) {
    return formatMoney(amount, currency);
  }

  return (
    <section className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-56 flex-1 items-center gap-3">
        {/* The fill slides to a new value where the browser transitions it (Chrome, Safari), and
            jumps in Firefox, which sizes the fill in layout. Each prefixed pseudo-element is its
            own rule, since a browser drops a rule holding a selector it doesn't know. */}
        {percent !== null && (
          <progress
            aria-label="Claimed"
            aria-describedby={statusId}
            max={100}
            value={percent}
            className="h-2 flex-1 appearance-none overflow-hidden rounded-full border-0 bg-slate-200 [&::-moz-progress-bar]:bg-emerald-500 [&::-webkit-progress-bar]:bg-slate-200 [&::-webkit-progress-value]:bg-emerald-500 [&::-webkit-progress-value]:transition-all"
          />
        )}
        <span
          id={statusId}
          className="rounded-lg bg-amber-100 px-2.5 py-1 font-mono text-xs font-bold text-amber-900"
        >
          {anyUnclaimed ? `${formatAmount(unclaimed)} unclaimed` : 'All claimed'}
        </span>
      </div>
      <div className="flex gap-1 rounded-xl bg-slate-200 p-1">
        {(['all', 'unclaimed', 'mine'] as const).map((value) => (
          <button
            key={value}
            className={`rounded-lg px-3 py-1 text-xs font-bold capitalize ${filter === value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
            onClick={() => onFilter(value)}
          >
            {value}
          </button>
        ))}
      </div>
    </section>
  );
}
