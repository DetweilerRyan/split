import { ChevronLeft } from 'lucide-react';
import { type ReactNode, useEffect, useRef } from 'react';

type PageBarProps = {
  /** What leads the bar: Back, or Cancel. */
  readonly start: ReactNode;
  /** The page's heading, centred between the two ends, wrapping whole when it's long. */
  readonly title: ReactNode;
  /** What ends the bar, such as Save, or nothing. */
  readonly end?: ReactNode;
};

/**
 * The bar at the top of a people page (#404), which stays in sight as the page scrolls and above the
 * on-screen keyboard: Back or Cancel at the start, the heading, and Save, Add or nothing at the end.
 * The actions are at the top, as the keyboard covers the bottom of the screen while a name is typed.
 * Its heading takes focus as the bar shows, so a screen reader starts on the new page, rather than
 * nowhere, where the room or the page before it was; a page that focuses its field takes it after.
 */
export function PageBar({ start, title, end }: PageBarProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);
  return (
    <div className="sticky top-0 z-10 flex min-h-14 items-center gap-0.5 border-b border-slate-200 bg-white px-1 py-1">
      <div className="flex min-w-16 shrink-0 justify-start">{start}</div>
      <h1
        ref={headingRef}
        tabIndex={-1}
        className="min-w-0 flex-1 text-center text-[15px] leading-[19px] font-extrabold break-words text-slate-900 outline-none"
      >
        {title}
      </h1>
      <div className="flex min-w-16 shrink-0 justify-end">{end}</div>
    </div>
  );
}

/** The classes of a word in the bar, 48px tall: Back, Cancel, Save or Add. */
export const BAR_ACTION =
  'inline-flex min-h-12 min-w-12 items-center justify-center rounded-[10px] px-2.5 text-[15px] font-semibold text-indigo-700 hover:bg-indigo-50';

/** Back, which leaves the page, discarding anything typed and not saved, without asking. */
export function BackButton({ onBack }: { readonly onBack: () => void }) {
  return (
    <button type="button" className={`${BAR_ACTION} gap-0.5 pl-1`} onClick={onBack}>
      <ChevronLeft size={20} aria-hidden="true" />
      Back
    </button>
  );
}
