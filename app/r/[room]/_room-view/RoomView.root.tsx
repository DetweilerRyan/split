import type { RateFetcher } from './exchangeRateState';
import { redirect, useRouter } from 'next/navigation';
import { useState } from 'react';
import { AppBar } from './_app-bar/AppBar';
import { IdentityModal } from './IdentityModal';
import { ParticipantCards } from './ParticipantCards';
import { ReceiptEditor } from './ReceiptEditor';
import { ReceiptSummary } from './ReceiptSummary';
import { RestaurantModal } from './RestaurantModal';
import { type ItemsStore, RoomItems } from './RoomItems';
import { type RoomServices, type RoomSlots, RoomView } from './RoomView';
import { SeedCard } from './SeedCard';
import { SeedModal } from './SeedModal';
import { ShareModal } from './ShareModal';
import { Toast } from './Toast';
import { useRoomProvider } from './useRoomProvider';
import type { RoomId } from '@/domain/room/roomId';
import { decodeRoomParam } from '@/domain/room/roomPath';
import { getExchangeRate, refreshExchangeRate } from '@/services/exchangeRates';

/** The real clock, which the receipt editor and its exchange rates tell the time by. */
function now() {
  return Temporal.Now.instant().epochMilliseconds;
}

/** Gets the editor's rates from Frankfurter, through the cache, telling the time by `now`. */
const frankfurterRateFetcher: RateFetcher = {
  get: (base, quote) => getExchangeRate(base, quote, { now: now() }),
  refresh: (base, quote) => refreshExchangeRate(base, quote, { now: now() }),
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
): RoomSlots {
  return {
    appBar: (props) => <AppBar {...props} />,
    items: (props) => <RoomItems {...props} store={store} />,
    editor: (props) => (
      <ReceiptEditor {...props} store={store} rateFetcher={frankfurterRateFetcher} now={now} />
    ),
    summary: (props) => <ReceiptSummary {...props} />,
    people: (props) => <ParticipantCards {...props} />,
    seedCard: (props) => <SeedCard {...props} />,
    identityModal: (props) => <IdentityModal {...props} />,
    restaurantModal: (props) => <RestaurantModal {...props} roomId={roomId} />,
    shareModal: (props) => <ShareModal {...props} />,
    seedModal: (props) => <SeedModal {...props} />,
    toast: <Toast />,
  };
}

function browserServices(navigate: (path: string) => void): RoomServices {
  return {
    clipboard: navigator.clipboard,
    navigate,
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
 * `RoomView`'s composition root: it passes in the real provider, slots and services.
 */
function RoomRoot({ roomId }: { readonly roomId: RoomId }) {
  const router = useRouter();
  const provider = useRoomProvider(roomId);
  const [services] = useState(() => browserServices((path) => router.push(path)));
  return (
    <RoomView
      roomId={roomId}
      provider={provider}
      slots={roomSlots(roomId, provider.store)}
      services={services}
    />
  );
}
