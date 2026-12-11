import { describe, expect, it, vi } from 'vitest';
import { renderHook } from 'vitest-browser-react';
import { buildExportText } from '@/domain/receipt/exportText';
import { roomIdSchema } from '@/domain/room/roomId';
import { EMPTY_SNAPSHOT } from '@/sync/receiptStore.testing';
import { type CopyTarget, useSharing } from './useSharing';
import { fakeViewerLocale } from './viewerLocale.testing';

const roomId = roomIdSchema.parse('split-r1');
const snapshot = { ...EMPTY_SNAPSHOT, title: 'Trattoria Da Enzo' };

function fakeClipboard() {
  return { writeText: vi.fn(() => Promise.resolve()) };
}

const site = 'https://split.example';

/** The viewer's locale, German, so a test sees the summary isn't in the test browser's own. */
const viewer = fakeViewerLocale({ locale: 'de-DE' });

// `null` stands for no clipboard, since `undefined` would take the default.
async function setup(target: CopyTarget | null = fakeClipboard(), origin = site) {
  const clipboard = target ?? undefined;
  const showToast = vi.fn();
  const hook = await renderHook(() => useSharing(roomId, snapshot, clipboard, showToast, origin), {
    wrapper: viewer.wrapper,
  });
  function current() {
    return hook.result.current;
  }
  return { act: hook.act, current, clipboard, showToast };
}

describe('useSharing', () => {
  it("links to the room's page on this site", async () => {
    const hook = await setup();
    expect(hook.current().url).toBe('https://split.example/r/split-r1');
  });

  it('links to the room on the deployment it is given, such as a preview', async () => {
    const hook = await setup(fakeClipboard(), 'https://split-git-branch.vercel.app');
    expect(hook.current().url).toBe('https://split-git-branch.vercel.app/r/split-r1');
  });

  it('opens and closes the share dialog', async () => {
    const hook = await setup();
    expect(hook.current().open).toBe(false);
    await hook.act(() => hook.current().openDialog());
    expect(hook.current().open).toBe(true);
    await hook.act(() => hook.current().closeDialog());
    expect(hook.current().open).toBe(false);
  });

  it('copies the room link, then says so', async () => {
    const hook = await setup();
    await hook.act(() => hook.current().copyLink());
    expect(hook.clipboard?.writeText).toHaveBeenCalledExactlyOnceWith(
      'https://split.example/r/split-r1',
    );
    await expect.poll(() => hook.showToast.mock.calls).toEqual([['Room link copied.']]);
  });

  it("copies the receipt's summary, in the viewer's locale, then says so", async () => {
    const hook = await setup();
    await hook.act(() => hook.current().copySummary());
    expect(hook.clipboard?.writeText).toHaveBeenCalledExactlyOnceWith(
      buildExportText(snapshot, viewer.locale),
    );
    await expect.poll(() => hook.showToast.mock.calls).toEqual([['Summary copied.']]);
  });

  it('copies nothing, and says nothing, where there is no clipboard', async () => {
    const hook = await setup(null);
    await hook.act(() => hook.current().copyLink());
    await hook.act(() => hook.current().copySummary());
    expect(hook.showToast).not.toHaveBeenCalled();
  });
});
