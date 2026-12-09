import { EditReceiptDrawer } from './EditReceiptDrawer';
import type { Clock, RateFetcher } from './exchangeRateState';
import { useExchangeRate } from './useExchangeRate';
import type { ReceiptStore } from '@/sync/receiptStore';
import { useReceiptStore } from '@/sync/useReceiptStore';

type ReceiptEditorProps = {
  /** The room's receipt, which it shows and changes. Pass the same one on every render. */
  readonly store: Pick<
    ReceiptStore,
    'subscribe' | 'getSnapshot' | 'setMeta' | 'setExchangeRate' | 'addItem'
  >;
  /** Gets the rate to the currency the receipt is shown in. */
  readonly rateFetcher: RateFetcher;
  /** Tells the time: when a rate was checked, and the day a typed rate is from. */
  readonly now: Clock;
  /**
   * The person's time zone, such as `Europe/Rome`, which dates a rate they type, and which the time
   * a rate was checked is shown in.
   */
  readonly timeZone: () => string;
  /** The person's locale, such as `de-DE`, which the editor's numbers and times are written in. */
  readonly locale: string;
  /** Tells the person something, such as that a rate is unavailable offline. */
  readonly notify: (message: string) => void;
};

/** Editing the receipt: its details, currencies, exchange rate and new items. */
export function ReceiptEditor({
  store,
  rateFetcher,
  now,
  timeZone,
  locale,
  notify,
}: ReceiptEditorProps) {
  const snapshot = useReceiptStore(store);
  const exchange = useExchangeRate(store, snapshot, rateFetcher, now, notify, timeZone);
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
      locale={locale}
      timeZone={timeZone()}
    />
  );
}
