import { CalendarDays, ChevronRight, Pencil, Share2, Users } from 'lucide-react';
import { purchaseTimeText } from '@/domain/receipt/mealInfo';
import type { Participant, RoomSnapshot } from '@/domain/receipt/roomSnapshot';
import { mergeClasses } from '@/utils/mergeClasses';
import { whoIsHereDisplay } from './whoIsHereDisplay';
import { useViewerLocale } from '../viewerLocale';

type AppBarProps = {
  /** The receipt it names, when it was bought and which meal it was. */
  readonly title: string;
  readonly purchasedAt: RoomSnapshot['purchasedAt'];
  readonly mealType: string;
  /** Who's in the room with you, and how it's connected. */
  readonly whoIsHere: RoomSnapshot['whoIsHere'];
  /** Who you are in the room, or `null` before you choose. */
  readonly you: Participant | null;
  readonly editing: boolean;
  readonly onDetails: () => void;
  readonly onIdentity: () => void;
  readonly onEdit: () => void;
  readonly onShare: () => void;
  /** Where the caller places it, such as `sticky top-0`; merged with its own classes. */
  readonly className?: string | undefined;
};

/** The room's bar: the receipt it's for, who you are, the edit and share actions, and the connection. */
export function AppBar({
  title,
  purchasedAt,
  mealType,
  whoIsHere,
  you,
  editing,
  onDetails,
  onIdentity,
  onEdit,
  onShare,
  className,
}: AppBarProps) {
  const { locale } = useViewerLocale();
  const when = purchaseTimeText(purchasedAt, locale);
  const initial = title.trim().charAt(0).toUpperCase();
  const { label: statusLabel, indicatorColor, textColor } = whoIsHereDisplay(whoIsHere);
  // You and the others here, while the room can tell who's online.
  const online =
    whoIsHere.status === 'online' || whoIsHere.status === 'reconnecting'
      ? whoIsHere.here.length + 1
      : 0;

  return (
    <header
      className={mergeClasses(
        'border-b border-slate-200 bg-white/95 shadow-xs backdrop-blur-sm',
        className,
      )}
    >
      <div className="page-column py-3">
        <div className="flex items-center justify-between gap-2">
          {/* The receipt takes the room the actions leave, but never less than its initial and a
              letter or two of its title. A long name truncates before the title shrinks below that,
              and "Who are you?" stays whole on a 320px screen. */}
          <div className="flex min-w-22 flex-1 items-center gap-2">
            {/* The button is named by what it shows, so people who speak or see its label can find
                it (WCAG 2.5.3, Label in Name); the hidden suffix says what it opens. */}
            <button
              type="button"
              className="flex min-w-0 items-center gap-2 rounded-xl py-0.5 pr-1 text-left active:bg-slate-100"
              onClick={onDetails}
            >
              <span
                className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-indigo-600 font-extrabold text-white"
                aria-hidden="true"
              >
                {initial !== '' ? initial : '¤'}
              </span>
              <span className="min-w-0">
                <span className="flex items-center gap-0.5">
                  <span className="truncate leading-tight font-extrabold text-slate-900">
                    {title}
                  </span>
                  <ChevronRight size={16} className="shrink-0 text-slate-400" aria-hidden="true" />
                </span>
                <span className="flex items-center gap-1 truncate text-xs text-slate-600">
                  <CalendarDays size={12} className="shrink-0" aria-hidden="true" />
                  <span className="truncate">{when ?? 'Date not on receipt'}</span>
                </span>
                {mealType !== '' && (
                  <span className="block truncate text-xs font-semibold text-indigo-600">
                    {mealType}
                  </span>
                )}
                <span className="sr-only">(restaurant details)</span>
              </span>
            </button>
          </div>
          <div className="flex min-w-0 items-center gap-1.5">
            {/* A long name truncates; the button's accessible name is still the whole name. */}
            <button className="button-secondary max-w-28 min-w-0 sm:max-w-48" onClick={onIdentity}>
              <span className="truncate">{you?.name ?? 'Who are you?'}</span>
            </button>
            <button
              aria-label={editing ? 'Done editing receipt' : 'Edit receipt'}
              className="button-secondary shrink-0 px-2 sm:px-3"
              onClick={onEdit}
            >
              <Pencil size={14} />{' '}
              <span className="hidden sm:inline">{editing ? 'Done' : 'Edit'}</span>
            </button>
            {/* Below `sm`, Share shows only its icon, as Edit does, which leaves the name more room. */}
            <button
              aria-label="Share"
              className="button-primary min-h-8 shrink-0"
              onClick={onShare}
            >
              <Share2 size={14} /> <span className="hidden sm:inline">Share</span>
            </button>
          </div>
        </div>
        <div
          className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2"
          aria-label={`Liveblocks ${statusLabel.toLowerCase()}, ${online} connections online`}
          // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- <output> is for the result of a calculation; this is the connection's state.
          role="status"
        >
          <span className="inline-flex min-w-0 items-center gap-1.5 text-xs">
            <span className={`h-2 w-2 shrink-0 rounded-full ${indicatorColor}`} />
            <span className="font-bold text-slate-700">Liveblocks</span>
            <span className="text-slate-400" aria-hidden="true">
              ·
            </span>
            <span className={`truncate ${textColor}`}>{statusLabel}</span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 text-xs text-slate-600">
            <Users size={14} />
            <span>{online} online</span>
          </span>
        </div>
      </div>
    </header>
  );
}
