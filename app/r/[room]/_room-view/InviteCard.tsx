import { QrCode, Share2 } from 'lucide-react';
import type { WhoIsHere } from '@/domain/receipt/roomSnapshot';
import { mergeClasses } from '@/utils/mergeClasses';
import { qrSvgPath } from '@/utils/qr';
import { whoIsHereDisplay } from './_app-bar/whoIsHereDisplay';

type InviteCardProps = {
  /** Who's in the room with you: the whole card shows while nobody else is, or was. */
  readonly whoIsHere: WhoIsHere;
  /** The room's link, which the code holds. */
  readonly url: string;
  /** Opens the share dialog, with the code and the link to copy. */
  readonly onShare: () => void;
  /** Where the caller places it; merged with its own classes. */
  readonly className?: string | undefined;
};

/** The classes that show one of the card's two forms, or fold it away, animating between. */
function fold(shown: boolean) {
  return shown ? 'visible grid-rows-[1fr] opacity-100' : 'invisible grid-rows-[0fr] opacity-0';
}

/**
 * Asks you to bring the table in. While you're alone, online or offline, it shows the room's code to
 * scan and a button to share the link. Once others are here, it folds down to one slim row that opens the
 * share dialog. The change animates over about half a second, and is instant with reduced motion.
 */
export function InviteCard({ whoIsHere, url, onShare, className }: InviteCardProps) {
  // While the room opens it can't tell who's here, so the card waits folded rather than showing the
  // code to someone who may not be alone.
  const { known, people } = whoIsHereDisplay(whoIsHere);
  const alone = known && people.length === 0;
  const qr = qrSvgPath(url);
  const animate =
    'grid transition-[grid-template-rows,opacity,visibility] duration-450 motion-reduce:transition-none';

  return (
    <section aria-label="Invite the table" className={mergeClasses('flex flex-col', className)}>
      <div className={`${animate} ${fold(alone)}`}>
        <div className="overflow-hidden">
          <div className="flex items-center gap-3.5 rounded-[20px] border border-indigo-200 bg-indigo-50 p-3.5">
            <svg
              // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- The QR code is drawn as an SVG path; role="img" names it as one image.
              role="img"
              aria-label="QR code for the room link"
              viewBox={`0 0 ${qr.size} ${qr.size}`}
              shapeRendering="crispEdges"
              className="block size-24 shrink-0 rounded-[10px] bg-white"
            >
              <rect width={qr.size} height={qr.size} fill="#fff" />
              <path d={qr.path} fill="#0f172a" />
            </svg>
            <div className="flex min-w-0 flex-col gap-2">
              <p className="text-sm font-extrabold text-indigo-950">Splitting with the table?</p>
              <p className="text-xs text-indigo-800">They scan this, or you send the link.</p>
              <button
                type="button"
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-3.5 text-sm font-extrabold text-white transition-colors hover:bg-indigo-700"
                onClick={onShare}
              >
                <Share2 size={16} aria-hidden="true" />
                Share link
              </button>
            </div>
          </div>
        </div>
      </div>
      <div className={`${animate} ${fold(!alone)}`}>
        <div className="overflow-hidden">
          <button
            type="button"
            className="flex min-h-12 w-full items-center gap-2.5 rounded-[14px] border border-indigo-200 bg-indigo-50 py-1 pr-3 pl-2 text-left transition-colors hover:bg-indigo-100"
            onClick={onShare}
          >
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-white text-slate-900">
              <QrCode size={20} aria-hidden="true" />
            </span>
            <span className="flex-1 text-[13px] font-extrabold text-indigo-950">
              Invite more of the table
            </span>
            <span className="text-[13px] font-extrabold text-indigo-700">Show QR</span>
          </button>
        </div>
      </div>
    </section>
  );
}
