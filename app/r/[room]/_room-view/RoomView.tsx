import { type ReactNode, useState } from 'react';

import type {
  Participant,
  ParticipantId,
  RoomSnapshot,
  WhoIsHereLetIn,
} from '@/domain/receipt/roomSnapshot';
import type { RoomId } from '@/domain/room/roomId';

import type { JoiningRoom, Remembering } from './_joining-screen/JoiningScreen';
import { joiningRoom } from './joiningRoom';
import { ToastContext } from './Toast';
import { useIdentity } from './useIdentity';
import { useReceiptStore } from './useReceiptStore';
import { useRememberedName } from './useRememberedName';
import { useSharing } from './useSharing';
import { useToast } from './useToast';

/** What each sheet the room shows is given: `Sheet`'s `open`, `onClose` and `onGone`. */
type DialogProps = {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onGone: () => void;
};

/**
 * What a room renders, in its own terms: each slot is a render function given only the props the
 * room computes, or an element it only shows. Its composition root renders the real components from
 * them, adding any props of its own; a test renders fakes, to check only how the room wires them.
 */
export type RoomSlots = {
  /**
   * The slim bar that stays in reach as the page scrolls: who you are, Done while editing, Share
   * with who's here, and the menu of the room's actions.
   */
  readonly bar: (props: {
    /** Where the bar sits: it sticks to the top of the page. */
    readonly className: string;
    readonly whoIsHere: WhoIsHereLetIn;
    readonly you: Participant;
    readonly editing: boolean;
    readonly onDetails: () => void;
    readonly onIdentity: () => void;
    readonly onEdit: () => void;
    readonly onShare: () => void;
  }) => ReactNode;
  /** The page behind everything under the bar, which shows when the room is offline. */
  readonly background: (props: {
    readonly className: string;
    readonly whoIsHere: WhoIsHereLetIn;
    readonly children: ReactNode;
  }) => ReactNode;
  /** The top of the page, which scrolls away: the meal, the restaurant, when and where. */
  readonly heading: (props: {
    /** Whether focus moves to the heading as it shows, as it does once you've joined. */
    readonly focusOnShow: boolean;
    readonly title: string;
    readonly mealType: string;
    readonly purchasedAt: RoomSnapshot['purchasedAt'];
    readonly address: string;
    readonly onDetails: () => void;
  }) => ReactNode;
  /** The card that invites the table in with the room's code and link. */
  readonly invite: (props: { readonly url: string; readonly onShare: () => void }) => ReactNode;
  /** The receipt's items: how much is unclaimed, and the items to claim, or to edit while editing. */
  readonly items: (props: {
    readonly you: Participant;
    /** Claiming, or editing with the editor shown between the items' progress and their list. */
    readonly mode:
      | { readonly kind: 'claiming' }
      | { readonly kind: 'editing'; readonly editor: ReactNode };
  }) => ReactNode;
  /** Editing the receipt's details, currencies and new items, shown while editing. */
  readonly editor: (props: { readonly notify: (message: string) => void }) => ReactNode;
  /** The receipt's totals. */
  readonly summary: (props: {
    readonly snapshot: RoomSnapshot;
    readonly onCopySummary: () => void;
  }) => ReactNode;
  /** What each person pays. */
  readonly people: (props: {
    readonly snapshot: RoomSnapshot;
    /** The people removed on this phone, whom the cards close up after, leaving no gap. */
    readonly removedHere: readonly ParticipantId[];
  }) => ReactNode;
  readonly identityModal: (
    props: DialogProps & {
      readonly participants: readonly Participant[];
      readonly activeId: ParticipantId | null;
      readonly onSelect: (id: ParticipantId) => void;
      readonly onAdd: (name: string) => void;
      readonly onRemove: (id: ParticipantId) => void;
    },
  ) => ReactNode;
  readonly restaurantModal: (
    props: DialogProps & {
      readonly title: string;
      readonly purchasedAt: RoomSnapshot['purchasedAt'];
      readonly mealType: string;
      readonly address: string;
      readonly phone: RoomSnapshot['phone'];
      readonly website: RoomSnapshot['website'];
    },
  ) => ReactNode;
  readonly shareModal: (
    props: DialogProps & {
      readonly url: string;
      readonly onCopy: () => void;
    },
  ) => ReactNode;
  /** Shows the message in `ToastContext`, which the room provides, while no sheet is up. */
  readonly toast: ReactNode;
  /**
   * What the room shows in place of everything else until this phone has said who it is: the
   * joining screen, with the room as it shows it, and the ways to join.
   */
  readonly joining: (props: {
    readonly room: JoiningRoom;
    /** The name this phone remembers from joining another receipt, or `null` for none. */
    readonly rememberedName: string | null;
    /** Whether this phone has heard from the room since it opened: its first sync. */
    readonly roomAnswered: boolean;
    /** Joins as someone already on the receipt, remembering their name on this phone or not. */
    readonly onJoinAs: (id: ParticipantId, remembering: Remembering) => void;
    /** Joins with a name nobody on the receipt has, adding them, remembering it or not. */
    readonly onJoinWithNewName: (name: string, remembering: Remembering) => void;
  }) => ReactNode;
  /** What the room shows in place of everything else once a full room has turned your phone away. */
  readonly full: ReactNode;
};

