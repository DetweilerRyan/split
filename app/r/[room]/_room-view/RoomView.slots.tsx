// The real components the room renders in its slots, bound to their deps and config.
// Only `RoomView.root.tsx` and the room's stories import it, so it names no global and imports
// nothing that connects to the room or the network (docs/engineering/react.md).

import type { WhoIsHereLetIn } from '@/domain/receipt/roomSnapshot';
import type { RoomId } from '@/domain/room/roomId';
import type { Scheduler } from '@/utils/scheduler';

import { RoomBar } from './_app-bar/RoomBar';
import { JoiningScreen, type JoiningScreenConfig } from './_joining-screen/JoiningScreen';
import { AddSomeonePage } from './_people/AddSomeonePage';
import { ChooseWhoYouAre } from './_people/ChooseWhoYouAre';
import type { PageConnection } from './_people/PageBar';
import { PeoplePage } from './_people/PeoplePage';
import { PersonPage } from './_people/PersonPage';
import { WhoHadTheMeal } from './_people/WhoHadTheMeal';
import type { AnimationFrames } from './animationFrames';
import type { Clock, RateFetcher } from './exchangeRateState';
import { InviteCard } from './InviteCard';
import { ParticipantCards } from './ParticipantCards';
import { ReceiptHeading } from './ReceiptHeading';
import { ReceiptSummary } from './ReceiptSummary';
import { RestaurantModal } from './RestaurantModal';
import { RoomBackground } from './RoomBackground';
import { RoomFull, type RoomFullConfig } from './RoomFull';
import { type ItemsStore, RoomItems } from './RoomItems';
import type { RoomSlots } from './RoomView';
import { ShareModal } from './ShareModal';
import { type TipAndRateDeps, TipAndRate } from './TipAndRate';
import { Toast } from './Toast';

/** The values the room's plan and design set for the slots' components. */
export type RoomSlotsConfig = {
  readonly full: RoomFullConfig;
  /** How long, in milliseconds, the bar waits for the room's status to settle before announcing it. */
  readonly statusSettlesMs: number;
  /** How long, in milliseconds, a people page's refusal stays empty before it's said again. */
  readonly refusalGapMs: number;
  /** The joining screen's waits. */
  readonly joining: JoiningScreenConfig;
  /** How many characters of the room's segment the invite card's short link shows. */
  readonly shortLinkKeeps: number;
};

/**
 * What the slots' components reach outside the room for: the store the items and the tip and
 * rate panel read and change, the panel's rates and clock, and the scheduler that times the bar's status
 * announcement, the joining fields' refusals and the joining screen's wait before progress.
 */
export type RoomSlotsDeps = {
  readonly store: ItemsStore & TipAndRateDeps['store'];
  readonly rateFetcher: RateFetcher;
  readonly now: Clock;
  readonly scheduler: Scheduler;
  /** What times the lists of people's measurements in the page's animation frames. */
  readonly frames: AnimationFrames;
};

/**
 * Renders the real components into `RoomView`'s slots. TypeScript checks here that each
 * component accepts what its slot passes; contract tests check it uses them. What a component
 * needs that the room doesn't compute is added here, so `RoomView` never sees it: the
 * restaurant dialog's `roomId`, the components' `deps`, and the room's `config`, such as how many
 * phones a full room holds.
 */
export function roomSlots(roomId: RoomId, deps: RoomSlotsDeps, config: RoomSlotsConfig): RoomSlots {
  const { store, scheduler, frames } = deps;
  const tipAndRateDeps: TipAndRateDeps = { store, rateFetcher: deps.rateFetcher, now: deps.now };
  /** The room's connection, as a people page's bar shows it, timed as the room's bar is. */
  function connectionOf(whoIsHere: WhoIsHereLetIn): PageConnection {
    return { whoIsHere, scheduler, statusSettlesMs: config.statusSettlesMs };
  }
  return {
    bar: (props) => (
      <RoomBar {...props} scheduler={scheduler} statusSettlesMs={config.statusSettlesMs} />
    ),
    background: (props) => <RoomBackground {...props} />,
    heading: (props) => <ReceiptHeading {...props} />,
    invite: (props) => <InviteCard {...props} shortLinkKeeps={config.shortLinkKeeps} />,
    items: (props) => <RoomItems {...props} store={store} />,
    tipAndRate: (props) => <TipAndRate {...props} deps={tipAndRateDeps} />,
    summary: (props) => <ReceiptSummary {...props} />,
    people: (props) => <ParticipantCards {...props} scheduler={scheduler} frames={frames} />,
    whoHadTheMeal: (props) => <WhoHadTheMeal {...props} />,
    chooser: (props) => <ChooseWhoYouAre {...props} />,
    peoplePage: ({ whoIsHere, ...props }) => (
      <PeoplePage {...props} connection={connectionOf(whoIsHere)} />
    ),
    personPage: ({ whoIsHere, ...props }) => (
      <PersonPage
        {...props}
        connection={connectionOf(whoIsHere)}
        scheduler={scheduler}
        refusalGapMs={config.refusalGapMs}
      />
    ),
    addPage: ({ whoIsHere, ...props }) => (
      <AddSomeonePage
        {...props}
        connection={connectionOf(whoIsHere)}
        scheduler={scheduler}
        refusalGapMs={config.refusalGapMs}
      />
    ),
    restaurantModal: (props) => <RestaurantModal {...props} roomId={roomId} />,
    shareModal: (props) => <ShareModal {...props} />,
    toast: <Toast over="thePage" />,
    joining: (props) => (
      <JoiningScreen {...props} scheduler={scheduler} frames={frames} config={config.joining} />
    ),
    full: <RoomFull config={config.full} className="mx-auto max-w-xl" />,
  };
}
