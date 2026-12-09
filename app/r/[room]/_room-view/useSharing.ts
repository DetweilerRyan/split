import { useState } from 'react';
import { buildExportText } from '@/domain/receipt/exportText';
import type { RoomSnapshot } from '@/domain/receipt/roomSnapshot';
import type { RoomId } from '@/domain/room/roomId';
import { roomPath } from '@/domain/room/roomPath';
import { useViewerLocale } from './viewerLocale';

/** Where copied text goes: the system clipboard, which is missing outside a secure context. */
export type CopyTarget = Pick<Clipboard, 'writeText'> | undefined;

/**
 * Sharing the room: the share dialog, the room's link on the site at `origin`, and copying the
 * link or the receipt's summary to `clipboard`. `origin` is the deployment serving the page, such
 * as `https://split.example`. A preview's own address keeps a shared link on that preview, whose
 * rooms are in a separate Liveblocks project. The summary's amounts are written in the viewer's
 * locale, which the root provides.
 */
export function useSharing(
  roomId: RoomId,
  snapshot: RoomSnapshot,
  clipboard: CopyTarget,
  showToast: (message: string) => void,
  origin: string,
) {
  const { locale } = useViewerLocale();
  const [open, setOpen] = useState(false);
  const url = `${origin}${roomPath(roomId)}`;

  function openDialog() {
    setOpen(true);
  }

  function closeDialog() {
    setOpen(false);
  }

  function copyLink() {
    void clipboard?.writeText(url).then(() => showToast('Room link copied.'));
  }

  function copySummary() {
    void clipboard
      ?.writeText(buildExportText(snapshot, locale))
      .then(() => showToast('Summary copied.'));
  }

  return { open, url, openDialog, closeDialog, copyLink, copySummary } as const;
}
