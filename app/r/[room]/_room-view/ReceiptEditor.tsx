import type { Amount, Rate } from '@/domain/money/amount';
import type { CurrencyCode } from '@/domain/money/currency';
import type { RateDate } from '@/domain/money/rateDate';
import type { RoomMetaFields, RoomSnapshot } from '@/domain/receipt/roomSnapshot';

import { EditReceiptDrawer } from './EditReceiptDrawer';
import { useExchangeRate } from './useExchangeRate';
import { useReceiptStore } from './useReceiptStore';
import { useViewerLocale } from './viewerLocale';

/**
 * Gets the rate from `base` to `quote`, and the day it's from, or `null` for the day when the
 * provider named none or it didn't decode. `null` when it gave none.
 */
type GetRate = (
  base: CurrencyCode,
  quote: CurrencyCode,
) => Promise<{ readonly rate: Rate; readonly date: RateDate | null } | null>;

/** What the editor reaches outside itself for. Pass the same ones on every render. */
export type ReceiptEditorDeps = {
  /** The room's receipt, which it shows and changes. */
  readonly store: {
    readonly subscribe: (listener: () => void) => () => void;
    readonly getSnapshot: () => RoomSnapshot;
    readonly setMeta: <K extends keyof RoomMetaFields>(key: K, value: RoomMetaFields[K]) => void;
    readonly setExchangeRate: (
      base: CurrencyCode,
      displayCurrency: CurrencyCode | null,
      rate: Rate | null,
      rateDate: RateDate | null,
    ) => void;
    readonly addItem: (name: string, en: string, eur: Amount) => void;
  };
  /** Gets the rate to the currency the receipt is shown in. */
  readonly rateFetcher: {
    /** Gets a rate, from the cache while it's fresh. */
    readonly get: GetRate;
    /** Gets a rate from the provider even when one is cached. */
    readonly refresh: GetRate;
  };
  /**
   * Tells the time, in milliseconds since the epoch: when a rate was checked, and the day a typed
   * rate is from.
   */
  readonly now: () => number;
};

type ReceiptEditorProps = {
  readonly deps: ReceiptEditorDeps;
  /** Tells the person something, such as that a rate is unavailable offline. */
  readonly notify: (message: string) => void;
};

/** Editing the receipt: its details, currencies, exchange rate and new items. */
export function ReceiptEditor({ deps, notify }: ReceiptEditorProps) {
  const { store } = deps;
  // The viewer's time zone dates a rate they type, as the drawer shows the time one was checked in.
  const { timeZone } = useViewerLocale();
  const snapshot = useReceiptStore(store);
  const exchange = useExchangeRate(deps, snapshot, notify, timeZone);
  return (
    <EditReceiptDrawer
      snapshot={snapshot}
      onMeta={(key, value) => store.setMeta(key, value)}
      onCurrency={exchange.changeCurrency}
      onDisplayCurrency={(code) => void exchange.changeDisplayCurrency(code)}
      onRefreshRate={() => void exchange.refreshRate()}
      refresh={exchange.refresh}
      onRate={exchange.setRate}
      onAddItem={(name, en, eur) => store.addItem(name, en, eur)}
    />
  );
}
