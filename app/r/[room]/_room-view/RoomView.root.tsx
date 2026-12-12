import { redirect } from 'next/navigation';
import { use, useState } from 'react';
import { createPageHide, PageHideContext } from './pageHide';
import { type RoomServices, RoomView } from './RoomView';
import { type EditorServices, type RoomSlotsConfig, roomSlots } from './RoomView.slots';
import { createScheduler } from './scheduler';
import { createRoomLoads } from './roomLoads';
import { createItemId } from '@/domain/receipt/roomSnapshot';
import type { RoomId } from '@/domain/room/roomId';
import { decodeRoomParam } from '@/domain/room/roomPath';
import { parsePublicEnv } from '@/env';
import { getExchangeRate, rateSources, refreshExchangeRate } from '@/services/exchangeRates';
import { createDeviceStorage } from '@/sync/deviceStorage';
import { liveblocksAuthEndpoint } from '@/sync/liveblocksAuth';
import { createSavedIdentity } from '@/sync/savedIdentity';
import { MOST_PHONES_IN_A_ROOM } from '@/sync/whoIsHere';
import {
  type RoomCache,
  type RoomPlatform,
  type RoomProvider,
  getRoomProvider,
} from '@/sync/yjsProvider';
import { localeSchema, timeZoneSchema } from '@/domain/locale/locale';
import { type ViewerLocale, ViewerLocaleContext } from './viewerLocale';

// Shared on purpose (contained state, docs/engineering/code-design-principles.md): every room this
// tab opens keeps its one load across renders, since React discards `RoomRoot`'s state while it
// suspends. Making it only makes an empty map, so importing this module starts nothing. It keeps
// each room until the tab closes, a known gap #378 tracks.
const openRoom = createRoomLoads<RoomProvider>();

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
  // The room providers and the Liveblocks client live on globalThis, set on first use, so they
  // survive Next's Fast Refresh in `next dev`. Fast Refresh re-runs an edited module and the
  // modules that import it (node_modules/next/dist/docs/03-architecture/fast-refresh.md). Kept in
  // a module, an edit to one it imports would open a second Liveblocks client and provider while
  // the old ones stay connected. That's why they're the named exception to least power's ban on
  // writing to a global (docs/engineering/nextjs.md).
  const cache: typeof globalThis & RoomCache = globalThis;
  // Next inlines a `NEXT_PUBLIC_` value into the browser's bundle only where it's read in full, as
  // `process.env.NAME`, so each is named here rather than passing `process.env` (#299).
  const env = parsePublicEnv({
    NEXT_PUBLIC_LIVEBLOCKS_BASE_URL: process.env.NEXT_PUBLIC_LIVEBLOCKS_BASE_URL,
  });
  const room: RoomServices = {
    // Missing outside a secure context, where the browser has no clipboard, whatever its type says.
    clipboard: navigator.clipboard,
    origin: location.origin,
    scheduler: createScheduler(window),
    savedIdentity: createSavedIdentity(device),
  };
  const platform: RoomPlatform = {
    cache,
    liveblocksBaseUrl: env.liveblocksBaseUrl,
    auth: liveblocksAuthEndpoint({
      fetch: (url, init) => fetch(url, init),
      storage: device.storage,
      randomUUID: () => crypto.randomUUID(),
    }),
    newItemId: () => createItemId(now(), Math.random()),
  };
  const editor: EditorServices = {
    rateFetcher: {
      get: (base, quote) => getExchangeRate(base, quote, now(), sources),
      refresh: (base, quote) => refreshExchangeRate(base, quote, now(), sources),
    },
    now,
  };
  const config: RoomSlotsConfig = { full: { mostPhones: MOST_PHONES_IN_A_ROOM } };
  return {
    room,
    loadRoom: (roomId: RoomId) => getRoomProvider(roomId, platform),
    editor,
    config,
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
 * `RoomView`'s composition root: it passes in the real provider, slots and services, and provides
 * the page's hiding, and the viewer's locale and time zone, to the components below.
 */
function RoomRoot({ roomId }: { readonly roomId: RoomId }) {
  const [services] = useState(browserServices);
  const provider = use(openRoom(roomId, services.loadRoom));
  return (
    <PageHideContext value={services.pageHide}>
      <ViewerLocaleContext value={services.viewer}>
        <RoomView
          roomId={roomId}
          provider={provider}
          slots={roomSlots(
            roomId,
            provider.store,
            services.editor,
            services.room.scheduler,
            services.config,
          )}
          services={services.room}
        />
      </ViewerLocaleContext>
    </PageHideContext>
  );
}
