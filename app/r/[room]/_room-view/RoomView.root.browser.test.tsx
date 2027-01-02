import { Suspense } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';
import { IndexeddbPersistence } from 'y-indexeddb';
import * as Y from 'yjs';

import { roomIdSchema } from '@/domain/room/roomId';
import { roomPath } from '@/domain/room/roomPath';
import { createDeviceStorage } from '@/sync/deviceStorage';
import { storeOver } from '@/sync/receiptStore.testing';
import { createSavedIdentity } from '@/sync/savedIdentity';
import { indexedDbName } from '@/sync/yjsProvider';

import RoomViewRoot from './RoomView.root';

const roomId = roomIdSchema.parse('urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000563');

// Next's own `usePathname` reads a context only Next's router provides.
vi.mock('next/navigation', () => ({ usePathname: () => roomPath(roomId) }));

/**
 * Leaves this phone as an earlier visit to the room would: with a saved copy of its receipt, and
 * who the person is on it. The room then opens from those, without reaching Liveblocks. The test's
 * server answers its request for a token with a 404, so it never tries to.
 */
async function visitedBefore() {
  const doc = new Y.Doc();
  const ana = storeOver(doc).addParticipant('Ana');
  if (ana === null) throw new Error('The room took no participant called "Ana".');
  const copy = new IndexeddbPersistence(indexedDbName(roomId), doc);
  await copy.whenSynced;
  await copy.destroy();
  createSavedIdentity({ device: createDeviceStorage(window) }).save(roomId, ana.id);
}

// Only for what the end-to-end tests' build turns off: they run the rest of this root, as
// docs/engineering/testing/component-and-hook-testing.md says.
describe('RoomViewRoot', () => {
  it('ignores a tap on a control still fading in, which the keyboard can press', async () => {
    await visitedBefore();
    const screen = await render(
      <Suspense>
        <RoomViewRoot roomId={roomId} />
      </Suspense>,
    );
    const share = screen.getByRole('button', { name: 'Share', exact: true });
    const sheet = screen.getByRole('dialog', { name: 'Share this room' });
    await expect.element(share).toBeVisible();
    // Fades for far longer than the test takes, so the tap comes before its end on any machine.
    share.element().animate({ opacity: [0, 1] }, 600_000);

    await userEvent.click(share);
    await expect.element(sheet).not.toBeInTheDocument();

    share.element().focus();
    await userEvent.keyboard('{Enter}');
    await expect.element(sheet).toBeVisible();
  });
});
