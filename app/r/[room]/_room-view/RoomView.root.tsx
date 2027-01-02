import usePresence from '@convex-dev/presence/react';
import { ConvexProvider, ConvexReactClient } from 'convex/react';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

import { createPageRest, PageRestContext } from '@/components/ui/page-rest/pageRest';
import { installTapGuard } from '@/components/ui/tapGuard';
import { localeSchema, timeZoneSchema } from '@/domain/locale/locale';
import { type ParticipantId, createParticipantId } from '@/domain/receipt/participantId';
import type { RoomId } from '@/domain/room/roomId';
import { dataServiceUrl, parsePublicEnv } from '@/env';
import { getExchangeRate, rateSources, refreshExchangeRate } from '@/services/exchangeRates';
import { createDeviceStorage } from '@/sync/deviceStorage';
import { sessionUserId } from '@/sync/liveblocksAuth';
import { createRememberedName } from '@/sync/rememberedName';
import { restoreInTime } from '@/sync/savedCopy';
import { createSavedIdentity } from '@/sync/savedIdentity';
import { type SyncedRoomConfig, type SyncedRoomProvider, openSyncedRoom } from '@/sync/syncedRoom';
import { MOST_PHONES_IN_A_ROOM } from '@/sync/whoIsHere';
import type { RetainedCacheConfig } from '@/utils/retainedCache';
import { createScheduler } from '@/utils/scheduler';

import { api } from '../../../../convex/_generated/api';
import { convexLink, convexRoomDocServer } from './convexRoom';
import { createPageHide, PageHideContext } from './pageHide';
import { createPagePlace } from './pagePlace';
import { type RoomLoads, createRoomLoads } from './roomLoads';
import { stateWith, trailIn } from './roomTrail';
import { type RoomViewDeps, RoomView } from './RoomView';
import { type RoomSlotsConfig, type RoomSlotsDeps, roomSlots } from './RoomView.slots';
import { useBuiltFor } from './useBuiltFor';
import { useRetained } from './useRetained';
import { type ViewerLocale, ViewerLocaleContext } from './viewerLocale';

/**
 * How long the tab keeps a room it no longer shows, such as after moving to another room or to `/`
 * (#378). The owner chose these delays: "5 s disconnect, 2 min cache"
 * (https://github.com/DetweilerRyan/split/pull/389#issuecomment-7666673403). The disconnect runs
 * from when the server has every edit this phone made, so a
 * phone that left with edits not yet sent stays connected until they are: the owner's "Wait for
 * sync" (https://github.com/DetweilerRyan/split/pull/389#issuecomment-7666754622). The 2 minutes
 * run from when the room stops showing, sent or not, and the edits stay saved on the phone: the
 * owner's "Stop after 2 minutes"
 * (https://github.com/DetweilerRyan/split/pull/389#issuecomment-7667072705).
 */
const roomsConfig: RetainedCacheConfig = {
  // Disconnects soon, so the other phones stop showing this one as here within a few seconds of it
  // leaving, as presence shows only the phones online right now
  // (docs/user-experience/sync-and-collaboration.md). Long enough that leaving and coming straight
  // back, such as a tap on the wrong link, keeps the connection. The same delay drops a failed
  // load, long enough for React to show its error, so opening the room again retries. It must stay
  // above the shortest rest `createRoomLoads` takes.
  restAfterMs: 5000,
  // Keeps the room's document for a while longer, so coming back shows it at once.
  evictAfterMs: 2 * 60 * 1000,
};

/**
 * How long, in milliseconds, opening a room may wait for IndexedDB to restore it before it fails,
 * so the next visit retries: the owner's "Yes, a generous 30 s"
 * (https://github.com/DetweilerRyan/split/pull/389#issuecomment-7667072705).
 */
const RESTORE_WITHIN_MS = 30_000;

/**
 * How long, in milliseconds, a phone may be out of reach of the server before the room counts as
 * offline. The joining screen's own wait is the same.
 */
const OFFLINE_AFTER_MS = 5000;

