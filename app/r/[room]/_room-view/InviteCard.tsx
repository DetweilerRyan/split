import { QrCode, Share2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { mergeClasses } from '@/utils/mergeClasses';
import { qrSvgPath } from '@/utils/qr';

type InviteCardProps = {
  /** The room's link, which the code holds. */
  readonly url: string;
  /** Opens the share dialog, with the code and the link to copy. */
  readonly onShare: () => void;
  /** Where the caller places it; merged with its own classes. */
  readonly className?: string | undefined;
};

/**
 * The classes that show one of the card's two forms, or shrink it away, animating between. The
 * form shrunk away is `inert` and `aria-hidden` too, so it can't be focused or read. They switch at
 * once, unlike `visibility`, so focus can move to the form shown as it starts to grow.
 */
function fold(shown: boolean) {
  return shown ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0';
}

/**
 * Asks you to bring the table in: the room's code to scan, and a button to share the link. It's
 * the same whoever is here, so nothing the room does moves the list under it. Only you change its
 * size: its × shrinks it to one slim row, and the row opens it again, each animating over about
 * 300ms, or at once with reduced motion. Which it shows isn't remembered across reloads.
 */
export function InviteCard({ url, onShare, className }: InviteCardProps) {
  const [hidden, setHidden] = useState(false);
  // What to focus once the form you asked for shows, set only by your tap, so nothing moves
  // focus as the card first appears.
  const focusAfterToggle = useRef(false);
  const close = useRef<HTMLButtonElement>(null);
  const row = useRef<HTMLButtonElement>(null);
  const qr = qrSvgPath(url);
  const animate =
    'grid transition-[grid-template-rows,opacity] duration-300 motion-reduce:transition-none';

  useEffect(() => {
    if (!focusAfterToggle.current) return;
    focusAfterToggle.current = false;
    (hidden ? row : close).current?.focus();
  }, [hidden]);

  function toggle(hide: boolean) {
    focusAfterToggle.current = true;
    setHidden(hide);
  }

  return (
    <section aria-label="Invite the table" className={mergeClasses('flex flex-col', className)}>
      <div className={`${animate} ${fold(!hidden)}`} inert={hidden} aria-hidden={hidden}>
        <div className="overflow-hidden">
          <div className="relative flex items-center gap-3.5 rounded-[20px] border border-indigo-200 bg-indigo-50 p-3.5">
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
            <div className="flex min-w-0 flex-col gap-2 pr-6">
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
            <button
              ref={close}
              type="button"
              aria-label="Hide invite"
              className="absolute top-2 right-2 grid size-8 place-items-center rounded-full text-indigo-700 transition-colors hover:bg-indigo-100"
              onClick={() => toggle(true)}
            >
              <X size={14} strokeWidth={2.5} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
      <div className={`${animate} ${fold(hidden)}`} inert={!hidden} aria-hidden={!hidden}>
        <div className="overflow-hidden">
          <button
            ref={row}
            type="button"
            aria-label="Show the invite"
            className="flex min-h-12 w-full items-center gap-2.5 rounded-[14px] border border-indigo-200 bg-indigo-50 py-1 pr-3 pl-2 text-left transition-colors hover:bg-indigo-100"
            onClick={() => toggle(false)}
          >
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-white text-slate-900">
              <QrCode size={20} aria-hidden="true" />
            </span>
            <span className="flex-1 text-[13px] font-extrabold text-indigo-950">
              Invite the table
            </span>
            <span className="text-[13px] font-extrabold text-indigo-700">Show QR</span>
          </button>
        </div>
      </div>
    </section>
  );
}
