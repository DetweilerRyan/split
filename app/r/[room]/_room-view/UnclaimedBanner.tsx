import { useId } from 'react';
import type { Participant, ReceiptItem } from '@/domain/receipt/roomSnapshot';
import { formatMoney, type CurrencyCode } from '@/domain/money/currency';
import { type ClaimProgress, claimProgress } from '@/domain/receipt/math';

type UnclaimedBannerProps = {
  readonly items: readonly ReceiptItem[];
  /** The room's participants, whose claims are the ones that count. */
  readonly participants: readonly Participant[];
  readonly currency: CurrencyCode;
  readonly filter: 'all' | 'unclaimed' | 'mine';
  readonly onFilter: (filter: 'all' | 'unclaimed' | 'mine') => void;
};

export function UnclaimedBanner({
  items,
  participants,
  currency,
  filter,
  onFilter,
}: UnclaimedBannerProps) {
  const progress = claimProgress(items, participants, currency);
  const statusId = useId();
  function formatAmount(amount: number) {
    return formatMoney(amount, currency);
  }

  return (
    <section className="flex flex-wrap items-center justify-between gap-3">
      {/* min-h-6 keeps the chip's height when there's no chip, so the first item moves nothing. */}
      <div className="flex min-h-6 min-w-56 flex-1 items-center gap-3">
        {/* With no items there's nothing to claim, so the banner shows neither bar nor chip.
            The fill slides to a new value where the browser transitions it (Chrome, Safari), and
            jumps in Firefox, which sizes the fill in layout. Each prefixed pseudo-element is its
            own rule, since a browser drops a rule holding a selector it doesn't know. */}
        {progress !== null && (
          <>
            <progress
              aria-label="Claimed"
              aria-describedby={statusId}
              max={100}
              value={progress.percent}
              className="h-2 flex-1 appearance-none overflow-hidden rounded-full border-0 bg-slate-200 [&::-moz-progress-bar]:bg-emerald-500 [&::-webkit-progress-bar]:bg-slate-200 [&::-webkit-progress-value]:bg-emerald-500 [&::-webkit-progress-value]:transition-all"
            />
            <span
              id={statusId}
              className="rounded-lg bg-amber-100 px-2.5 py-1 font-mono text-xs font-bold text-amber-900"
            >
              {/* The percent reaches 100 only once every item is claimed. */}
              {claimedLabel(progress, formatAmount)}
            </span>
          </>
        )}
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

/**
 * What the chip says: all claimed, the money still unclaimed, or, when only free items or discounts
 * are unclaimed, how many items are.
 */
function claimedLabel(progress: ClaimProgress, formatAmount: (amount: number) => string): string {
  if (progress.percent === 100) return 'All claimed';
  if (progress.unclaimed > 0) return `${formatAmount(progress.unclaimed)} unclaimed`;
  const count = progress.unclaimedItems;
  return `${count} ${count === 1 ? 'item' : 'items'} unclaimed`;
}
