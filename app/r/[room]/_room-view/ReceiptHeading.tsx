import { CalendarDays, MapPin } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';

import { purchaseDayText } from '@/domain/receipt/mealInfo';
import type { RoomSnapshot } from '@/domain/receipt/roomSnapshot';
import { mergeClasses } from '@/utils/mergeClasses';

import { UnreadableNote } from './UnreadableNote';
import { useViewerLocale } from './viewerLocale';

type ReceiptHeadingProps = {
  /**
   * Whether focus moves to the heading as it shows, as when the room replaces the joining screen.
   * Read only as it first shows.
   */
  readonly focusOnShow?: boolean | undefined;
  /** The restaurant's name, which the receipt is titled by. */
  readonly title: string;
  readonly mealType: string;
  readonly purchasedAt: RoomSnapshot['purchasedAt'];
  readonly address: string;
  /** Opens the restaurant's details: its phone, website and directions. */
  readonly onDetails: () => void;
  /** Where the caller places it; merged with its own classes. */
  readonly className?: string | undefined;
};

/**
 * The top of the room's page: one heading naming the meal and the restaurant, such as "Late dinner
 * at" over "Trattoria Luigi del Porto Vecchio", then when it was, where, and a link to the
 * restaurant's details. It sits on the page's background, with no card, and scrolls away under the
 * bar. A line the receipt has nothing for is left out.
 */
export function ReceiptHeading({
  title,
  mealType,
  purchasedAt,
  address,
  onDetails,
  className,
  focusOnShow = false,
}: ReceiptHeadingProps) {
  const { locale, timeZone } = useViewerLocale();
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  // Read only as it first shows, so a heading that's already up never takes focus.
  const focusesAsItShows = useRef(focusOnShow);
  useEffect(() => {
    if (focusesAsItShows.current) headingRef.current?.focus();
  }, []);
  const when = purchaseDayText(purchasedAt, locale, timeZone);

  return (
    <section
      aria-labelledby={headingId}
      className={mergeClasses('page-column flex flex-col gap-1.5 pt-4 pb-2.5', className)}
    >
      <h1
        id={headingId}
        ref={headingRef}
        tabIndex={-1}
        className="text-3xl leading-[1.15] font-extrabold tracking-[-0.01em] text-pretty break-words text-slate-900 outline-none"
      >
        {mealType !== '' && (
          <>
            <span className="mb-0.5 block font-display text-4xl leading-[1.1] font-semibold tracking-normal text-indigo-700 italic">
              {mealType} at
            </span>{' '}
          </>
        )}
        {title}
      </h1>
      {when !== null && (
        <p className="mt-1 flex items-center gap-2 text-[15px] font-semibold text-slate-700">
          <CalendarDays size={16} className="shrink-0" aria-hidden="true" />
          <span>
            {when}
            {purchasedAt.kind === 'invalid' && <UnreadableNote what="date" />}
          </span>
        </p>
      )}
      {address !== '' && (
        <p className="flex items-center gap-2 text-[15px] text-slate-600">
          <MapPin size={16} className="shrink-0" aria-hidden="true" />
          <span className="min-w-0 break-words">{address}</span>
        </p>
      )}
      <button
        type="button"
        className="inline-flex min-h-8 items-center self-start text-[13px] font-bold text-indigo-600 underline-offset-2 hover:underline"
        onClick={onDetails}
      >
        Phone, website and directions
      </button>
    </section>
  );
}
