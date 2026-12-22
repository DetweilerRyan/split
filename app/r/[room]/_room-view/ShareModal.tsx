import { Copy } from 'lucide-react';

import { Sheet } from '@/components/ui/Sheet';
import { qrSvgPath } from '@/utils/qr';
import type { LinkHref } from '@/utils/schemas/linkHref';

import { Toast } from './Toast';

type ShareModalProps = {
  readonly url: LinkHref;
  /** Whether the sheet is up; `Sheet` says how it opens and closes. */
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onGone: () => void;
  readonly onCopy: () => void;
};

/** The room's link, in a sheet: as a code to scan, and as text to copy. */
export function ShareModal({ url, open, onClose, onGone, onCopy }: ShareModalProps) {
  const qr = qrSvgPath(url);

  return (
    <Sheet
      title="Share this room"
      applies="nothing"
      open={open}
      onClose={onClose}
      onGone={onGone}
      inFront={<Toast over="aSheet" />}
    >
      <p className="text-xs text-slate-500">Scan the code or copy the link to join.</p>
      <svg
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- The QR code is drawn as an SVG path; role="img" names it as one image.
        role="img"
        aria-label="QR code for the room link"
        viewBox={`0 0 ${qr.size} ${qr.size}`}
        shapeRendering="crispEdges"
        className="mx-auto my-4 block w-[min(80vw,18rem)] rounded-xl border border-slate-200 bg-white"
      >
        <rect width={qr.size} height={qr.size} fill="#fff" />
        <path d={qr.path} fill="#0f172a" />
      </svg>
      <input
        className="min-h-11 input font-mono text-xs font-medium"
        readOnly
        value={url}
        aria-label="Room link"
        onFocus={(event) => event.currentTarget.select()}
      />
      <button className="mt-3 button-primary min-h-11 w-full justify-center" onClick={onCopy}>
        <Copy size={14} /> Copy link
      </button>
    </Sheet>
  );
}