/**
 * How long, in milliseconds, a push that failed waits before it goes again: 1 second, then 5, then
 * 30, then every 60 for as long as the room is open. The owner chose these waits: "keep the retry
 * waits as they are and never give up and cap at 60 seconds"
 * (https://github.com/DetweilerRyan/split/pull/535). Their reasons are in
 * src/sync/roomDocSync.meta.md.
 */
const FAILED_PUSH_WAITS = { retryAfterMs: [1000, 5000, 30_000], thenEveryMs: 60_000 } as const;

/** How long, in milliseconds, the room's toast stays up while nobody holds it by hovering. */
const TOAST_MS = 5000;

/** How long, in milliseconds, a cached exchange rate is used without asking the provider again. */
const RATE_FRESH_FOR_MS = 12 * 60 * 60 * 1000;

/** Long enough for a screen reader to hear a refusal go, so it hears the same one again. */
const REFUSAL_GAP_MS = 100;

/**
 * How long a change in who's here must last before the room says it: long enough that a face that
 * leaves and comes back, or a connection that drops for a moment, says nothing; short enough that a
 * lasting change is heard while it's still news.
 */
const STATUS_SETTLES_MS = 2000;

/** The values the room's plan and design set for its slots' components. */
const slotsConfig: RoomSlotsConfig = {
  full: { mostPhones: MOST_PHONES_IN_A_ROOM },
  statusSettlesMs: STATUS_SETTLES_MS,
  refusalGapMs: REFUSAL_GAP_MS,
  joining: {
    refusalGapMs: REFUSAL_GAP_MS,
    // The wait before showing progress that docs/user-experience/sync-and-collaboration.md asks
    // for, so a receipt that arrives at once shows no flash of it.
    progressAfterMs: 400,
    // As long as the room waits before it calls a lost connection lost,
    // so a phone that can't reach the room shows its saved copy's names, saying so, as soon as a
    // phone that lost the room would show it offline.
    offlineAfterMs: OFFLINE_AFTER_MS,
    // The bar's wait, so the screen says reconnecting only when the bar does.
    statusSettlesMs: STATUS_SETTLES_MS,
  },
  // Enough of the room's segment to tell two rooms apart at a glance.
  shortLinkKeeps: 8,
};

/** Where the rooms this tab opens are kept, set on first use. The root keeps it on `globalThis`. */
type RoomsCache = {
  // oxlint-disable-next-line readonly/types -- a slot, set on first use, so every `RoomRoot` shares the tab's rooms.
  __splitRooms?: RoomLoads<SyncedRoomProvider>;
};

/** Where the tab's one Convex client is kept, set on first use, as the rooms are. */
type ConvexCache = {
  // oxlint-disable-next-line readonly/types -- a slot, set on first use, so every room shares one Convex client.
  __splitConvex?: ConvexReactClient;
};

/**
 * Binds the browser's globals to what the room uses, as `RoomRoot`'s state. React may call it more
 * than once per room: it discards the state of a component that suspends before it mounts, as
 * `RoomRoot` does on first render, and Strict Mode calls it twice. So it only builds objects,
 * and starts nothing: the one thing it writes is this browser's anonymous id, once, which a
 * second call reads back. It runs only in the browser, since `RoomApp` loads this root with
 * `ssr: false`, so it needs no guard.
 */
