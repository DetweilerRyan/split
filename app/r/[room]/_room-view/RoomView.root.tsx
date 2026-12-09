import type { Clock, RateFetcher } from './exchangeRateState';
import { redirect } from 'next/navigation';
import { useState } from 'react';
import { AppBar } from './_app-bar/AppBar';
import { IdentityModal } from './IdentityModal';
import { createPageHide, PageHideContext } from './pageHide';
import { ParticipantCards } from './ParticipantCards';
import { ReceiptEditor } from './ReceiptEditor';
import { ReceiptSummary } from './ReceiptSummary';
import { RestaurantModal } from './RestaurantModal';
import { type ItemsStore, RoomItems } from './RoomItems';
import { type RoomServices, type RoomSlots, RoomView } from './RoomView';
import { createScheduler } from './scheduler';
import { ShareModal } from './ShareModal';
import { Toast } from './Toast';
import { useRoomProvider } from './useRoomProvider';
import { createItemId } from '@/domain/receipt/roomSnapshot';
import type { RoomId } from '@/domain/room/roomId';
import { decodeRoomParam } from '@/domain/room/roomPath';
import { parsePublicEnv } from '@/env';
import { getExchangeRate, rateSources, refreshExchangeRate } from '@/services/exchangeRates';
import { createDeviceStorage } from '@/sync/deviceStorage';
import { liveblocksAuthEndpoint } from '@/sync/liveblocksAuth';
import { createSavedIdentity } from '@/sync/savedIdentity';
import type { RoomCache, RoomPlatform } from '@/sync/yjsProvider';
import { localeSchema, timeZoneSchema } from '@/domain/locale/locale';
import { type ViewerLocale, ViewerLocaleContext } from './viewerLocale';

/** What the receipt editor reaches outside the room for: its rates and its clock. */
type EditorServices = {
  readonly rateFetcher: RateFetcher;
  readonly now: Clock;
};

/**
 * Renders the real components into `RoomView`'s slots. TypeScript checks here that each
 * component accepts what its slot passes; contract tests check it uses them. What a component
 * needs that the room doesn't compute is added here, so `RoomView` never sees it: the
 * restaurant dialog's `roomId`, the store the items and the editor read and change, and the
 * editor's rate fetcher and clock.
 */
function roomSlots(
  roomId: RoomId,
  store: ItemsStore & Parameters<typeof ReceiptEditor>[0]['store'],
  editor: EditorServices,
): RoomSlots {
  return {
    appBar: (props) => <AppBar {...props} />,
    items: (props) => <RoomItems {...props} store={store} />,
    editor: (props) => <ReceiptEditor {...props} store={store} {...editor} />,
    summary: (props) => <ReceiptSummary {...props} />,
    people: (props) => <ParticipantCards {...props} />,
    identityModal: (props) => <IdentityModal {...props} />,
    restaurantModal: (props) => <RestaurantModal {...props} roomId={roomId} />,
    shareModal: (props) => <ShareModal {...props} />,
    toast: <Toast />,
  };
}

/**
 * Binds the browser's globals to what the room uses, as `RoomRoot`'s state. React may call it more
 * than once per room: it discards the state of a component that suspends before it mounts, as
 * `useRoomProvider` does on first render, and Strict Mode calls it twice. So it only builds objects,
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
  return { room, platform, editor, viewer, pageHide: createPageHide({ document, window }) };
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
  const provider = useRoomProvider(roomId, services.platform);
  return (
    <PageHideContext value={services.pageHide}>
      <ViewerLocaleContext value={services.viewer}>
        <RoomView
          roomId={roomId}
          provider={provider}
          slots={roomSlots(roomId, provider.store, services.editor)}
          services={services.room}
        />
      </ViewerLocaleContext>
    </PageHideContext>
  );
}
