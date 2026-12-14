import { redirect } from 'next/navigation';
import { useState } from 'react';
import { createPageHide, PageHideContext } from './pageHide';
import { type RoomViewDeps, RoomView } from './RoomView';
import { type RoomSlotsConfig, type RoomSlotsDeps, roomSlots } from './RoomView.slots';
import { createScheduler } from '@/utils/scheduler';
import { type RoomLoads, createRoomLoads } from './roomLoads';
import { useBuiltFor } from './useBuiltFor';
import { useRetained } from './useRetained';
import { createItemId } from '@/domain/receipt/roomSnapshot';
import type { RoomId } from '@/domain/room/roomId';
import { decodeRoomParam } from '@/domain/room/roomPath';
import { parsePublicEnv } from '@/env';
import { getExchangeRate, rateSources, refreshExchangeRate } from '@/services/exchangeRates';
import { createDeviceStorage } from '@/sync/deviceStorage';
import { liveblocksAuthEndpoint } from '@/sync/liveblocksAuth';
import { createRememberedName } from '@/sync/rememberedName';
import { createSavedIdentity } from '@/sync/savedIdentity';
import { joinableName } from './nameRefusal';
import { MOST_PHONES_IN_A_ROOM } from '@/sync/whoIsHere';
import {
  type OpenRoomConfig,
  type OpenRoomDeps,
  type RoomCache,
  type RoomProvider,
  openRoom,
} from '@/sync/yjsProvider';
import type { RetainedCacheConfig } from '@/utils/retainedCache';
import { localeSchema, timeZoneSchema } from '@/domain/locale/locale';
import { type ViewerLocale, ViewerLocaleContext } from './viewerLocale';

/**
 * How long the tab keeps a room it no longer shows, such as after moving to another room or to `/`
 * (#378). The owner chose these delays: "5 s disconnect, 2 min cache"
 * (https://github.com/DetweilerRyan/split/pull/389#issuecomment-7666673403). The disconnect runs
 * from when Liveblocks has every edit this phone made, or has given up on the connection, so a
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
  // well above the 200 ms Liveblocks' sync status can lag an edit, which `createRoomLoads` checks.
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
    // As long as Liveblocks waits before it calls a lost connection lost (its
    // `lostConnectionTimeout`, 5 s by default, as src/sync/whoIsHere.ts says), so a phone that
    // can't reach the room shows its saved copy's names, saying so, as soon as a phone that lost
    // the room would show it offline.
    offlineAfterMs: 5000,
    // The bar's wait, so the screen says reconnecting only when the bar does.
    statusSettlesMs: STATUS_SETTLES_MS,
  },
  // Enough of the room's segment to tell two rooms apart at a glance.
  shortLinkKeeps: 8,
};

/**
 * The name this phone remembers, read as a name someone can join with: storage may hold anything,
 * such as another tab's or an older version's text, and that reads as none, where storage is read.
 */
function joinableRememberedName(
  remembered: ReturnType<typeof createRememberedName>,
): RoomViewDeps['rememberedName'] {
  return { ...remembered, read: () => joinableName(remembered.read()) };
}

/** Where the rooms this tab opens are kept, set on first use. The root keeps it on `globalThis`. */
type RoomsCache = {
  // oxlint-disable-next-line readonly/types -- a slot, set on first use, so every `RoomRoot` shares the tab's rooms.
  __splitRooms?: RoomLoads<RoomProvider>;
};

/**
 * Binds the browser's globals to what the room uses, as `RoomRoot`'s state. React may call it more
 * than once per room: it discards the state of a component that suspends before it mounts, as
 * `RoomRoot` does on first render, and Strict Mode calls it twice. So it only builds objects,
 * and never starts anything. It runs only in the browser, since `RoomApp` loads this root with
 * `ssr: false`, so it needs no guard.
 */