function browserServices() {
  /** The real clock, which the tip and rate panel and its exchange rates tell the time by. */
  function now() {
    return Temporal.Now.instant().epochMilliseconds;
  }
  // The runtime's default locale, which an Intl format given none would read, and the device's time
  // zone. They're read once, here, and provided below, so nothing below this root reads them (#300).
  const viewer: ViewerLocale = {
    locale: localeSchema.parse(new Intl.DateTimeFormat().resolvedOptions().locale),
    timeZone: timeZoneSchema.parse(Temporal.Now.timeZoneId()),
  };
  const device = createDeviceStorage(window);
  const sources = rateSources(window);
  // The rooms this tab opens and the Convex client live on globalThis, set on first use, so
  // they survive Next's Fast Refresh in `next dev`. Fast Refresh re-runs an edited module and the
  // modules that import it (node_modules/next/dist/docs/03-architecture/fast-refresh.md). Kept in
  // a module, an edit to one it imports would open a second Convex client and enter each room
  // again, while the old ones stay connected. That's why they're the named exception to least
  // power's ban on writing to a global (docs/engineering/nextjs.md). Shared on purpose (contained
  // state, docs/engineering/code-design-principles.md): every `RoomRoot` reads the same rooms,
  // since React discards a `RoomRoot`'s state while it suspends.
  const cache: typeof globalThis & ConvexCache & RoomsCache = globalThis;
  // Next inlines a `NEXT_PUBLIC_` value into the browser's bundle only where it's read in full, as
  // `process.env.NAME`, so each is named here rather than passing `process.env` (#299).
  const env = parsePublicEnv({
    NEXT_PUBLIC_LIVEBLOCKS_BASE_URL: process.env.NEXT_PUBLIC_LIVEBLOCKS_BASE_URL,
    NEXT_PUBLIC_TAP_GUARD: process.env.NEXT_PUBLIC_TAP_GUARD,
  });
  const scheduler = createScheduler(window);
  const roomDeps: Omit<RoomViewDeps, 'connection'> = {
    // Missing outside a secure context, where the browser has no clipboard, whatever its type says.
    clipboard: navigator.clipboard,
    scheduler,
    savedIdentity: createSavedIdentity({ device }),
    rememberedName: createRememberedName({ device }),
    // The room's pages move through the browser's history itself, which Next follows, updating
    // `usePathname` (node_modules/next/dist/docs/01-app/01-getting-started/04-linking-and-navigating.md,
    // "Native History API"). A `<Link>` or `useRouter` would ask the server for each page, so a
    // phone that's lost its connection couldn't open the People page. The room is one page to
    // Next, which its layout shows, and each of its pages renders nothing.
    // Each entry keeps its trail in its state, which Next keeps beside its own, and the browser
    // through a reload.
    navigation: {
      push: (path, trail) => window.history.pushState(stateWith(trail), '', path),
      replace: (path, trail) => window.history.replaceState(stateWith(trail), '', path),
      back: () => window.history.back(),
      trail: () => trailIn(window.history.state),
    },
    pagePlace: createPagePlace({ window, document }),
  };
  // Convex's own client. It asks before the page closes while a call is unanswered, which every
  // edit made offline is, and the phone keeps those edits anyway, so that's turned off.
  const convex = (cache.__splitConvex ??= new ConvexReactClient(
    dataServiceUrl({ NEXT_PUBLIC_CONVEX_URL: process.env.NEXT_PUBLIC_CONVEX_URL }),
    { unsavedChangesWarning: false },
  ));
  const link = convexLink(convex, window);
  const roomConfig: SyncedRoomConfig = { offlineAfterMs: OFFLINE_AFTER_MS, ...FAILED_PUSH_WAITS };
  /** Opens `roomId`, synced through the functions in convex/rooms.ts. */
  async function open(roomId: RoomId) {
    return openSyncedRoom(roomConfig, {
      restore: async (doc) => restoreInTime(roomId, doc, RESTORE_WITHIN_MS, scheduler),
      server: convexRoomDocServer(convex, roomId, window.reportError),
      link,
      scheduler,
      onRefused: (reason) => window.reportError(reason),
      onFailed: (error) => window.reportError(error),
      newPersonId: () => createParticipantId(() => crypto.randomUUID()),
    });
  }
  const slotsDeps: Omit<RoomSlotsDeps, 'store'> = {
    rateFetcher: {
      get: (base, quote) => getExchangeRate(base, quote, now(), sources, RATE_FRESH_FOR_MS),
      refresh: (base, quote) => refreshExchangeRate(base, quote, now(), sources),
    },
    now,
    scheduler,
  };
  return {
    roomDeps,
    slotsDeps,
    /** Guards the page's taps, as src/components/ui/tapGuard.readme.md says, until it's stopped. */
    guardTaps:
      env.tapGuard === 'on' ? () => installTapGuard(window, scheduler).stop : () => () => undefined,
    origin: window.location.origin,
    // Made by the first `RoomRoot` this page loads, and kept: Fast Refresh keeps it too, so an
    // edit to `roomsConfig`, or to the loader and the modules it calls, shows only after a reload.
    rooms: (cache.__splitRooms ??= createRoomLoads(
      {
        load: async (roomId: RoomId) => {
          const room = await open(roomId);
          return {
            value: room.provider,
            whenIdle: room.whenIdle,
            rest: room.disconnect,
            wake: room.reconnect,
            dispose: room.leave,
          };
        },
        scheduler,
      },
      roomsConfig,
    )),
    viewer,
    pageHide: createPageHide({ document, window }),
    pageRest: createPageRest(document, scheduler),
    convex,
    // This browser's anonymous id, which a phone is listed under until its person joins, and
    // which nobody shows.
    anonymousId: sessionUserId({ storage: device.storage, randomUUID: () => crypto.randomUUID() }),
  };
}

