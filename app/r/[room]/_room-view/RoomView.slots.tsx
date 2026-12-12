// The real components the room renders in its slots, bound to its store and the editor's services.
// Only `RoomView.root.tsx` and the room's stories import it, so it names no global and imports
// nothing that connects to the room or the network (docs/engineering/react.md).
import { RoomBar } from './_app-bar/RoomBar';
import type { Clock, RateFetcher } from './exchangeRateState';
import { IdentityModal } from './IdentityModal';
import { InviteCard } from './InviteCard';
import { ParticipantCards } from './ParticipantCards';
import { ReceiptEditor } from './ReceiptEditor';
import { ReceiptHeading } from './ReceiptHeading';
import { ReceiptSummary } from './ReceiptSummary';
import { RestaurantModal } from './RestaurantModal';
import { RoomBackground } from './RoomBackground';
import { RoomFull, type RoomFullConfig } from './RoomFull';
import type { Scheduler } from './scheduler';
import { type ItemsStore, RoomItems } from './RoomItems';
import type { RoomSlots } from './RoomView';
import { ShareModal } from './ShareModal';
import { Toast } from './Toast';
import type { RoomId } from '@/domain/room/roomId';

/** The values the room's plan sets for the slots' components, which the composition root builds. */
export type RoomSlotsConfig = {
  readonly full: RoomFullConfig;
};

/** What the receipt editor reaches outside the room for: its rates and its clock. */
export type EditorServices = {
  readonly rateFetcher: RateFetcher;
  readonly now: Clock;
};

/**
 * Renders the real components into `RoomView`'s slots. TypeScript checks here that each
 * component accepts what its slot passes; contract tests check it uses them. What a component
 * needs that the room doesn't compute is added here, so `RoomView` never sees it: the
 * restaurant dialog's `roomId`, the store the items and the editor read and change, the
 * editor's rate fetcher and clock, the scheduler that times the bar's status announcement and
 * the joining field's refusals, and the room's `config`, such as how many phones a full room holds.
 */
export function roomSlots(
  roomId: RoomId,
  store: ItemsStore & Parameters<typeof ReceiptEditor>[0]['store'],
  editor: EditorServices,
  scheduler: Scheduler,
  config: RoomSlotsConfig,
): RoomSlots {
  return {
    bar: (props) => <RoomBar {...props} scheduler={scheduler} />,
    background: (props) => <RoomBackground {...props} />,
    heading: (props) => <ReceiptHeading {...props} />,
    invite: (props) => <InviteCard {...props} />,
    items: (props) => <RoomItems {...props} store={store} />,
    editor: (props) => <ReceiptEditor {...props} store={store} {...editor} />,
    summary: (props) => <ReceiptSummary {...props} />,
    people: (props) => <ParticipantCards {...props} />,
    identityModal: (props) => <IdentityModal {...props} scheduler={scheduler} />,
    restaurantModal: (props) => <RestaurantModal {...props} roomId={roomId} />,
    shareModal: (props) => <ShareModal {...props} />,
    toast: <Toast />,
    full: <RoomFull config={config.full} className="mx-auto max-w-xl" />,
  };
}
