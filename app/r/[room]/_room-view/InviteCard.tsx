import { ChevronRight, LinkIcon, Maximize2, QrCode, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { mergeClasses } from '@/utils/mergeClasses';
import { qrSvgPath } from '@/utils/qr';
import type { LinkHref } from '@/utils/schemas/linkHref';

import { shortRoomLink } from './shortRoomLink';

type InviteCardProps = {
  /** The room's link, which the code holds. */
  readonly url: LinkHref;
  /** Opens the share dialog, with the code and the link to copy. */
  readonly onShare: () => void;
  /** How many characters of the link's room segment, after `/r/`, the shortened link shows. */
  readonly shortLinkKeeps: number;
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
 * Asks you to bring the table in: the whole card is one button that opens the share dialog, with
 * the code bigger and the link to send. It shows the link shortened in a small field, from the same
 * `url` the code holds, and a separate × hides it. It's the same whoever is here, so nothing the
 * room does moves the list under it. Only you change its size: its × shrinks it to one slim row,
 * and the row opens it again, each animating over about 300ms, or at once with reduced motion.
 * Which it shows isn't remembered across reloads.
 */
// The card and the row are named by their words, so the name a speech user reads off the screen
// works (WCAG 2.5.3, label in name), and axe's check of it passes.
export function InviteCard({ url, onShare, shortLinkKeeps, className }: InviteCardProps) {
  const [hidden, setHidden] = useState(false);
  // What to focus once the form you asked for shows, set only by your tap, so nothing moves
  // focus as the card first appears.
  const focusAfterToggle = useRef(false);
  const close = useRef<HTMLButtonElement>(null);
  const row = useRef<HTMLButtonElement>(null);
  const qr = qrSvgPath(url);
  const animate =
    'grid grid-cols-[minmax(0,1fr)] transition-[grid-template-rows,opacity] duration-300 motion-reduce:transition-none';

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
        {/* Clipped with a margin, so the card's shadow shows while the fold still hides the card. */}
        <div className="relative min-h-0 overflow-clip [overflow-clip-margin:16px]">
          <button
            type="button"
            className="flex w-full flex-col gap-3 rounded-[20px] border border-indigo-200 bg-indigo-50 p-3.5 text-left shadow-[0_1px_2px_rgb(49_46_129/0.08),0_4px_12px_rgb(49_46_129/0.08)] transition-[background-color,box-shadow] outline-none focus-visible:ring-3 focus-visible:ring-indigo-500 active:bg-indigo-100 active:shadow-[inset_0_2px_4px_rgb(49_46_129/0.15)]"
            onClick={onShare}
          >
            <span className="flex items-stretch gap-3">
              {/*
                The code's top lines up with the title's, and the title and sentence stay together
                under it, with any space left falling below the sentence. The code is 84px at every
                width: measured in Chromium with the app's fonts, the words take 78.5px on the
                narrowest phones, then 60px, then 42px, so they never run below it.
              */}
              <span data-testid="invite-qr-box" className="relative size-21 shrink-0 self-start">
                <svg
                  aria-hidden="true"
                  data-testid="invite-qr"
                  viewBox={`0 0 ${qr.size} ${qr.size}`}
                  shapeRendering="crispEdges"
                  className="block size-full rounded-[10px] bg-white"
                >
                  <rect width={qr.size} height={qr.size} fill="#fff" />
                  <path d={qr.path} fill="#0f172a" />
                </svg>
                <span className="absolute -right-1.5 -bottom-1.5 grid size-5.5 place-items-center rounded-full border-2 border-indigo-50 bg-indigo-600 text-white">
                  <Maximize2 size={12} strokeWidth={2.5} aria-hidden="true" />
                </span>
              </span>
              <span data-testid="invite-text" className="flex min-w-0 flex-1 flex-col gap-1.5">
                {/* The title alone keeps room on its right for the × over the card's corner. */}
                <span
                  data-testid="invite-title"
                  className="pr-6.5 text-[15px] leading-tight font-extrabold text-indigo-950"
                >
                  Splitting with the table?
                </span>
                <span
                  data-testid="invite-sentence"
                  className="text-[12.5px] leading-[1.4] text-indigo-800"
                >
                  Tap for a bigger code to scan, or the{' '}
                  <span className="font-bold underline decoration-2 underline-offset-3">
                    link to send
                  </span>
                  .
                </span>
              </span>
            </span>
            <span data-testid="invite-link-row" className="flex min-w-0 items-center gap-2">
              <span
                data-testid="invite-link"
                className="flex min-w-0 flex-1 items-center gap-1.5 rounded-lg border border-indigo-200 bg-white px-2.5 py-1.75 text-indigo-900"
              >
                <LinkIcon size={14} aria-hidden="true" className="shrink-0 text-indigo-600" />
                <span
                  data-testid="invite-link-text"
                  className="truncate font-mono text-xs font-bold"
                >
                  {shortRoomLink(url, shortLinkKeeps)}
                </span>
              </span>
              <ChevronRight
                size={18}
                strokeWidth={2.5}
                aria-hidden="true"
                data-testid="invite-chevron"
                className="shrink-0 text-indigo-600"
              />
            </span>
          </button>
          <button
            ref={close}
            type="button"
            aria-label="Hide invite"
            className="absolute top-1.5 right-1.5 grid size-8 place-items-center rounded-full text-indigo-700 transition-colors outline-none hover:bg-indigo-100 focus-visible:ring-2 focus-visible:ring-indigo-500"
            onClick={() => toggle(true)}
          >
            <X size={14} strokeWidth={2.5} aria-hidden="true" />
          </button>
        </div>
      </div>
      <div className={`${animate} ${fold(hidden)}`} inert={!hidden} aria-hidden={!hidden}>
        <div className="overflow-hidden">
          <button
            ref={row}
            type="button"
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
