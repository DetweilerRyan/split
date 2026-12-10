import { Pencil, Share2, Store, UserRound } from 'lucide-react';
import type { Participant, RoomSnapshot } from '@/domain/receipt/roomSnapshot';
import { mergeClasses } from '@/utils/mergeClasses';
import { getConnectionStatusDisplay } from './connectionStatus';
import type { Other } from './faceStack';
import { MoreMenu } from './MoreMenu';
import { ShareButton } from './ShareButton';

type RoomBarProps = {
  /** Who you are in the room, or `null` before you choose. */
  readonly you: Participant | null;
  /** The other people online in the room, in the order they arrived. */
  readonly others: readonly Other[];
  readonly connection: RoomSnapshot['connection'];
  readonly editing: boolean;
  readonly onIdentity: () => void;
  readonly onEdit: () => void;
  readonly onShare: () => void;
  readonly onDetails: () => void;
  /** Where the caller places it, such as `sticky top-0`; merged with its own classes. */
  readonly className?: string | undefined;
};

/**
 * The room's slim bar, which stays in reach as the page scrolls: your name, Done while editing,
 * Share with the others' faces, and the ⋮ menu of every action. Under it, while the room is
 * offline, a message says changes will sync later. It has no backdrop filter, which would make it
 * the containing block of the menu's tap-catcher, so a tap below the bar wouldn't close the menu.
 */
export function RoomBar({
  you,
  others,
  connection,
  editing,
  onIdentity,
  onEdit,
  onShare,
  onDetails,
  className,
}: RoomBarProps) {
  const { offline } = getConnectionStatusDisplay(connection.status);
  const actions = [
    {
      key: 'edit',
      label: editing ? 'Done editing receipt' : 'Edit receipt',
      icon: <Pencil size={16} aria-hidden="true" />,
      onSelect: onEdit,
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
      hint: you === null ? undefined : `You’re ${you.name}`,
      icon: <UserRound size={16} aria-hidden="true" />,
      onSelect: onIdentity,
    },
  ];

  return (
    <header className={mergeClasses('border-b border-slate-200 bg-white/95', className)}>
      <div className="page-column flex items-center gap-1.5 py-2">
        {/* A long name truncates; the button's accessible name is still the whole name. */}
        <button
          type="button"
          className="mr-auto min-h-10 max-w-[150px] min-w-0 truncate rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-50"
          onClick={onIdentity}
        >
          {you?.name ?? 'Who are you?'}
        </button>
        {editing && (
          <button
            type="button"
            aria-label="Done editing receipt"
            className="min-h-10 shrink-0 rounded-xl bg-slate-900 px-3.5 text-xs font-extrabold text-white transition-colors hover:bg-slate-700"
            onClick={onEdit}
          >
            Done
          </button>
        )}
        <ShareButton others={others} connection={connection} onShare={onShare} />
        <MoreMenu actions={actions} />
      </div>
      {/* Present while online too, though hidden, so a screen reader hears the message arrive. */}
      <div
        className={`grid transition-[grid-template-rows,opacity,visibility] duration-450 motion-reduce:transition-none ${offline ? 'visible grid-rows-[1fr] opacity-100' : 'invisible grid-rows-[0fr] opacity-0'}`}
      >
        <div className="overflow-hidden">
          {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- <output> is for the result of a calculation; this is the connection's state. */}
          <p role="status" className="border-t border-slate-200 bg-slate-50">
            <span className="page-column block py-2 text-xs font-semibold text-slate-700">
              Offline. Your changes will sync when you reconnect.
            </span>
          </p>
        </div>
      </div>
    </header>
  );
}
