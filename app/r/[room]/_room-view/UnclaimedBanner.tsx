import { useId } from 'react';

import { formatMoney, type CurrencyCode } from '@/domain/money/currency';
import { type ClaimProgress, type ReceiptMath, claimProgress } from '@/domain/receipt/math';
import type { Participant, ReceiptItem } from '@/domain/receipt/roomSnapshot';

import { useViewerLocale } from './viewerLocale';

/** What computeReceiptMath leaves unassigned on top of the items. */
type Unassigned = Pick<ReceiptMath, 'unassignedTax' | 'unassignedServiceCharge' | 'unassignedTip'>;

type UnclaimedBannerProps = {
  readonly items: readonly ReceiptItem[];
  /** The room's participants, whose claims are the ones that count. */
  readonly participants: readonly Participant[];
  readonly currency: CurrencyCode;
  /**
   * The tax, service charge and tips no one is charged, in major units of `currency`, which show as
   * unclaimed.
   */
  readonly unassigned: Unassigned;
  readonly filter: 'all' | 'unclaimed' | 'mine';
  readonly onFilter: (filter: 'all' | 'unclaimed' | 'mine') => void;
};

export function UnclaimedBanner({
  items,
  participants,
  currency,
  unassigned,
  filter,
  onFilter,
}: UnclaimedBannerProps) {
  const { locale } = useViewerLocale();
  const progress = claimProgress(items, participants, currency);
  const statusId = useId();
  function formatAmount(amount: number) {
    return formatMoney(amount, currency, locale);
  }
  const label = claimedLabel(progress, unassigned, formatAmount);

  return (
    <section className="flex flex-wrap items-center justify-between gap-3">
      {/* min-h-6 keeps the chip's height when there's no chip, so the first item moves nothing. */}
      <div className="flex min-h-6 min-w-56 flex-1 items-center gap-3">
        {/* With no items there's nothing to claim, so the banner shows no bar, and a chip only
            for tax, a service charge or a tip no one is charged. min-w-16 keeps the bar in sight
            beside a long chip. The fill slides to a new value where the browser transitions it
            (Chrome, Safari), and jumps in Firefox, which sizes the fill in layout.
            Each prefixed pseudo-element is its own rule, since a browser drops a rule holding a
            selector it doesn't know. */}
        {progress !== null && (
          <progress
            aria-label="Claimed"
            aria-describedby={statusId}
            max={100}
            value={progress.percent}
            className="h-2 min-w-16 flex-1 appearance-none overflow-hidden rounded-full border-0 bg-slate-200 [&::-moz-progress-bar]:bg-emerald-500 [&::-webkit-progress-bar]:bg-slate-200 [&::-webkit-progress-value]:bg-emerald-500 [&::-webkit-progress-value]:transition-all"
          />
        )}
        {label !== null && (
          <span
            id={statusId}
            className="rounded-lg bg-amber-100 px-2.5 py-1 font-mono text-xs font-bold text-amber-900"
          >
            {label}
          </span>
        )}
      </div>
      <fieldset aria-label="Show items" className="flex gap-1 rounded-xl bg-slate-200 p-1">
        {(['all', 'unclaimed', 'mine'] as const).map((value) => (
          <button
            key={value}
            className={`rounded-lg px-3 py-1 text-xs font-bold capitalize ${filter === value ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
            aria-pressed={filter === value}
            onClick={() => onFilter(value)}
          >
            {value}
          </button>
        ))}
      </fieldset>
    </section>
  );
}

/**
 * What the chip says: what's still unclaimed, all claimed, or nothing, with no items and nothing
 * unassigned. What's unclaimed is the items' money, or, when only free items or discounts are
 * unclaimed, how many items are, and then any tax, service charge and tip no one is charged.
 */
function claimedLabel(
  progress: ClaimProgress | null,
  { unassignedTax, unassignedServiceCharge, unassignedTip }: Unassigned,
  formatAmount: (amount: number) => string,
): string | null {
  function named(amount: number, term: string) {
    return amount === 0 ? null : `${formatAmount(amount)} ${term}`;
  }
  const unclaimed = [
    progress === null ? null : unclaimedItemsText(progress, formatAmount),
    named(unassignedTax, 'tax'),
    named(unassignedServiceCharge, 'service charge'),
    named(unassignedTip, 'tip'),
  ].filter((part) => part !== null);
  if (unclaimed.length > 0) return `${unclaimed.join(' + ')} unclaimed`;
  return progress === null ? null : 'All claimed';
}

/** The items still unclaimed: their money, else how many there are, or null when none is. */
function unclaimedItemsText(
  progress: ClaimProgress,
  formatAmount: (amount: number) => string,
): string | null {
  // The percent reaches 100 only once every item is claimed.
  if (progress.percent === 100) return null;
  if (progress.unclaimed > 0) return formatAmount(progress.unclaimed);
  const count = progress.unclaimedItems;
  return `${count} ${count === 1 ? 'item' : 'items'}`;
}