/** The receipt store the room reads, and what its hooks need of it, in its own terms. */
export type RoomStore = {
  readonly subscribe: (listener: () => void) => () => void;
  readonly getSnapshot: () => RoomSnapshot;
  readonly addParticipant: (name: string) => Participant | null;
  readonly removeParticipant: (id: ParticipantId) => void;
};

/** The room's store, and who you are to its peers, in the room's own terms. */
export type RoomConnection = {
  readonly store: RoomStore;
  readonly setIdentity: (
    identity: {
      readonly id: ParticipantId;
      readonly name: string;
      readonly colorIdx: number;
    } | null,
  ) => void;
};

/**
 * What the room reaches outside itself for. Its composition root passes the real ones. Pass the
 * same ones on every render.
 */
export type RoomViewDeps = {
  /** The room's store and presence. */
  readonly connection: RoomConnection;
  /**
   * Where the room's link and summary are copied to: the system clipboard, which is missing
   * outside a secure context.
   */
  readonly clipboard: Pick<Clipboard, 'writeText'> | undefined;
  /** What times the toast. */
  readonly scheduler: {
    /** The time in milliseconds on a monotonic clock, which only measures how long passed. */
    readonly now: () => number;
    /**
     * Calls `done` after `ms` milliseconds, a whole number from 0 to `MAX_DELAY_MS`. Returns a
     * function that cancels it, if it hasn't run.
     */
    readonly after: (ms: number, done: () => void) => () => void;
  };
  /** The identity you last used in each room, kept on this device. */
  readonly savedIdentity: {
    readonly read: (roomId: RoomId) => ParticipantId | null;
    readonly save: (roomId: RoomId, id: ParticipantId) => void;
    readonly subscribe: (roomId: RoomId, onChange: () => void) => () => void;
  };
  /**
   * The one name this phone remembers across rooms, kept on this device: read as a name someone
   * can join with, or `null`, and saved, forgotten and followed.
   */
  readonly rememberedName: {
    readonly read: () => string | null;
    readonly save: (name: string) => void;
    readonly forget: () => void;
    readonly subscribe: (onChange: () => void) => () => void;
  };
};

type RoomViewProps = {
  readonly roomId: RoomId;
  /** The address the page is served from, such as `https://split.example`, which the link uses. */
  readonly origin: string;
  /** How long, in milliseconds, a toast stays up while nobody holds it by hovering. */
  readonly toastMs: number;
  readonly slots: RoomSlots;
  readonly deps: RoomViewDeps;
};

/**
 * A receipt room: its bar, then on its background the receipt's heading, the invite card, the items
 * and totals, and the dialogs they open. It lays its slots out, and holds what crosses them: who
 * you are, whether you're editing, which dialog is open, and the toast. Once a full room has turned
 * your phone away, it shows only that: your phone can't tell whether the receipt it holds is the
 * table's, or reach the table with a claim.
 */
