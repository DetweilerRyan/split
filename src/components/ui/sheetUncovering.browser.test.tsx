// SPIKE (#442), not for merge: rule 5's four options, side by side, over the real item list, the
// real sheet and a real Yjs document that another phone's document syncs into.

import { useState } from 'react';
import { assert, describe, expect, it, onTestFinished, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';
import * as Y from 'yjs';

import { ItemList } from '@/../app/r/[room]/_room-view/_item-list/ItemList';
import { fakePageHide } from '@/../app/r/[room]/_room-view/pageHide.testing';
import { useReceiptStore } from '@/../app/r/[room]/_room-view/useReceiptStore';
import { fakeViewerLocale } from '@/../app/r/[room]/_room-view/viewerLocale.testing';
import { amountSchema } from '@/domain/money/amount';
import { defaultCurrencyCode } from '@/domain/money/currency';
import type { ReceiptStore } from '@/sync/receiptStore';
import { storeOver } from '@/sync/receiptStore.testing';
import { fakeScheduler } from '@/utils/scheduler.testing';

import { Sheet } from './Sheet';
import { atScrollWhere, sheetRises } from './Sheet.testing';
import { type RemoteChanges, sheetUncovering, type Uncovering } from './sheetUncovering';
import { installTapGuard } from './tapGuard';
import { rectReadiness } from './tapReadiness';

/** Two phones' copies of one room, this one's synced from the other's as each change lands. */
function twoPhones() {
  const here = new Y.Doc();
  const there = new Y.Doc();
  there.on('update', (update: Uint8Array) => Y.applyUpdate(here, update, 'there'));
  here.on('update', (update: Uint8Array, origin: unknown) => {
    if (origin !== 'there') Y.applyUpdate(there, update, 'here');
  });
  const remoteChanges: RemoteChanges = (listener) => {
    // What the room's provider applies is never local: Yjs marks it so.
    function heard(transaction: Y.Transaction) {
      if (!transaction.local) listener();
    }
    here.on('afterTransaction', heard);
    return () => here.off('afterTransaction', heard);
  };
  return { here: storeOver(here, 0), there: storeOver(there, 1), remoteChanges };
}

const price = amountSchema(defaultCurrencyCode).parse(3);

/** The room's item list, under an identity sheet whose "I’m Sam" closes it. */
function Room({ store, onClaim }: { readonly store: ReceiptStore; readonly onClaim: () => void }) {
  const snapshot = useReceiptStore(store);
  const [sheet, setSheet] = useState<'open' | 'leaving' | 'gone'>('open');
  const me = snapshot.participants[0];
  return (
    <>
      {me !== undefined && (
        <ItemList
          items={snapshot.items}
          participants={snapshot.participants}
          activeId={me.id}
          editing={false}
          currency={snapshot.currency}
          total={0}
          filter="all"
          onClaim={onClaim}
          onClaimAll={vi.fn()}
          onUpdate={vi.fn()}
          onDelete={vi.fn()}
        />
      )}
      {sheet !== 'gone' && (
        <Sheet
          title="Who are you?"
          open={sheet === 'open'}
          applies="nothing"
          onClose={() => setSheet('leaving')}
          onGone={() => setSheet('gone')}
        >
          {({ close }) => <button onClick={close}>I’m Sam</button>}
        </Sheet>
      )}
    </>
  );
}

/** What another phone does while the sheet is up, if anything. */
type Meanwhile = 'nothing' | 'changesAnotherItem' | 'claimsBread' | 'removesTheItemAboveBread';

async function pickSamThenTapBread(option: Uncovering, meanwhile: Meanwhile) {
  const phones = twoPhones();
  const sam = phones.there.addParticipant('Sam');
  assert(sam !== null);
  phones.there.addItem('Tortilla', '', price);
  phones.there.addItem('Bread', '', price);
  phones.there.addItem('Water', '', price);
  const [tortilla, , water] = phones.there.getSnapshot().items;
  assert(tortilla !== undefined && water !== undefined);
  const bread = phones.there.getSnapshot().items[1];
  assert(bread !== undefined);

  const clock = fakeScheduler();
  const base = rectReadiness(document, clock, window);
  const readiness = sheetUncovering(document, clock, base, option, phones.remoteChanges);
  const stop = installTapGuard(window, readiness, clock);
  onTestFinished(() => {
    stop();
    readiness.stop();
  });

  const onClaim = vi.fn();
  const risen = sheetRises();
  const screen = await render(<Room store={phones.here} onClaim={onClaim} />, {
    wrapper: fakeViewerLocale({ within: fakePageHide().wrapper }).wrapper,
  });
  await risen;
  await base.still();
  // The sheet's been up long enough to read; the person picks Sam.
  clock.advance(1000);
  if (meanwhile === 'changesAnotherItem')
    phones.there.updateItem(water.id, 'name', 'Sparkling water');
  if (meanwhile === 'claimsBread') phones.there.toggleClaim(bread.id, sam.id);
  if (meanwhile === 'removesTheItemAboveBread') phones.there.deleteItem(tortilla.id);
  await base.still();
  clock.advance(1000);
  await userEvent.click(screen.getByRole('button', { name: 'I’m Sam' }));
  // At once, with the clock where it was as the sheet started to slide away.
  await userEvent.click(screen.getByRole('button', { name: 'Bread', exact: true }));
  const atOnce = onClaim.mock.calls.length === 1 ? 'takes' : 'ignores';
  clock.advance(500);
  await userEvent.click(screen.getByRole('button', { name: 'Bread', exact: true }));
  expect(onClaim.mock.calls.length).toBeGreaterThanOrEqual(1);
  return atOnce;
}

// What each option does with a tap on Bread as soon as the sheet starts to slide away, "pick Sam,
// then tap an item" (#393), after what another phone did while it was up.
const expected: Readonly<Record<Uncovering, Readonly<Record<Meanwhile, 'takes' | 'ignores'>>>> = {
  perControl: {
    nothing: 'takes',
    changesAnotherItem: 'takes',
    claimsBread: 'ignores',
    removesTheItemAboveBread: 'ignores',
  },
  roomChanged: {
    nothing: 'takes',
    changesAnotherItem: 'ignores',
    claimsBread: 'ignores',
    removesTheItemAboveBread: 'ignores',
  },
  alwaysWait: {
    nothing: 'ignores',
    changesAnotherItem: 'ignores',
    claimsBread: 'ignores',
    removesTheItemAboveBread: 'ignores',
  },
  instant: {
    nothing: 'takes',
    changesAnotherItem: 'takes',
    claimsBread: 'takes',
    // Bread moved while covered, more than 500 ms before the sheet went: by positions alone it's
    // settled, so it takes the tap though the person never saw it move.
    removesTheItemAboveBread: 'takes',
  },
};

describe.each(Object.keys(expected) as Uncovering[])('uncovering by %s', (option) => {
  it.each(Object.keys(expected[option]) as Meanwhile[])(
    'when another phone %s while the sheet is up',
    async (meanwhile) => {
      expect(await pickSamThenTapBread(option, meanwhile)).toBe(expected[option][meanwhile]);
    },
  );

  it('ignores a tap on the page that lands under the sheet as it slides away', async () => {
    const clock = fakeScheduler();
    const base = rectReadiness(document, clock, window);
    const readiness = sheetUncovering(document, clock, base, option, () => () => undefined);
    const stop = installTapGuard(window, readiness, clock);
    onTestFinished(() => {
      stop();
      readiness.stop();
    });
    const onPage = vi.fn();
    const risen = sheetRises();
    const screen = await render(
      <>
        <button className="fixed bottom-2 left-2 h-16 w-64" onClick={onPage}>
          On the page
        </button>
        <Sheet title="Who are you?" open applies="nothing" onClose={vi.fn()} onGone={vi.fn()}>
          <div className="h-64" />
        </Sheet>
      </>,
    );
    await risen;
    await base.still();
    clock.advance(1000);
    const pageButton = screen.getByRole('button', { name: 'On the page' }).element();
    const sheet = screen.getByRole('dialog', { name: 'Who are you?' }).element();
    const panel = sheet.querySelector('[data-sheet-panel]');
    assert(panel !== null);
    const midSlide = atScrollWhere(
      () => sheet.hasAttribute('data-leaving'),
      () => {
        const box = pageButton.getBoundingClientRect();
        const x = box.left + box.width / 2;
        const y = box.top + box.height / 2;
        const covered = panel.getBoundingClientRect().top < box.top;
        const hit = document.elementFromPoint(x, y);
        hit?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, isPrimary: true }));
        hit?.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
        return { covered, hitsThePage: hit === pageButton };
      },
      { waitingFor: 'the sheet starting to slide away' },
    );
    // The sheet's caller here never sets `open` to false, so close it as a caller would.
    await screen.rerender(
      <>
        <button className="fixed bottom-2 left-2 h-16 w-64" onClick={onPage}>
          On the page
        </button>
        <Sheet
          title="Who are you?"
          open={false}
          applies="nothing"
          onClose={vi.fn()}
          onGone={vi.fn()}
        >
          <div className="h-64" />
        </Sheet>
      </>,
    );
    expect(await midSlide).toStrictEqual({ covered: true, hitsThePage: true });
    expect(onPage).not.toHaveBeenCalled();
  });
});