function browserServices() {
  /** The real clock, which the editor, its exchange rates and new items' ids tell the time by. */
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
  // The rooms this tab opens and the Liveblocks client live on globalThis, set on first use, so
  // they survive Next's Fast Refresh in `next dev`. Fast Refresh re-runs an edited module and the
  // modules that import it (node_modules/next/dist/docs/03-architecture/fast-refresh.md). Kept in
  // a module, an edit to one it imports would open a second Liveblocks client and enter each room
  // again, while the old ones stay connected. That's why they're the named exception to least
  // power's ban on writing to a global (docs/engineering/nextjs.md). Shared on purpose (contained
  // state, docs/engineering/code-design-principles.md): every `RoomRoot` reads the same rooms,
  // since React discards a `RoomRoot`'s state while it suspends.
  const cache: typeof globalThis & RoomCache & RoomsCache = globalThis;
  // Next inlines a `NEXT_PUBLIC_` value into the browser's bundle only where it's read in full, as
  // `process.env.NAME`, so each is named here rather than passing `process.env` (#299).
  const env = parsePublicEnv({
    NEXT_PUBLIC_LIVEBLOCKS_BASE_URL: process.env.NEXT_PUBLIC_LIVEBLOCKS_BASE_URL,
  });
  const scheduler = createScheduler(window);
  const roomDeps: Omit<RoomViewDeps, 'connection'> = {
    // Missing outside a secure context, where the browser has no clipboard, whatever its type says.
    clipboard: navigator.clipboard,
    scheduler,
    savedIdentity: createSavedIdentity({ device }),
    rememberedName: joinableRememberedName(createRememberedName({ device })),
  };
  const providerConfig: OpenRoomConfig = {
    liveblocksBaseUrl: env.liveblocksBaseUrl,
    restoreWithinMs: RESTORE_WITHIN_MS,
  };
  const providerDeps: OpenRoomDeps = {
    cache,
    scheduler,
    auth: liveblocksAuthEndpoint({
      fetch: (url, init) => fetch(url, init),
      storage: device.storage,
      randomUUID: () => crypto.randomUUID(),
    }),
    newItemId: () => createItemId(now(), Math.random()),
  };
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
    origin: location.origin,
    // Made by the first `RoomRoot` this page loads, and kept: Fast Refresh keeps it too, so an
    // edit to `roomsConfig`, or to the loader and the modules it calls, shows only after a reload.
    rooms: (cache.__splitRooms ??= createRoomLoads(
      {
        load: async (roomId: RoomId) => {
          const room = await openRoom(roomId, providerConfig, providerDeps);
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
  };
}

/**
 * The room a `/r/<segment>` URL names, or a redirect to `/` when it names none. `param` is the
 * route's `room` parameter, as Next gives it, unchecked. Each room gets its own `RoomRoot`, so
 * moving to another room starts it afresh.
 */
export default function RoomViewRoot({ param }: { readonly param: unknown }) {
  const roomId = decodeRoomParam(param);
  if (roomId === null) redirect('/');
  return <RoomRoot key={roomId} roomId={roomId} />;
}

/**
 * The room at `roomId`, once its provider has loaded; it suspends until then. It's
 * `RoomView`'s composition root: it passes in the real slots, deps and config, and provides the
 * page's hiding, and the viewer's locale and time zone, to the components below.
 */
function RoomRoot({ roomId }: { readonly roomId: RoomId }) {
  const [services] = useState(browserServices);
  const provider = useRetained(services.rooms, roomId);
  // Each `deps` object, and the slots bound to them, built once the provider has loaded, so each
  // keeps one identity. It's stable because `key={roomId}` mounts a new `RoomRoot` for each room,
  // a mounted component keeps its state, and the room stays retained while it's mounted. It's
  // built again only for a new provider, which `useRetained` gives if the room was dropped between
  // a render and its commit. Fast Refresh keeps this state too, so an edit to `slotsConfig` shows
  // only after a reload.
  const wiring = useBuiltFor(provider, (shown) => ({
    deps: { ...services.roomDeps, connection: shown } satisfies RoomViewDeps,
    slots: roomSlots(roomId, { ...services.slotsDeps, store: shown.store }, slotsConfig),
  }));
  return (
    <PageHideContext value={services.pageHide}>
      <ViewerLocaleContext value={services.viewer}>
        <RoomView
          roomId={roomId}
          origin={services.origin}
          toastMs={TOAST_MS}
          slots={wiring.slots}
          deps={wiring.deps}
        />
      </ViewerLocaleContext>
    </PageHideContext>
  );
}
