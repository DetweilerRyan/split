import { Pencil, Share2, Store, UserRound } from 'lucide-react';

import { type Participant, type WhoIsHereLetIn, shownName } from '@/domain/receipt/roomSnapshot';
import { mergeClasses } from '@/utils/mergeClasses';

import { ConnectionStatus } from '../ConnectionStatus';
import { ShownName } from '../ShownName';
import { MoreMenu } from './MoreMenu';
import { ShareButton } from './ShareButton';

/** What the bar calls closing the tip and rate panel, on its button and in its menu. */
const DONE = 'Done with tip and exchange rate';

type RoomBarProps = {
  /** Who you are in the room. */
  readonly you: Participant;
  readonly whoIsHere: WhoIsHereLetIn;
  /** Whether the tip and rate panel is open. */
  readonly tipAndRateOpen: boolean;
  readonly onIdentity: () => void;
  /** Opens the tip and rate panel, or closes it. */
  readonly onTipAndRate: () => void;
  readonly onShare: () => void;
  readonly onDetails: () => void;
  /** What times the wait before the room's status is announced. Pass the same one every render. */
  readonly scheduler: {
    /**
     * Calls `done` after `ms` milliseconds, a whole number from 0 to `MAX_DELAY_MS`. Returns a
     * function that cancels it, if it hasn't run.
     */
    readonly after: (ms: number, done: () => void) => () => void;
  };
  /** How long, in milliseconds, the room's status must stay the same before it's announced. */
  readonly statusSettlesMs: number;
  /** Where the caller places it, such as `sticky top-0`; merged with its own classes. */
  readonly className?: string | undefined;
};

/**
 * The room's slim bar, which stays in reach as the page scrolls: your name, Done while the tip
 * and rate panel is open, Share with the others' faces, and the ⋮ menu of every action. Under it, while the room is
 * offline, a message says changes will sync later. A screen reader hears the room's status, such as
 * how many people are here, once it has settled after a change. It has no backdrop filter, which
 * would make it the containing block of the menu's tap-catcher, so a tap below the bar wouldn't
 * close the menu.
 */
export function RoomBar({
  you,
  whoIsHere,
  tipAndRateOpen,
  onIdentity,
  onTipAndRate,
  onShare,
  onDetails,
  scheduler,
  statusSettlesMs,
  className,
}: RoomBarProps) {
  const actions = [
    {
      key: 'tipAndRate',
      label: tipAndRateOpen ? DONE : 'Tip and exchange rate',
      icon: <Pencil size={16} aria-hidden="true" />,
      onSelect: onTipAndRate,
    },
    {
      key: 'details',
      label: 'Restaurant details',
      hint: 'Address, phone and website',
      icon: <Store size={16} aria-hidden="true" />,
      onSelect: onDetails,
    },
    {
      key: 'share',
      label: 'Share room link',
      icon: <Share2 size={16} aria-hidden="true" />,
      onSelect: onShare,
    },
    {
      key: 'identity',
      label: 'Change who you are',
      hint: `You’re ${shownName(you)}`,
      icon: <UserRound size={16} aria-hidden="true" />,
      onSelect: onIdentity,
    },
  ];

  return (
    <header className={mergeClasses('border-b border-slate-200 bg-white/95', className)}>
      <div className="page-column flex items-center gap-1.5 py-2">
        {/* A long name truncates, keeping its number; the button's accessible name is still whole. */}
        <button
          type="button"
          className="mr-auto flex min-h-10 max-w-[150px] min-w-0 items-center rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-50"
          onClick={onIdentity}
        >
          <ShownName person={you} truncate />
        </button>
        {tipAndRateOpen && (
          <button
            type="button"
            aria-label={DONE}
            className="min-h-10 shrink-0 rounded-xl bg-slate-900 px-3.5 text-xs font-extrabold text-white transition-colors hover:bg-slate-700"
            onClick={onTipAndRate}
          >
            Done
          </button>
        )}
        <ShareButton whoIsHere={whoIsHere} onShare={onShare} />
        <MoreMenu actions={actions} />
      </div>
      <ConnectionStatus
        whoIsHere={whoIsHere}
        scheduler={scheduler}
        statusSettlesMs={statusSettlesMs}
      />
    </header>
  );
}