/**
 * The room at `roomId`, which the route's layout decoded from its link on the server, and each of
 * its pages, which the layout keeps it mounted across. Each room gets its own `RoomRoot`, so moving
 * to another room starts it afresh.
 */
export default function RoomViewRoot({ roomId }: { readonly roomId: RoomId }) {
  return <RoomRoot key={roomId} roomId={roomId} />;
}

/**
 * The room at `roomId`, once its provider has loaded; it suspends until then. It's
 * `RoomView`'s composition root: it passes in the real slots, deps and config, provides the
 * page's hiding, whether it's at rest, and the viewer's locale and time zone, to the components
 * below, and guards the page's taps while it's mounted.
 */
function RoomRoot({ roomId }: { readonly roomId: RoomId }) {
  const [services] = useState(browserServices);
  useEffect(() => services.guardTaps(), [services]);
  const path = usePathname();
  const provider = useRetained(services.rooms, roomId);
  // Who this phone's person is on the receipt, which the room view says as it changes.
  const [you, setYou] = useState<ParticipantId | null>(null);
  // Each `deps` object, and the slots bound to them, built once the provider has loaded, so each
  // keeps one identity. It's stable because `key={roomId}` mounts a new `RoomRoot` for each room,
  // a mounted component keeps its state, and the room stays retained while it's mounted. It's
  // built again only for a new provider, which `useRetained` gives if the room was dropped between
  // a render and its commit. Fast Refresh keeps this state too, so an edit to `slotsConfig` shows
  // only after a reload.
  const wiring = useBuiltFor(provider, (shown) => ({
    deps: {
      ...services.roomDeps,
      connection: {
        store: shown.store,
        setIdentity(identity) {
          const id = identity === null ? null : identity.id;
          setYou(id);
          shown.setYou(id);
        },
      },
    } satisfies RoomViewDeps,
    slots: roomSlots(roomId, { ...services.slotsDeps, store: shown.store }, slotsConfig),
    setOnline: shown.setOnline,
  }));
  return (
    <ConvexProvider client={services.convex}>
      <RoomPresence
        roomId={roomId}
        userId={you ?? services.anonymousId}
        onOnline={wiring.setOnline}
      />
      <PageHideContext value={services.pageHide}>
        <PageRestContext value={services.pageRest}>
          <ViewerLocaleContext value={services.viewer}>
            <RoomView
              roomId={roomId}
              path={path}
              origin={services.origin}
              toastMs={TOAST_MS}
              slots={wiring.slots}
              deps={wiring.deps}
            />
          </ViewerLocaleContext>
        </PageRestContext>
      </PageHideContext>
    </ConvexProvider>
  );
}

/**
 * Keeps this phone on the room's list of who's here while the room shows, under `userId`, and
 * passes on the ids of everyone online. Convex's presence hook does the work: it stops while the
 * page is hidden, and says the phone left as the page closes.
 */
function RoomPresence({
  roomId,
  userId,
  onOnline,
}: {
  readonly roomId: RoomId;
  readonly userId: string;
  readonly onOnline: (ids: readonly string[]) => void;
}) {
  const listed = usePresence(api.presence, roomId, userId);
  useEffect(() => {
    // Not known yet, as while the hook signs in again under a new id: keep who was listed.
    if (listed === undefined) return;
    onOnline(listed.filter(({ online }) => online).map((person) => person.userId));
  }, [listed, onOnline]);
  return null;
}
