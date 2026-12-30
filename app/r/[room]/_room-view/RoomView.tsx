import { Fragment, type ReactNode, useLayoutEffect, useRef, useState } from 'react';

import type { ParticipantId } from '@/domain/receipt/participantId';
import type {
  Participant,
  RoomSnapshot,
  WhoIsHere,
  WhoIsHereLetIn,
} from '@/domain/receipt/roomSnapshot';
import type { RoomId } from '@/domain/room/roomId';
import {
  type RoomPage,
  addPersonPath,
  peoplePath,
  personPath,
  roomPageOf,
} from '@/domain/room/roomPath';
import type { LinkHref } from '@/utils/schemas/linkHref';

import type { JoiningRoom, Remembering } from './_joining-screen/JoiningScreen';
import { joiningRoom } from './joiningRoom';
import type { PagePlace, PagePlaces } from './pagePlace';
import { RoomLinkContext } from './RoomLink';
import { type RoomTrail, pageAbove, trailShown, wayOut } from './roomTrail';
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
   * The slim bar that stays in reach as the page scrolls: who you are, Done while the tip and rate
   * panel is open, Share with who's here, and the menu of the room's actions.
   */
  readonly bar: (props: {
    /** Where the bar sits: it sticks to the top of the page. */
    readonly className: string;
    readonly whoIsHere: WhoIsHereLetIn;
    readonly you: Participant;
    readonly tipAndRateOpen: boolean;
    readonly onDetails: () => void;
    readonly onIdentity: () => void;
    readonly onTipAndRate: () => void;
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
  /**
   * Who had the meal, under the heading: everyone on the bill, and the way to the People page,
   * where they're added, renamed and removed.
   */
  readonly whoHadTheMeal: (props: {
    readonly participants: readonly Participant[];
    readonly peopleHref: string;
  }) => ReactNode;
  /** The card that invites the table in with the room's code and link. */
  readonly invite: (props: { readonly url: LinkHref; readonly onShare: () => void }) => ReactNode;
  /** The receipt's items: how much is unclaimed, and the items to claim. */
  readonly items: (props: {
    readonly you: Participant;
    /** What shows between the items' progress and their list: the tip and rate panel, or `null`. */
    readonly panel: ReactNode;
  }) => ReactNode;
  /** The tips the receipt didn't record, and the currency it's shown in, its rate and bank charge. */
  readonly tipAndRate: (props: { readonly notify: (message: string) => void }) => ReactNode;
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
  /** "Change who you are": the people on the bill to pick from, and the way to People. */
  readonly chooser: (
    props: DialogProps & {
      readonly participants: readonly Participant[];
      readonly youId: ParticipantId | null;
      readonly onSelect: (id: ParticipantId) => void;
      readonly onPeople: () => void;
    },
  ) => ReactNode;
  /** "People on this bill", the room's page at `/r/<room>/people`. */
  readonly peoplePage: (props: {
    readonly participants: readonly Participant[];
    readonly youId: ParticipantId | null;
    readonly whoIsHere: WhoIsHereLetIn;
    /** The person whose page was left for this one, whose row takes focus, or `null`. */
    readonly returnedFrom: ParticipantId | null;
    readonly onBack: () => void;
    readonly personHref: (id: ParticipantId) => string;
    readonly addHref: string;
  }) => ReactNode;
  /** A person's page, at `/r/<room>/people/<person>`, where they're renamed or removed. */
  readonly personPage: (props: {
    readonly participants: readonly Participant[];
    /** Whose page the address names, or `null` for nobody. */
    readonly id: ParticipantId | null;
    /** Whether this phone has heard from the room since it opened: its first sync. */
    readonly roomAnswered: boolean;
    readonly youId: ParticipantId | null;
    readonly onBack: () => void;
    readonly onRename: (id: ParticipantId, name: string) => void;
    readonly onRemove: (id: ParticipantId) => void;
    readonly peopleHref: string;
    readonly whoIsHere: WhoIsHereLetIn;
  }) => ReactNode;
  /** The page that adds someone, at `/r/<room>/people/new`. */
  readonly addPage: (props: {
    readonly participants: readonly Participant[];
    readonly whoIsHere: WhoIsHereLetIn;
    readonly onCancel: () => void;
    readonly onAdd: (name: string) => void;
  }) => ReactNode;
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
      readonly url: LinkHref;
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
  readonly renameParticipant: (id: ParticipantId, name: string) => void;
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
  /**
   * Moves between the room's pages in the browser's history, without loading anything, so it works
   * offline: to a page, back to the one before, or replacing the one shown. A page pushed or
   * replaced keeps its trail, the paths up to it, which `trail` reads back from the entry shown.
   */
  readonly navigation: {
    readonly push: (path: string, trail: RoomTrail) => void;
    readonly replace: (path: string, trail: RoomTrail) => void;
    readonly back: () => void;
    /** The trail the entry shown keeps, or `null` when the room didn't make it. */
    readonly trail: () => RoomTrail | null;
  };
  /** Where the page is scrolled to and what has focus, kept while the room's other pages show. */
  readonly pagePlace: PagePlaces;
};

type RoomViewProps = {
  readonly roomId: RoomId;
  /** The path in the address, which says which of the room's pages shows. */
  readonly path: string;
  /** The address the page is served from, such as `https://split.example`, which the link uses. */
  readonly origin: string;
  /** How long, in milliseconds, a toast stays up while nobody holds it by hovering. */
  readonly toastMs: number;
  readonly slots: RoomSlots;
  readonly deps: RoomViewDeps;
};

/**
 * A receipt room: its bar, then on its background the receipt's heading, who had the meal, the
 * invite card, the items and totals, and the dialogs they open. It lays its slots out, and holds
 * what crosses them: who you are, whether the tip and rate panel is open, which dialog is open, and the toast. Once
 * a full room has turned your phone away, it shows only that: your phone can't tell whether the
 * receipt it holds is the table's, or reach the table with a claim.
 *
 * Its People page, a person's page and the page that adds someone (#404) show in place of the room
 * at their own addresses, as `path` says. The room stays mounted behind them, hidden, so it comes
 * back as it was, scrolled where it was.
 */
export function RoomView({ roomId, path, origin, toastMs, slots, deps }: RoomViewProps) {
  const [tipAndRateOpen, setTipAndRateOpen] = useState(false);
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
  const { page, roomRef, returnedFrom, follow, leave } = useRoomPages(
    roomId,
    path,
    snapshot.whoIsHere.status,
    deps,
  );
  // The room's sheets show only while the room does: once you're nobody, such as when someone
  // removes you, or while another of its pages shows, what you had open is gone, so neither
  // joining again nor coming back brings it back.
  const sheets = useRoomSheet(page.kind === 'room' && identity.you !== null);
  // Whether you joined on this page, so the room's heading takes focus from the joining screen.
  const [joinedHere, setJoinedHere] = useState(false);
  const { whoIsHere } = snapshot;
  if (whoIsHere.status === 'full') return slots.full;
  // Nobody is in the room until they've said who they are, so none of it renders until then.
  if (identity.you === null) {
    // The tip and rate panel goes with the room too.
    if (tipAndRateOpen) setTipAndRateOpen(false);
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

  const you = identity.you;
  return (
    <RoomLinkContext value={follow}>
      {otherPage(page, {
        roomId,
        slots,
        participants: snapshot.participants,
        roomAnswered: snapshot.copy === 'current',
        youId: you.id,
        whoIsHere,
        returnedFrom: returnedFrom,
        leave: leave,
        rename: (id, name) => connection.store.renameParticipant(id, name),
        add: (name) => connection.store.addParticipant(name),
        remove: identity.remove,
      })}
      <div ref={roomRef} className="min-h-screen" hidden={page.kind !== 'room'}>
        {slots.bar({
          whoIsHere,
          you,
          tipAndRateOpen,
          onDetails: () => sheets.show('details'),
          onIdentity: () => sheets.show('identity'),
          onTipAndRate: () => setTipAndRateOpen((open) => !open),
          onShare: () => sheets.show('share'),
          // Named, so a list's view transition draws it above the rows, as app/index.css says.
          className: 'sticky top-0 z-20 [view-transition-name:room-bar]',
        })}
        {slots.background({
          whoIsHere,
          // Room at the bottom for the toast to scroll anything out from under.
          className: 'min-h-screen pb-notice-room',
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
              <div className="page-column mb-4">
                {slots.whoHadTheMeal({
                  participants: snapshot.participants,
                  peopleHref: peoplePath(roomId),
                })}
              </div>
              <div className="page-column mb-2">
                {slots.invite({ url: sharing.url, onShare: () => sheets.show('share') })}
              </div>
              <main className="page-column mt-3 grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(18rem,0.8fr)]">
                {slots.items({
                  you,
                  panel: tipAndRateOpen ? slots.tipAndRate({ notify: toast.showToast }) : null,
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
            slots.chooser({
              ...sheets.props,
              participants: snapshot.participants,
              youId: identity.activeId,
              onSelect: identity.choose,
              onPeople: () => follow(peoplePath(roomId)),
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
    </RoomLinkContext>
  );
}

/** What the room's other pages are given, besides the page the path names. */
type OtherPageProps = {
  readonly roomId: RoomId;
  readonly slots: RoomSlots;
  readonly participants: readonly Participant[];
  readonly roomAnswered: boolean;
  readonly youId: ParticipantId;
  readonly whoIsHere: WhoIsHereLetIn;
  /** The person whose page was left for the one shown, or `null`. */
  readonly returnedFrom: ParticipantId | null;
  /** Leaves the page shown for the one it's under. */
  readonly leave: () => void;
  readonly rename: (id: ParticipantId, name: string) => void;
  /** Adds someone, without making them who this phone is, as joining does. */
  readonly add: (name: string) => void;
  readonly remove: (id: ParticipantId) => void;
};

/**
 * The page shown in place of the room, if it's another of its pages: the People page, a person's
 * page or the page that adds someone. Each change made on a page leaves it for the People page.
 */
function otherPage(page: RoomPage, props: OtherPageProps): ReactNode {
  const { roomId, slots, participants, youId, whoIsHere, leave } = props;
  switch (page.kind) {
    case 'room':
      return null;
    case 'people':
      return slots.peoplePage({
        participants,
        youId,
        onBack: leave,
        personHref: (id) => personPath(roomId, id),
        addHref: addPersonPath(roomId),
        returnedFrom: props.returnedFrom,
        whoIsHere,
      });
    case 'person':
      // Keyed by whose page it is, so moving to another person's page starts afresh, with nothing
      // typed over their name.
      return (
        <Fragment key={page.id ?? 'nobody'}>
          {slots.personPage({
            participants,
            id: page.id,
            roomAnswered: props.roomAnswered,
            youId,
            onBack: leave,
            onRename: (id, name) => {
              props.rename(id, name);
              leave();
            },
            onRemove: (id) => {
              props.remove(id);
              leave();
            },
            peopleHref: peoplePath(roomId),
            whoIsHere,
          })}
        </Fragment>
      );
    case 'add':
      return slots.addPage({
        participants,
        whoIsHere,
        onCancel: leave,
        onAdd: (name) => {
          props.add(name);
          leave();
        },
      });
    default: {
      const unhandled: never = page;
      return unhandled;
    }
  }
}

/**
 * Moving between the room's pages: following a link to one, and leaving one for the page it's
 * under, back along the way the person came where it can. Leaving the room keeps where it was
 * scrolled and what had focus, and coming back to it returns there; any other page starts at its
 * top.
 */
function useRoomPages(
  roomId: RoomId,
  path: string,
  connection: WhoIsHere['status'],
  { navigation, pagePlace }: Pick<RoomViewDeps, 'navigation' | 'pagePlace'>,
) {
  // The layout shows the room only under its own paths, so any other is taken as the room.
  const page: RoomPage = roomPageOf(path) ?? { kind: 'room' };
  const inRoom = page.kind === 'room';
  const { roomRef, keepRoomPlace } = useRoomPlace(path, inRoom, pagePlace);
  const returnedFrom = useReturnedFrom(path);
  /** The paths up to the entry shown, as it keeps them, or the entry alone. */
  function trail(): RoomTrail {
    return trailShown(navigation.trail(), path);
  }
  /** Leaves the page shown for the one it's under. */
  function leave() {
    const way = wayOut(trail(), pageAbove(roomId, page), connection);
    if (way.kind === 'back') navigation.back();
    else navigation.replace(way.path, way.trail);
  }
  return {
    /** The page the path names. */
    page,
    /** The person whose page was left for this one, or `null`. */
    returnedFrom,
    roomRef,
    leave,
    /**
     * Shows the room's page at `href`, keeping the room's place if it's leaving the room. A link to
     * the page this one is under leaves it, as Back does, so Back there doesn't return here.
     */
    follow: (href: string) => {
      if (href === path) return;
      if (!inRoom && href === pageAbove(roomId, page)) {
        leave();
        return;
      }
      if (inRoom) keepRoomPlace();
      navigation.push(href, [...trail(), href]);
    },
  };
}

/** The person whose page was left for the one at `path`, or `null`. */
function useReturnedFrom(path: string): ParticipantId | null {
  // React's pattern for state that follows a prop: set it during render, and render again.
  const [paths, setPaths] = useState<{ readonly shown: string; readonly before: string | null }>({
    shown: path,
    before: null,
  });
  if (paths.shown !== path) setPaths({ shown: path, before: paths.shown });
  const left = paths.before === null ? null : roomPageOf(paths.before);
  return left?.kind === 'person' ? left.id : null;
}

/**
 * Where the room was scrolled and what had focus, kept by `keepRoomPlace` as it's left, and given
 * back on returning to it. When what had focus has gone, such as the chooser that led to People,
 * the first control in `roomRef`, your name in its bar, takes it. Any other page starts at its top.
 */
function useRoomPlace(path: string, inRoom: boolean, pagePlace: PagePlaces) {
  const roomRef = useRef<HTMLDivElement>(null);
  const roomPlace = useRef<PagePlace | null>(null);
  const pathShown = useRef(path);
  useLayoutEffect(() => {
    if (pathShown.current === path) return;
    pathShown.current = path;
    if (!inRoom) {
      pagePlace.toTop();
      return;
    }
    if (roomPlace.current !== null) pagePlace.restore(roomPlace.current, roomRef.current);
    roomPlace.current = null;
  }, [path, inRoom, pagePlace]);
  return {
    roomRef,
    keepRoomPlace: () => {
      roomPlace.current = pagePlace.save();
    },
  };
}

/** A sheet the room shows. */
type SheetName = 'identity' | 'details' | 'share';

/**
 * The one sheet the room shows, if any, and whether it's up or on its way out. It's one value, so
 * two sheets are never on screen at once.
 */
type RoomSheet = { readonly name: SheetName; readonly open: boolean } | null;

/**
 * Which sheet the room shows, while `roomShown` says the room shows; otherwise none, taken away at
 * once. Showing a sheet that's on its way out brings it back up from where it
 * is. Showing another replaces it at once, so the one leaving goes without finishing its slide.
 *
 * Only the sheet shown is mounted, and a sheet calls `onClose` and `onGone` only while it's mounted,
 * so a call always comes from the sheet shown, and none checks which sheet it came from. Each sheet
 * is given the same `props`. Its state resets once it's gone, since the room unmounts it.
 */
function useRoomSheet(roomShown: boolean) {
  const [sheet, setSheet] = useState<RoomSheet>(null);
  // Taken away at once, with no slide, as the room it belongs to goes.
  if (!roomShown && sheet !== null) setSheet(null);
  return {
    shown: sheet?.name,
    /** Whether a sheet is up, and makes the page behind it inert. */
    up: sheet?.open === true,
    show: (name: SheetName) => setSheet({ name, open: true }),
    /** What the sheet shown is given to open and close it. */
    props: {
      open: sheet?.open === true,
      onClose: () => setSheet((current) => (current === null ? null : { ...current, open: false })),
      onGone: () => setSheet(null),
    } satisfies DialogProps,
  };
}