export function RoomView({ roomId, origin, toastMs, slots, deps }: RoomViewProps) {
  const [editing, setEditing] = useState(false);
  const { connection } = deps;
  const snapshot = useReceiptStore(connection.store);
  const toast = useToast(deps.scheduler, toastMs);
  const identity = useIdentity(
    { registrar: connection, savedIdentity: deps.savedIdentity },
    roomId,
    snapshot.participants,
  );
  const remembered = useRememberedName(deps.rememberedName);
  const sharing = useSharing(roomId, snapshot, deps.clipboard, toast.showToast, origin);
  const sheets = useRoomSheet();
  // Whether you joined on this page, so the room's heading takes focus from the joining screen.
  const [joinedHere, setJoinedHere] = useState(false);
  const { whoIsHere } = snapshot;
  if (whoIsHere.status === 'full') return slots.full;
  // Nobody is in the room until they've said who they are, so none of it renders until then.
  if (identity.you === null) {
    // Once you're nobody, such as when someone removes you, what you had open in the room is gone:
    // it's cleared as the room goes, so joining again doesn't bring it back.
    if (sheets.shown !== undefined) sheets.clear();
    if (editing) setEditing(false);
    return slots.joining({
      room: joiningRoom({ ...snapshot, whoIsHere }),
      rememberedName: remembered.name,
      roomAnswered: snapshot.copy === 'current',
      // Joining any way remembers the name joined with, or forgets the one remembered before.
      onJoinAs: (id, remembering) => {
        setJoinedHere(true);
        identity.choose(id);
        remembered.keep(
          snapshot.participants.find((person) => person.id === id),
          remembering,
        );
      },
      onJoinWithNewName: (name, remembering) => {
        setJoinedHere(true);
        remembered.keep(identity.add(name), remembering);
      },
    });
  }

  return (
    <div className="min-h-screen">
      {slots.bar({
        whoIsHere,
        you: identity.you,
        editing,
        onDetails: () => sheets.show('details'),
        onIdentity: () => sheets.show('identity'),
        onEdit: () => setEditing((value) => !value),
        onShare: () => sheets.show('share'),
        // Named, so a list's view transition draws it above the rows, as app/index.css says.
        className: 'sticky top-0 z-20 [view-transition-name:room-bar]',
      })}
      {slots.background({
        whoIsHere,
        className: 'min-h-screen pb-12',
        children: (
          <>
            {slots.heading({
              focusOnShow: joinedHere,
              title: snapshot.title,
              mealType: snapshot.mealType,
              purchasedAt: snapshot.purchasedAt,
              address: snapshot.address,
              onDetails: () => sheets.show('details'),
            })}
            <div className="page-column mb-2">
              {slots.invite({ url: sharing.url, onShare: () => sheets.show('share') })}
            </div>
            <main className="page-column mt-3 grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(18rem,0.8fr)]">
              {slots.items({
                you: identity.you,
                mode: editing
                  ? { kind: 'editing', editor: slots.editor({ notify: toast.showToast }) }
                  : { kind: 'claiming' },
              })}
              <aside className="space-y-4">
                {slots.summary({ snapshot, onCopySummary: sharing.copySummary })}
                {slots.people({ snapshot, removedHere: identity.removedHere })}
              </aside>
            </main>
          </>
        ),
      })}
      <ToastContext value={toast}>
        {sheets.shown === 'identity' &&
          slots.identityModal({
            ...sheets.props,
            participants: snapshot.participants,
            activeId: identity.activeId,
            onSelect: identity.choose,
            onAdd: identity.add,
            onRemove: identity.remove,
          })}
        {sheets.shown === 'details' &&
          slots.restaurantModal({
            ...sheets.props,
            title: snapshot.title,
            purchasedAt: snapshot.purchasedAt,
            mealType: snapshot.mealType,
            address: snapshot.address,
            phone: snapshot.phone,
            website: snapshot.website,
          })}
        {sheets.shown === 'share' &&
          slots.shareModal({
            ...sheets.props,
            url: sharing.url,
            onCopy: sharing.copyLink,
          })}
        {!sheets.up && slots.toast}
      </ToastContext>
    </div>
  );
}

/** A sheet the room shows. */
type SheetName = 'identity' | 'details' | 'share';

/**
 * The one sheet the room shows, if any, and whether it's up or on its way out. It's one value, so
 * two sheets are never on screen at once.
 */
type RoomSheet = { readonly name: SheetName; readonly open: boolean } | null;

/**
 * Which sheet the room shows. Showing a sheet that's on its way out brings it back up from where it
 * is. Showing another replaces it at once, so the one leaving goes without finishing its slide.
 *
 * Only the sheet shown is mounted, and a sheet calls `onClose` and `onGone` only while it's mounted,
 * so a call always comes from the sheet shown, and none checks which sheet it came from. Each sheet
 * is given the same `props`. Its state resets once it's gone, since the room unmounts it.
 */
function useRoomSheet() {
  const [sheet, setSheet] = useState<RoomSheet>(null);
  return {
    shown: sheet?.name,
    /** Whether a sheet is up, and makes the page behind it inert. */
    up: sheet?.open === true,
    show: (name: SheetName) => setSheet({ name, open: true }),
    /** Takes the sheet away at once, with no slide, as when the room it belongs to goes. */
    clear: () => setSheet(null),
    /** What the sheet shown is given to open and close it. */
    props: {
      open: sheet?.open === true,
      onClose: () => setSheet((current) => (current === null ? null : { ...current, open: false })),
      onGone: () => setSheet(null),
    } satisfies DialogProps,
  };
}
