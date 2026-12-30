import { type ReactNode, useState } from 'react';

import { computeReceiptMath } from '@/domain/receipt/math';
import type { ParticipantId } from '@/domain/receipt/participantId';
import type { ItemId, Participant, RoomSnapshot } from '@/domain/receipt/roomSnapshot';

import { ItemList } from './_item-list/ItemList';
import { UnclaimedBanner } from './UnclaimedBanner';
import { useReceiptStore } from './useReceiptStore';

type ItemFilter = 'all' | 'unclaimed' | 'mine';

/** The receipt store the items read and change, in their own terms. */
export type ItemsStore = {
  readonly subscribe: (listener: () => void) => () => void;
  readonly getSnapshot: () => RoomSnapshot;
  readonly toggleClaim: (itemId: ItemId, participantId: ParticipantId) => void;
  readonly setClaims: (
    itemId: ItemId,
    participantIds: readonly ParticipantId[],
    selected: boolean,
  ) => void;
};

type RoomItemsProps = {
  /** The room's receipt. Pass the same one on every render. */
  readonly store: ItemsStore;
  /** Who you are in the room, whose claims a tap makes. */
  readonly you: Participant;
  /** What shows between the progress and the list, such as the tip and rate panel, or `null`. */
  readonly panel: ReactNode;
};

/** The room's items: how much is still unclaimed, the filter, and the items to claim. */
export function RoomItems({ store, you, panel }: RoomItemsProps) {
  const [filter, setFilter] = useState<ItemFilter>('all');
  const snapshot = useReceiptStore(store);
  const math = computeReceiptMath(snapshot);
  return (
    <div className="space-y-3">
      <UnclaimedBanner
        items={snapshot.items}
        participants={snapshot.participants}
        currency={math.currency}
        unassigned={math}
        filter={filter}
        onFilter={setFilter}
      />
      <div className="space-y-4">
        {panel}
        <ItemList
          items={snapshot.items}
          participants={snapshot.participants}
          activeId={you.id}
          currency={math.currency}
          total={math.itemsSubtotal}
          filter={filter}
          onClaim={(itemId, participantId) => store.toggleClaim(itemId, participantId)}
          onClaimAll={(itemId, participants, claimed) =>
            store.setClaims(
              itemId,
              participants.map((person) => person.id),
              claimed,
            )
          }
        />
      </div>
    </div>
  );
}
